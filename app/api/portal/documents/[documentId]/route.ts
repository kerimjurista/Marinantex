import { z } from 'zod';
import { findPortalCase, requirePortalClientAccess } from '@/lib/portal/access';
import { HIDDEN_FROM_CLIENT, isSentByOther } from '@/lib/portal/document-visibility';
import { logDashboardAudit } from '@/lib/dashboard/audit';
import { documentDownload } from '@/lib/dashboard/document-storage';
import { createAdminClient } from '@/utils/supabase/admin';

export async function GET(_request: Request, { params }: { params: Promise<{ documentId: string }> }) {
  const access = await requirePortalClientAccess();
  if (!access.ok) return new Response(access.message, { status: access.status });

  const id = z.string().uuid().safeParse((await params).documentId);
  if (!id.success) return new Response('Belge bulunamadı.', { status: 404 });

  const admin = createAdminClient();
  const { data: row } = await admin
    .from('case_documents')
    .select('id, case_id, file_name, mime_type, file_size, storage_path, content_base64, uploaded_by, metadata')
    .eq('id', id.data)
    .is('deleted_at', null)
    .not('metadata', 'cs', HIDDEN_FROM_CLIENT)
    .maybeSingle();
  if (!row || isSentByOther(row, access.context.userId) || !(await findPortalCase(access.context, row.case_id))) {
    return new Response('Belge bulunamadı.', { status: 404 });
  }

  const download = await documentDownload(admin, row.case_id, row);
  if (download.status < 400) {
    await logDashboardAudit(admin, {
      actorUserId: access.context.userId,
      action: 'portal_document_downloaded',
      entityType: 'case_document',
      entityId: row.id,
      metadata: { caseId: row.case_id },
    });
  }
  return download;
}
