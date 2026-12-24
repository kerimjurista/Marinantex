import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { findPortalCase, requirePortalClientAccess } from '@/lib/portal/access';
import { PORTAL_MAX_FILE } from '@/lib/portal/document-visibility';
import { localDocuments } from '@/lib/dashboard/appwrite-documents';
import { logDashboardAudit } from '@/lib/dashboard/audit';
import { BAD_UDF, isUdf, matchesType, UDF_TYPE } from '@/lib/dashboard/document-check.server';
import { checkReservation, externalPath, fileTypes } from '@/lib/dashboard/document-storage';
import { createAdminClient } from '@/utils/supabase/admin';

const fail = (error: string, status = 400) => Response.json({ error }, { status });

/** Müvekkilin büroya gönderdiği belge; dosyanın Belgeler bölümüne düşer. */
export async function POST(request: Request) {
  const access = await requirePortalClientAccess();
  if (!access.ok) return fail(access.message, access.status);
  const { context } = access;

  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  const caseId = z.string().uuid().safeParse(form?.get('caseId'));
  if (!(file instanceof File) || !caseId.success) return fail('Yüklenecek belge bulunamadı.');
  if (!(await findPortalCase(context, caseId.data))) return fail('Bu dosyaya belge gönderemezsiniz.', 403);

  const fileName = file.name.normalize('NFC').replace(/[\u0000-\u001f/\\]/g, ' ').trim().slice(0, 260);
  const extension = fileName.includes('.') ? fileName.split('.').pop()!.toLowerCase() : '';
  const mimeType = extension === 'udf' ? UDF_TYPE : fileTypes.get(extension);
  if (!mimeType) return fail('PDF, DOCX, UDF, XLSX, JPG veya PNG gönderin.');
  if (!file.size || file.size > PORTAL_MAX_FILE) return fail('Belge boş olamaz ve en fazla 4 MB olabilir.', 413);
  if (!(await matchesType(file, mimeType))) return fail('Belgenin içeriği uzantısıyla uyuşmuyor.');
  if (extension === 'udf' && !(await isUdf(file))) return fail(BAD_UDF);

  const admin = createAdminClient();
  const id = randomUUID();
  const metadata = { office: context.bureauId, extension, clientVisible: true, fromClient: true };
  let store: ReturnType<typeof localDocuments>;
  try {
    store = localDocuments();
    await store?.ready();
  } catch {
    return fail('Belge alanı şu anda kullanılamıyor. Biraz sonra tekrar deneyin.', 503);
  }

  // Kayıt, belge depoya tam yazılana kadar silinmiş sayılır; hiçbir ekranda görünmez.
  const reserved = await admin.from('case_documents').insert({
    id,
    case_id: caseId.data,
    file_name: fileName,
    mime_type: mimeType,
    file_size: file.size,
    uploaded_by: context.userId,
    storage_path: store ? externalPath(caseId.data, id) : null,
    content_base64: store ? null : Buffer.from(await file.arrayBuffer()).toString('base64'),
    deleted_at: new Date().toISOString(),
    metadata: { ...metadata, pending: true },
  });
  if (reserved.error) return fail('Belge kaydedilemedi. Tekrar deneyin.', 503);

  if (store) {
    try {
      const quota = await checkReservation(admin, context.userId, context.bureauId, true);
      if (quota) {
        await admin.from('case_documents').update({ storage_path: null }).eq('id', id);
        return fail('Belge alanınız doldu. Büronuzla iletişime geçin.', 413);
      }
      await store.write(id, file.size, 0, file, mimeType);
      await store.verify(id, file.size);
    } catch {
      return fail('Belge yüklenemedi. Tekrar deneyin.', 503);
    }
  }

  const saved = await admin
    .from('case_documents')
    .update({ deleted_at: null, metadata: { ...metadata, pending: false } })
    .eq('id', id)
    .select('id')
    .maybeSingle();
  if (saved.error || !saved.data) return fail('Belge kaydedilemedi. Tekrar deneyin.', 503);

  await Promise.all([
    admin.from('case_timeline_events').insert({
      case_id: caseId.data,
      event_type: 'document_upload',
      title: 'Müvekkil belge gönderdi',
      description: fileName,
      metadata: { documentId: id, fromClient: true, mimeType, fileSize: file.size },
      created_by: context.userId,
    }),
    logDashboardAudit(admin, {
      actorUserId: context.userId,
      action: 'portal_document_uploaded',
      entityType: 'case_document',
      entityId: id,
      metadata: { caseId: caseId.data },
    }),
  ]);
  return Response.json({ id });
}
