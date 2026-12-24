import { z } from 'zod';
import { findPortalCase, requirePortalClientAccess } from '@/lib/portal/access';
import { logDashboardAudit } from '@/lib/dashboard/audit';
import { checkDistributedRateLimit } from '@/lib/security/rate-limit';
import { createAdminClient } from '@/utils/supabase/admin';

const bodySchema = z.object({
  message: z.string().trim().min(1).max(4000),
  caseId: z.string().uuid().nullish(),
});

/** Müvekkilin büroya yazdığı mesaj; büronun mesajlarıyla aynı kayıtta durur. */
export async function POST(request: Request) {
  const access = await requirePortalClientAccess();
  if (!access.ok) return Response.json({ error: access.message }, { status: access.status });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Mesaj boş veya 4000 karakterden uzun olamaz.' }, { status: 400 });

  const { context } = access;
  const limit = await checkDistributedRateLimit({
    key: context.userId,
    limit: 15,
    windowMs: 60_000,
    prefix: 'marinantex:portal:messages',
  });
  if (!limit.allowed) return Response.json({ error: 'Kısa sürede çok fazla mesaj gönderdiniz. Biraz sonra tekrar deneyin.' }, { status: 429 });

  const caseId = parsed.data.caseId ?? null;
  if (caseId && !(await findPortalCase(context, caseId))) {
    return Response.json({ error: 'Bu dosya için mesaj gönderemezsiniz.' }, { status: 403 });
  }

  const admin = createAdminClient();
  const saved = await admin
    .from('messages')
    .insert({
      client_id: context.clientId,
      case_id: caseId,
      sender_user_id: context.userId,
      message_type: 'direct',
      body: parsed.data.message,
      // Büronun bildirimleri bu iki alanla bulunur.
      metadata: { source: 'portal', bureauId: context.bureauId },
      status: 'sent',
    })
    .select('id')
    .single();
  if (saved.error || !saved.data) return Response.json({ error: 'Mesaj kaydedilemedi. Tekrar deneyin.' }, { status: 500 });

  await logDashboardAudit(admin, {
    actorUserId: context.userId,
    action: 'portal_message_sent',
    entityType: 'message',
    entityId: saved.data.id,
    metadata: { caseId, clientId: context.clientId },
  });
  return Response.json({ id: saved.data.id });
}
