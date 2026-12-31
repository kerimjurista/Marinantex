import { MAX_PDF, MAX_FILE as NEW_FILE_LIMIT } from '@/lib/dashboard/document-parts';
﻿import { randomUUID } from 'node:crypto';
import { localDocuments } from '@/lib/dashboard/appwrite-documents';
import { PART_BYTES } from '@/lib/dashboard/document-parts';
import { externalPath, checkReservation, DOCUMENT_BUCKET, documentPath, fileTypes, MAX_FILE, privateBucketReady } from '@/lib/dashboard/document-storage';
import { z } from 'zod';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { createAdminClient } from '@/utils/supabase/admin';
import { canAccessCase } from '@/lib/dashboard/access';
import { logDashboardAudit } from '@/lib/dashboard/audit';
import { touchCases } from '@/lib/dashboard/touch-case';
import { isVisibleToClient } from '@/lib/portal/document-visibility';
import { DOCUMENT_KINDS, validDay } from '@/lib/dashboard/case-document-list';
import { BAD_UDF, isUdf, matchesType, UDF_TYPE } from '@/lib/dashboard/document-check.server';

const listQuerySchema = z.object({
  caseId: z.string().uuid(),
});

const deleteSchema = z.object({
  caseId: z.string().uuid(),
  documentId: z.string().uuid(),
});

const daySchema = z.string().refine((value) => validDay(value) !== null).nullable();
const kindSchema = z.enum(DOCUMENT_KINDS).nullable();
/** Belgenin içinden, kullanıcının cihazında okunan tarih ve tür. */
const foundSchema = z.object({ date: daySchema, kind: kindSchema });
const changeSchema = deleteSchema
  .extend({
    clientVisible: z.boolean().optional(),
    // Belgenin üzerindeki tarih; null girilen tarihi kaldırır.
    documentDate: daySchema.optional(),
    kind: kindSchema.optional(),
    found: foundSchema.optional(),
  })
  .refine((value) => [value.clientVisible, value.documentDate, value.kind, value.found].some((field) => field !== undefined));

export async function GET(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) {
    return Response.json({ error: access.message }, { status: access.status });
  }

  const parsed = listQuerySchema.safeParse({
    caseId: new URL(request.url).searchParams.get('caseId'),
  });

  if (!parsed.success) {
    return Response.json({ error: 'Geçersiz caseId.' }, { status: 400 });
  }

  const caseId = parsed.data.caseId;
  const admin = createAdminClient();

  const allowed = await canAccessCase(admin, {
    caseId,
    userId: access.userId,
    role: access.role,
  });

  if (!allowed) {
    return Response.json({ error: 'Bu dosyadaki belgelere erişim yetkiniz yok.' }, { status: 403 });
  }

  const documentsResult = await admin
    .from('case_documents')
    .select('id, public_ref_code, file_name, mime_type, file_size, uploaded_by, created_at, metadata')
    .eq('case_id', caseId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false });

  if (documentsResult.error) {
    return Response.json({ error: 'Belge listesi alınamadı.' }, { status: 500 });
  }

  return Response.json({
    items: (documentsResult.data ?? []).map((item) => ({
      id: item.id,
      publicRefCode: item.public_ref_code,
      fileName: item.file_name,
      mimeType: item.mime_type,
      fileSize: item.file_size,
      uploadedBy: item.uploaded_by,
      createdAt: item.created_at,
      clientVisible: isVisibleToClient(item.metadata),
      documentDate: item.metadata?.documentDate ?? null,
      kind: item.metadata?.kind ?? null,
      found: item.metadata?.found ?? null,
    })),
  });
}

const uploadSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('prepare'),
    caseId: z.string().uuid(),
    fileName: z.string().trim().min(1).max(260),
    mimeType: z.string().max(150),
    size: z.number().int().positive().max(MAX_FILE),
    clientVisible: z.boolean().optional(),
    found: foundSchema.optional(),
  }),
  z.object({ action: z.literal('finish'), caseId: z.string().uuid(), documentId: z.string().uuid() }),
]);

