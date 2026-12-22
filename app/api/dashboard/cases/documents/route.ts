import { z } from 'zod';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { createAdminClient } from '@/utils/supabase/admin';
import { canAccessCase } from '@/lib/dashboard/access';
import { logDashboardAudit } from '@/lib/dashboard/audit';
import { isVisibleToClient } from '@/lib/portal/document-visibility';
import { validateUdfArchive } from '@/apps/web/lib/editor/udf/validateUdf';

const listQuerySchema = z.object({
  caseId: z.string().uuid(),
});

const deleteSchema = z.object({
  caseId: z.string().uuid(),
  documentId: z.string().uuid(),
});

const visibilitySchema = deleteSchema.extend({ clientVisible: z.boolean() });

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/jpeg',
  'image/png',
]);

const ALLOWED_EXTENSIONS = new Set(['pdf', 'docx', 'udf', 'xlsx', 'jpg', 'jpeg', 'png']);

function toFileExtension(fileName: string): string {
  const parts = fileName.split('.');
  if (parts.length < 2) {
    return '';
  }
  return parts[parts.length - 1].toLowerCase();
}

function normalizeFileName(fileName: string): string {
  return fileName.normalize('NFC').replace(/[\r\n\t]/g, ' ').trim().slice(0, 260);
}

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
    })),
  });
}

export async function POST(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) {
    return Response.json({ error: access.message }, { status: access.status });
  }

  const formData = await request.formData();
  const caseId = String(formData.get('caseId') ?? '');
  const fileEntry = formData.get('file');

  if (!caseId) {
    return Response.json({ error: 'caseId gereklidir.' }, { status: 400 });
  }

  if (!(fileEntry instanceof File)) {
    return Response.json({ error: 'Yüklenecek dosya bulunamadı.' }, { status: 400 });
  }

  const admin = createAdminClient();

  const allowed = await canAccessCase(admin, {
    caseId,
    userId: access.userId,
    role: access.role,
  });

  if (!allowed) {
    return Response.json({ error: 'Bu dosyaya belge yükleme yetkiniz yok.' }, { status: 403 });
  }

  const extension = toFileExtension(fileEntry.name);
  const mimeType = (fileEntry.type || '').toLowerCase();
  // UDF'nin tanımlı bir MIME türü yok; tarayıcılar farklı değerler gönderir. İçeriği aşağıda doğrulanır.
  const hasAllowedMimeType = extension === 'udf' || ALLOWED_MIME_TYPES.has(mimeType);
  const hasAllowedExtension = ALLOWED_EXTENSIONS.has(extension);

  if (!hasAllowedExtension || (mimeType.length > 0 && !hasAllowedMimeType)) {
    return Response.json({
      error: 'Desteklenmeyen dosya formatı. Desteklenenler: PDF, DOCX, UDF, XLSX, JPG, PNG.',
    }, { status: 400 });
  }

  const fileBuffer = Buffer.from(await fileEntry.arrayBuffer());

  if (fileBuffer.length === 0) {
    return Response.json({ error: 'Boş dosya yüklenemez.' }, { status: 400 });
  }

  if (fileBuffer.length > 20 * 1024 * 1024) {
    return Response.json({ error: 'Dosya boyutu 20MB sınırını aşıyor.' }, { status: 400 });
  }

  if (extension === 'udf' && !(await validateUdfArchive(fileBuffer)).ok) {
    return Response.json({
      error: 'Bu UDF dosyası bozuk veya UYAP yapısında değil. UDF Editörü’nde açıp yeniden indirin.',
    }, { status: 400 });
  }

  const fileName = normalizeFileName(fileEntry.name || 'document');
  const contentBase64 = fileBuffer.toString('base64');

  const insertResult = await admin
    .from('case_documents')
    .insert({
      case_id: caseId,
      file_name: fileName,
      mime_type: extension === 'udf' ? 'application/octet-stream' : mimeType || 'application/octet-stream',
      file_size: fileBuffer.length,
      content_base64: contentBase64,
      uploaded_by: access.userId,
      metadata: {
        extension,
        // Müvekkil portalı yalnızca açıkça izin verilen yeni belgeleri gösterir.
        clientVisible: formData.get('clientVisible') === 'true',
      },
    })
    .select('id, public_ref_code, file_name, mime_type, file_size, uploaded_by, created_at')
    .single();

  if (insertResult.error || !insertResult.data) {
    return Response.json({ error: 'Belge yükleme başarısız oldu.' }, { status: 500 });
  }

  await admin.from('case_timeline_events').insert({
    case_id: caseId,
    event_type: 'document_upload',
    title: 'Belge yüklendi',
    description: fileName,
    metadata: {
      documentId: insertResult.data.id,
      mimeType: insertResult.data.mime_type,
      fileSize: insertResult.data.file_size,
    },
    created_by: access.userId,
  });

  await logDashboardAudit(admin, {
    actorUserId: access.userId,
    action: 'case_document_uploaded',
    entityType: 'case_document',
    entityId: insertResult.data.id,
    metadata: {
      caseId,
      fileName,
      mimeType: insertResult.data.mime_type,
      fileSize: insertResult.data.file_size,
    },
  });

  return Response.json({
    document: {
      id: insertResult.data.id,
      publicRefCode: insertResult.data.public_ref_code,
      fileName: insertResult.data.file_name,
      mimeType: insertResult.data.mime_type,
      fileSize: insertResult.data.file_size,
      uploadedBy: insertResult.data.uploaded_by,
      createdAt: insertResult.data.created_at,
    },
  });
}

/** Belgeyi müvekkil portalında açar veya gizler. */
export async function PATCH(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) {
    return Response.json({ error: access.message }, { status: access.status });
  }

  const parsed = visibilitySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: 'Geçersiz görünürlük verisi.' }, { status: 400 });
  }

  const { caseId, documentId, clientVisible } = parsed.data;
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
    return Response.json({ error: 'Belge görünürlüğü değiştirilemedi.' }, { status: 500 });
  }
  if (!existingResult.data) {
    return Response.json({ error: 'Belge bulunamadı.' }, { status: 404 });
  }

  const updateResult = await admin
    .from('case_documents')
    .update({ metadata: { ...(existingResult.data.metadata as Record<string, unknown> | null), clientVisible } })
    .eq('id', documentId)
    .eq('case_id', caseId)
    .is('deleted_at', null);

  if (updateResult.error) {
    return Response.json({ error: 'Belge görünürlüğü değiştirilemedi.' }, { status: 500 });
  }

  await logDashboardAudit(admin, {
    actorUserId: access.userId,
    action: clientVisible ? 'case_document_shown_to_client' : 'case_document_hidden_from_client',
    entityType: 'case_document',
    entityId: documentId,
    metadata: { caseId },
  });

  return Response.json({ clientVisible });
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

