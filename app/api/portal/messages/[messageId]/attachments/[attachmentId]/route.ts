import { z } from 'zod';
import { createAdminClient } from '@/utils/supabase/admin';
import { attachmentHeader } from '@/lib/portal/document-visibility';
import { extractRequestIp, writePortalAuditEvent } from '@/lib/portal/audit';
import { requirePortalClientAccess, resolvePortalCaseAccess } from '@/lib/portal/access';
import { extractPortalMessageAttachments } from '@/lib/portal/message-attachments';

interface Params {
  params: Promise<{ messageId: string; attachmentId: string }>;
}

const pathSchema = z.object({
  messageId: z.string().uuid(),
  attachmentId: z.string().uuid(),
});

export async function GET(request: Request, { params }: Params) {
  const parsedPath = pathSchema.safeParse(await params);
  if (!parsedPath.success) {
    return new Response('Geçersiz ek yolu.', { status: 400 });
  }

  const access = await requirePortalClientAccess({ requireTwoFactor: true });
  if (!access.ok) {
    return new Response(access.message, { status: access.status });
  }

  const context = access.context;
  const admin = createAdminClient();
  const messageResult = await admin
    .from('portal_case_messages')
    .select('id, case_id, metadata')
    .eq('id', parsedPath.data.messageId)
    .eq('tenant_id', context.bureauId)
    .eq('client_id', context.clientId)
    .maybeSingle();

  if (messageResult.error || !messageResult.data) {
    return new Response('Mesaj eki bulunamadı.', { status: 404 });
  }

  const allowedCase = await resolvePortalCaseAccess({
    caseId: messageResult.data.case_id,
    clientId: context.clientId,
    profileUserId: context.userId,
    bureauId: context.bureauId,
  });

  if (!allowedCase) {
    return new Response('Bu mesaj ekine erişim yetkiniz yok.', { status: 403 });
  }

  const attachments = extractPortalMessageAttachments(messageResult.data.metadata);
  const attachment = attachments.find((item) => item.id === parsedPath.data.attachmentId);
  if (!attachment) {
    return new Response('Mesaj eki bulunamadı.', { status: 404 });
  }

  let fileBuffer: Buffer;
  try {
    fileBuffer = Buffer.from(attachment.contentBase64, 'base64');
  } catch {
    return new Response('Mesaj eki okunamadı.', { status: 410 });
  }

  await writePortalAuditEvent({
    tenantId: context.bureauId,
    actorUserId: context.userId,
    eventType: 'portal_message_attachment_downloaded',
    objectType: 'portal_case_message',
    objectId: parsedPath.data.messageId,
    ipAddress: extractRequestIp(request),
    userAgent: request.headers.get('user-agent'),
    result: 'success',
    metadata: {
      caseId: messageResult.data.case_id,
      attachmentId: parsedPath.data.attachmentId,
      fileName: attachment.fileName,
      fileSize: attachment.fileSize,
    },
  }).catch(() => undefined);

  const fileBytes = new Uint8Array(fileBuffer);

  return new Response(fileBytes, {
    status: 200,
    headers: {
      'Content-Type': attachment.mimeType || 'application/octet-stream',
      'Content-Length': String(attachment.fileSize || fileBuffer.length),
      'Content-Disposition': attachmentHeader(attachment.fileName),
      'Cache-Control': 'private, max-age=0, no-store',
    },
  });
}