const fail = (error: string, status = 400) => Response.json({ error }, { status });

const partSchema = deleteSchema.extend({ part: z.coerce.number().int().min(0).max(4) });
const unavailable = () => fail('Özel belge alanı kullanılamıyor. Bağlantıyı ve kotayı kontrol edin.', 503);

export async function PUT(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) return fail(access.message, access.status);
  const input = partSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!input.success || request.headers.get('content-type') !== 'application/octet-stream') {
    return fail('Geçersiz belge parçası.');
  }
  const { caseId, documentId, part } = input.data;
  const admin = createAdminClient();
  if (!await canAccessCase(admin, { caseId, userId: access.userId, role: access.role })) {
    return fail('Bu dosyaya belge yükleme yetkiniz yok.', 403);
  }
  const { data: row, error } = await admin.from('case_documents').select('file_size,created_at,mime_type')
    .eq('id', documentId).eq('case_id', caseId).eq('uploaded_by', access.userId)
    .eq('metadata->>office', access.bureauId).eq('metadata->>pending', 'true')
    .eq('storage_path', externalPath(caseId, documentId)).not('deleted_at', 'is', null).maybeSingle();
  if (error) return unavailable();
  if (!row || !(Date.parse(row.created_at) > Date.now() - 2 * 3600000)) {
    return fail('Yükleme süresi doldu veya kayıt bulunamadı.', 409);
  }
  const size = Number(row.file_size);
  const expected = Math.min(PART_BYTES, size - part * PART_BYTES);
  if (expected <= 0 || Number(request.headers.get('content-length')) !== expected) {
    return fail('Belge parçasının boyutu geçersiz.', 413);
  }
  try {
    const store = localDocuments();
    if (!store) return unavailable();
    const blob = await request.blob();
    if (!part && !await matchesType(blob, row.mime_type)) return fail('Belge içeriği seçilen türe uygun değil.');
    await store.write(documentId, size, part, blob, row.mime_type);
    return new Response(null, { status: 204 });
  } catch {
    return unavailable();
  }
}

type SavedDocument = {
  id: string; public_ref_code: string | null; file_name: string; mime_type: string;
  file_size: number; uploaded_by: string | null; created_at: string;
};

/** Kayıt tamamlanınca zaman çizelgesine ve denetim kaydına yazar, belgeyi döndürür. */
async function announce(admin: ReturnType<typeof createAdminClient>, caseId: string, userId: string, row: SavedDocument) {
  await admin.from('case_timeline_events').insert({
    case_id: caseId,
    event_type: 'document_upload',
    title: 'Belge yüklendi',
    description: row.file_name,
    metadata: {
      documentId: row.id,
      mimeType: row.mime_type,
      fileSize: row.file_size,
    },
    created_by: userId,
  });

  await touchCases(admin, [caseId]);
  await logDashboardAudit(admin, {
    actorUserId: userId,
    action: 'case_document_uploaded',
    entityType: 'case_document',
    entityId: row.id,
    metadata: {
      caseId,
      fileName: row.file_name,
      mimeType: row.mime_type,
      fileSize: row.file_size,
    },
  });

  return Response.json({
    document: {
      id: row.id,
      publicRefCode: row.public_ref_code,
      fileName: row.file_name,
      mimeType: row.mime_type,
      fileSize: row.file_size,
      uploadedBy: row.uploaded_by,
      createdAt: row.created_at,
    },
  });
}

export async function POST(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) return fail(access.message, access.status);

  let body: unknown;
  let file: File | undefined;
  try {
    if (request.headers.get('content-type')?.startsWith('multipart/form-data')) {
      // Older clients send a multipart POST. Both paths write only to private Storage.
      const form = await request.formData();
      const entry = form.get('file');
      if (!(entry instanceof File)) return fail('Yüklenecek dosya bulunamadı.');
      file = entry;
      body = { action: 'prepare', caseId: form.get('caseId'), fileName: file.name, mimeType: file.type, size: file.size,
        clientVisible: form.get('clientVisible') === 'true', found: JSON.parse(String(form.get('found') ?? 'null')) ?? undefined };
    } else {
      body = await request.json();
    }
  } catch {
    return fail('Yükleme isteği okunamadı.');
  }

  const parsed = uploadSchema.safeParse(body);
  if (!parsed.success) return fail('Dosya bilgilerini kontrol edin. Boş veya 10 MB üzerindeki belgeler yüklenemez.');
  const input = parsed.data;
  const caseId = input.caseId.toLowerCase();
  const admin = createAdminClient();
  const allowed = await canAccessCase(admin, { caseId, userId: access.userId, role: access.role });
  if (!allowed) return fail('Bu dosyaya belge yükleme yetkiniz yok.', 403);

  const id = input.action === 'prepare' ? randomUUID() : input.documentId;
  let store: ReturnType<typeof localDocuments>;
  try {
    store = localDocuments();
  } catch {
    return unavailable();
  }
  const path = store ? externalPath(caseId, id) : documentPath(caseId, id);
  if (input.action === 'prepare') {
    // Müvekkil portalı yalnızca açıkça izin verilen yeni belgeleri gösterir.
    const clientVisible = input.clientVisible === true;
    const found = input.found && { found: input.found };
    const fileName = input.fileName.normalize('NFC').replace(/[\u0000-\u001f/\\]/g, ' ').trim();
    if (input.size > NEW_FILE_LIMIT) return fail('Belge en fazla 10 MB olabilir.', 413);
    if (/\.pdf$/i.test(fileName) && input.size > MAX_PDF) return fail('PDF en fazla 5 MB olabilir.', 413);
    const extension = fileName.includes('.') ? fileName.split('.').pop()?.toLowerCase() : '';
    const udf = extension === 'udf';
    const mimeType = udf ? UDF_TYPE : fileTypes.get(extension || '');
    if (!mimeType || (!udf && input.mimeType && input.mimeType.toLowerCase() !== mimeType)) {
      return fail('Desteklenmeyen dosya formatı. PDF, DOCX, UDF, XLSX, JPG veya PNG seçin.');
    }
    if (udf && file && !(await isUdf(file))) return fail(BAD_UDF);
    if (udf && !store) {
      // Supabase'deki özel alan UDF türünü kabul etmez; Appwrite bağlı değilse belge eskisi gibi kayıtta tutulur.
      if (!file) return fail('UDF belgesi bu ortamda doğrudan yüklenemiyor.', 503);
      const saved = await admin.from('case_documents').insert({
        case_id: caseId, file_name: fileName, mime_type: mimeType, file_size: file.size,
        content_base64: Buffer.from(await file.arrayBuffer()).toString('base64'),
        uploaded_by: access.userId, metadata: { extension, clientVisible, ...found },
      }).select('id, public_ref_code, file_name, mime_type, file_size, uploaded_by, created_at').single();
      if (saved.error || !saved.data) return fail('Belge kaydı tamamlanamadı.', 500);
      return announce(admin, caseId, access.userId, saved.data);
    }
    if (store) {
      if (file && !await matchesType(file, mimeType)) return fail('Belge içeriği seçilen türe uygun değil.');
      try { await store.ready(); } catch { return unavailable(); }
    } else if (!(await privateBucketReady(admin))) return fail('Özel belge alanı doğrulanamadı.', 503);

    // Pending rows stay out of all case and portal views until Storage confirms the upload.
    const reservation = await admin.from('case_documents').insert({
      id, case_id: caseId, file_name: fileName, mime_type: mimeType, file_size: input.size,
      storage_path: path, uploaded_by: access.userId, deleted_at: new Date().toISOString(),
      metadata: { pending: true, office: access.bureauId, extension, clientVisible, ...found },
    });
    if (reservation.error) return fail('Belge için yer ayrılamadı.', 503);

    const release = async () => {
      await admin.from('case_documents').update({ storage_path: null }).eq('id', id)
        .eq('metadata->>pending', 'true').not('deleted_at', 'is', null);
    };
    try {
      const quota = await checkReservation(admin, access.userId, access.bureauId, !!store);
      if (quota) {
        await release();
        return fail(quota, 413);
      }
      if (store) {
        if (!file) return Response.json({ documentId: id, provider: 'appwrite', mimeType }, {
          headers: { 'Cache-Control': 'private, no-store' },
        });
        for (let offset = 0; offset < file.size; offset += PART_BYTES) {
          await store.write(id, file.size, offset / PART_BYTES, file.slice(offset, offset + PART_BYTES), mimeType);
        }
      } else {
        const bucket = admin.storage.from(DOCUMENT_BUCKET);
        if (!file) {
          const signed = await bucket.createSignedUploadUrl(path, { upsert: false });
          if (signed.error || !signed.data) {
            await release();
            return fail('Yükleme bağlantısı oluşturulamadı.', 503);
          }
          return Response.json({ documentId: id, path, token: signed.data.token, mimeType }, {
            headers: { 'Cache-Control': 'private, no-store' },
          });
        }
        const uploaded = await bucket.upload(path, await file.arrayBuffer(), {
          contentType: mimeType, upsert: false, cacheControl: '0',
        });
        if (uploaded.error) return fail('Belge yüklenemedi.', 503);
      }
    } catch {
      return fail('Depolama hizmetine ulaşılamadı.', 503);
    }
  }

  const record = await admin.from('case_documents')
    .select('id, case_id, public_ref_code, file_name, mime_type, file_size, uploaded_by, created_at, metadata, deleted_at')
    .eq('id', id).eq('case_id', caseId).eq('uploaded_by', access.userId)
    .eq('storage_path', path).eq('metadata->>office', access.bureauId).maybeSingle();
  if (record.error) return fail('Belge kaydı doğrulanamadı.', 503);
  const row = record.data;
  if (!row || !row.metadata.pending || !row.deleted_at) return fail('Bekleyen yükleme bulunamadı.', 409);

  if (store) {
    try {
      const size = Number(row.file_size);
      await store.verify(id, size);
      // Parça parça gelen UDF'nin içi ancak tamamlanınca denetlenebilir; uygun değilse saklanmaz.
      if (row.metadata.extension === 'udf' && !(await isUdf(await store.read(id, size)))) {
        await store.remove(id, size);
        await admin.from('case_documents').update({ storage_path: null }).eq('id', id)
          .eq('metadata->>pending', 'true').not('deleted_at', 'is', null);
        return fail(BAD_UDF);
      }
    } catch { return unavailable(); }
  } else {
    const info = await admin.storage.from(DOCUMENT_BUCKET).info(path);
    if (info.error || !info.data) return fail('Yüklenen dosya doğrulanamadı. Tekrar deneyin.', 503);
    const bytes = Number(info.data.size ?? info.data.metadata?.size);
    const type = info.data.contentType ?? info.data.metadata?.mimetype;
    if (bytes !== Number(row.file_size) || type !== row.mime_type || bytes > MAX_FILE || bytes <= 0) {
      return fail('Belgenin türü veya boyutu yükleme bilgileriyle eşleşmiyor.', 409);
    }
  }

  const insertResult = await admin.from('case_documents')
    .update({ deleted_at: null, metadata: { ...row.metadata, pending: false } })
    .eq('id', id).eq('case_id', caseId).eq('uploaded_by', access.userId)
    .eq('storage_path', path).eq('metadata->>pending', 'true').not('deleted_at', 'is', null)
    .select('id, public_ref_code, file_name, mime_type, file_size, uploaded_by, created_at')
    .maybeSingle();
  if (insertResult.error || !insertResult.data) return fail('Belge kaydı tamamlanamadı.', 409);
  return announce(admin, caseId, access.userId, insertResult.data);
}

/** Belgeyi müvekkil portalında açar veya gizler, tarihini ve türünü kaydeder. */
export async function PATCH(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) {
    return Response.json({ error: access.message }, { status: access.status });
  }

  const parsed = changeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: 'Geçersiz belge bilgisi.' }, { status: 400 });
  }

  const { caseId, documentId, ...change } = parsed.data;
  const { clientVisible, documentDate, kind } = change;
  const admin = createAdminClient();

  const allowed = await canAccessCase(admin, { caseId, userId: access.userId, role: access.role });
  if (!allowed) {
    return Response.json({ error: 'Bu dosyadaki belgeyi değiştirme yetkiniz yok.' }, { status: 403 });
  }

  const existingResult = await admin
    .from('case_documents')
    .select('id, metadata')
    .eq('id', documentId)
    .eq('case_id', caseId)
    .is('deleted_at', null)
    .maybeSingle();

  if (existingResult.error) {
    return Response.json({ error: 'Belge bilgisi değiştirilemedi.' }, { status: 500 });
  }
  if (!existingResult.data) {
    return Response.json({ error: 'Belge bulunamadı.' }, { status: 404 });
  }

  const updateResult = await admin
    .from('case_documents')
    .update({ metadata: { ...(existingResult.data.metadata as Record<string, unknown> | null), ...change } })
    .eq('id', documentId)
    .eq('case_id', caseId)
    .is('deleted_at', null);

  if (updateResult.error) {
    return Response.json({ error: 'Belge bilgisi değiştirilemedi.' }, { status: 500 });
  }

  await logDashboardAudit(admin, {
    actorUserId: access.userId,
    action:
      clientVisible === undefined
        ? 'case_document_details_changed'
        : clientVisible
          ? 'case_document_shown_to_client'
          : 'case_document_hidden_from_client',
    entityType: 'case_document',
    entityId: documentId,
    metadata: { caseId, ...(documentDate !== undefined && { documentDate }), ...(kind !== undefined && { kind }) },
  });

  return Response.json(change);
}

export async function DELETE(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) {
    return Response.json({ error: access.message }, { status: access.status });
  }

  if (access.role !== 'lawyer') {
    return Response.json({ error: 'Belge silme işlemi için avukat yetkisi gerekir.' }, { status: 403 });
  }

  const parsed = deleteSchema.safeParse(await request.json());
  if (!parsed.success) {
    return Response.json({ error: 'Geçersiz belge silme verisi.' }, { status: 400 });
  }

  const payload = parsed.data;
  const admin = createAdminClient();

  const allowed = await canAccessCase(admin, {
    caseId: payload.caseId,
    userId: access.userId,
    role: access.role,
  });

  if (!allowed) {
    return Response.json({ error: 'Bu dosyadaki belgeyi silme yetkiniz yok.' }, { status: 403 });
  }

  const existingResult = await admin
    .from('case_documents')
    .select('id, file_name')
    .eq('id', payload.documentId)
    .eq('case_id', payload.caseId)
    .is('deleted_at', null)
    .maybeSingle();

  if (existingResult.error || !existingResult.data) {
    return Response.json({ error: 'Belge bulunamadı.' }, { status: 404 });
  }

  const deleteResult = await admin
    .from('case_documents')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', payload.documentId)
    .eq('case_id', payload.caseId)
    .is('deleted_at', null);

  if (deleteResult.error) {
    return Response.json({ error: 'Belge silinemedi.' }, { status: 500 });
  }

  await admin.from('case_timeline_events').insert({
    case_id: payload.caseId,
    event_type: 'user_action',
    title: 'Belge silindi',
    description: existingResult.data.file_name,
    metadata: {
      documentId: payload.documentId,
    },
    created_by: access.userId,
  });

  await logDashboardAudit(admin, {
    actorUserId: access.userId,
    action: 'case_document_deleted',
    entityType: 'case_document',
    entityId: payload.documentId,
    metadata: {
      caseId: payload.caseId,
      fileName: existingResult.data.file_name,
    },
  });

  return Response.json({ success: true });
}

