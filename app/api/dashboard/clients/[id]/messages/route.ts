import { z } from 'zod';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { createAdminClient } from '@/utils/supabase/admin';
import { logDashboardAudit } from '@/lib/dashboard/audit';
import { canAccessCase } from '@/lib/dashboard/access';
import { canAccessClient } from '@/lib/dashboard/client-access';

const createMessageSchema = z.object({
  body: z.string().min(1).max(5000),
  caseId: z.string().uuid().optional(),
  sendEmailAlso: z.boolean().default(false),
  subject: z.string().trim().max(240).optional(),
});

async function resolveClientEmail(admin: ReturnType<typeof createAdminClient>, clientId: string): Promise<string | null> {
  const result = await admin
    .from('clients')
    .select('email')
    .eq('id', clientId)
    .is('deleted_at', null)
    .maybeSingle<{ email: string | null }>();

  if (result.error || !result.data) {
    return null;
  }

  return result.data.email;
}

async function attemptEmailDelivery(input: {
  to: string;
  subject: string;
  body: string;
  messageId: string;
  clientId: string;
}) {
  const webhook = process.env.CLIENT_EMAIL_WEBHOOK_URL?.trim();

  if (!webhook) {
    return {
      ok: false,
      reason: 'E-posta gönderimi şu anda kapalı.',
    } as const;
  }

  try {
    const response = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        to: input.to,
        subject: input.subject,
        body: input.body,
        messageId: input.messageId,
        clientId: input.clientId,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      return {
        ok: false,
        reason: errorText.slice(0, 240) || 'E-posta servisi hata döndürdü.',
      } as const;
    }

    return { ok: true as const };
  } catch (error) {
    return {
      ok: false,
      reason: error instanceof Error ? error.message : 'E-posta isteği başarısız oldu.',
    } as const;
  }
}

function computeMessageStatus(deliveryRows: Array<{ status: 'pending' | 'sent' | 'failed' }>): 'pending' | 'sent' | 'failed' {
  if (deliveryRows.some((row) => row.status === 'failed')) {
    return 'failed';
  }
  if (deliveryRows.length > 0 && deliveryRows.every((row) => row.status === 'sent')) {
    return 'sent';
  }
  return 'pending';
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) {
    return Response.json({ error: access.message }, { status: access.status });
  }

  const { id: clientId } = await context.params;
  const admin = createAdminClient();
  const allowed = await canAccessClient(admin, {
    clientId,
    userId: access.userId,
  });

  if (!allowed) {
    return Response.json({ error: 'Bu müvekkilin mesajlarını görüntüleme yetkiniz yok.' }, { status: 403 });
  }

  const clientCheck = await admin
    .from('clients')
    .select('id, profile_id')
    .eq('id', clientId)
    .is('deleted_at', null)
    .maybeSingle();

  if (clientCheck.error || !clientCheck.data) {
    return Response.json({ error: 'Müvekkil bulunamadı.' }, { status: 404 });
  }

  const messagesResult = await admin
    .from('messages')
    .select('id, public_ref_code, body, status, case_id, sender_user_id, created_at, updated_at')
    .eq('client_id', clientId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(200);

  if (messagesResult.error) {
    return Response.json({ error: 'Mesaj geçmişi alınamadı.' }, { status: 500 });
  }

  const clientProfileId = clientCheck.data.profile_id;
  const messages = messagesResult.data ?? [];
  const messageIds = messages.map((item) => item.id);

  const deliveriesResult = messageIds.length
    ? await admin
        .from('message_deliveries')
        .select('id, message_id, channel, status, attempts, error_message, delivered_at, last_attempt_at, created_at')
        .in('message_id', messageIds)
    : { data: [], error: null };

  if (deliveriesResult.error) {
    return Response.json({ error: 'Mesaj teslim kayıtları alınamadı.' }, { status: 500 });
  }

  const deliveriesByMessageId = new Map<string, Array<{
    id: string;
    channel: 'in_app' | 'email' | 'whatsapp';
    status: 'pending' | 'sent' | 'failed';
    attempts: number;
    error_message: string | null;
    delivered_at: string | null;
    last_attempt_at: string | null;
    created_at: string;
  }>>();

  (deliveriesResult.data ?? []).forEach((row) => {
    const current = deliveriesByMessageId.get(row.message_id) ?? [];
    current.push(row);
    deliveriesByMessageId.set(row.message_id, current);
  });

  return Response.json({
    messages: messages.map((message) => {
      const deliveries = deliveriesByMessageId.get(message.id) ?? [];
      const derivedStatus = computeMessageStatus(deliveries.map((item) => ({ status: item.status })));
      return {
        id: message.id,
        publicRefCode: message.public_ref_code,
        body: message.body,
        caseId: message.case_id,
        senderUserId: message.sender_user_id,
        fromClient: message.sender_user_id === clientProfileId,
        // Portaldan yazılan mesajın teslim kaydı yoktur.
        status: deliveries.length ? derivedStatus : message.status,
        createdAt: message.created_at,
        updatedAt: message.updated_at,
        deliveries: deliveries.map((item) => ({
          id: item.id,
          channel: item.channel,
          status: item.status,
          attempts: item.attempts,
          errorMessage: item.error_message,
          deliveredAt: item.delivered_at,
          lastAttemptAt: item.last_attempt_at,
          createdAt: item.created_at,
        })),
      };
    }),
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) {
    return Response.json({ error: access.message }, { status: access.status });
  }

  const parsed = createMessageSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: 'Mesaj boş olamaz ve en çok 5000 karakter olabilir.' }, { status: 400 });
  }

  const payload = parsed.data;
  const { id: clientId } = await context.params;
  const admin = createAdminClient();
  const allowed = await canAccessClient(admin, {
    clientId,
    userId: access.userId,
  });

  if (!allowed) {
    return Response.json({ error: 'Bu müvekkile mesaj gönderme yetkiniz yok.' }, { status: 403 });
  }

  if (payload.caseId) {
    const allowedCase = await canAccessCase(admin, {
      caseId: payload.caseId,
      userId: access.userId,
      role: access.role,
    });

    if (!allowedCase) {
      return Response.json({ error: 'Bu dosyaya mesaj ekleme yetkiniz yok.' }, { status: 403 });
    }

    const clientCaseLinkResult = await admin
      .from('case_clients')
      .select('id')
      .eq('case_id', payload.caseId)
      .eq('client_id', clientId)
      .is('deleted_at', null)
      .limit(1);

    let caseLinkedToClient = (clientCaseLinkResult.data ?? []).length > 0;

    if (clientCaseLinkResult.error && clientCaseLinkResult.error.code !== '42P01') {
      return Response.json({ error: 'Dosya-müvekkil ilişkisi doğrulanamadı.' }, { status: 500 });
    }

    if (!caseLinkedToClient && clientCaseLinkResult.error?.code === '42P01') {
      const legacyClientResult = await admin
        .from('clients')
        .select('profile_id')
        .eq('id', clientId)
        .is('deleted_at', null)
        .maybeSingle<{ profile_id: string | null }>();

      if (legacyClientResult.error) {
        return Response.json({ error: 'Dosya-müvekkil ilişkisi doğrulanamadı.' }, { status: 500 });
      }

      if (legacyClientResult.data?.profile_id) {
        const legacyCaseResult = await admin
          .from('cases')
          .select('id')
          .eq('id', payload.caseId)
          .eq('client_id', legacyClientResult.data.profile_id)
          .limit(1);

        if (legacyCaseResult.error) {
          return Response.json({ error: 'Dosya-müvekkil ilişkisi doğrulanamadı.' }, { status: 500 });
        }

        caseLinkedToClient = (legacyCaseResult.data ?? []).length > 0;
      }
    }

    if (!caseLinkedToClient) {
      return Response.json({ error: 'Seçilen dosya bu müvekkil ile ilişkili değil.' }, { status: 400 });
    }
  }

  const clientEmail = await resolveClientEmail(admin, clientId);

  const messageInsert = await admin
    .from('messages')
    .insert({
      client_id: clientId,
      case_id: payload.caseId ?? null,
      sender_user_id: access.userId,
      message_type: 'direct',
      body: payload.body,
      metadata: {
        sendEmailAlso: payload.sendEmailAlso,
      },
      status: payload.sendEmailAlso ? 'pending' : 'sent',
    })
    .select('id, public_ref_code, created_at, status, case_id')
    .single();

  if (messageInsert.error || !messageInsert.data) {
    return Response.json({ error: 'Mesaj oluşturulamadı.' }, { status: 500 });
  }

  const message = messageInsert.data;

  await admin
    .from('message_deliveries')
    .insert({
      message_id: message.id,
      channel: 'in_app',
      status: 'sent',
      attempts: 1,
      delivered_at: new Date().toISOString(),
      last_attempt_at: new Date().toISOString(),
    });

  let emailDeliveryStatus: 'pending' | 'sent' | 'failed' = 'pending';
  let emailDeliveryError: string | null = null;

  if (payload.sendEmailAlso) {
    if (!clientEmail) {
      emailDeliveryStatus = 'failed';
      emailDeliveryError = 'Müvekkil e-posta adresi bulunamadı.';
    } else {
      const emailResult = await attemptEmailDelivery({
        to: clientEmail,
        subject: payload.subject?.trim() || 'Ofis Mesajı',
        body: payload.body,
        messageId: message.id,
        clientId,
      });

      if (!emailResult.ok) {
        emailDeliveryStatus = 'failed';
        emailDeliveryError = emailResult.reason;
      } else {
        emailDeliveryStatus = 'sent';
      }
    }

    await admin.from('message_deliveries').insert({
      message_id: message.id,
      channel: 'email',
      status: emailDeliveryStatus,
      attempts: 1,
      error_message: emailDeliveryError,
      delivered_at: emailDeliveryStatus === 'sent' ? new Date().toISOString() : null,
      last_attempt_at: new Date().toISOString(),
    });

    await admin
      .from('messages')
      .update({
        status: emailDeliveryStatus === 'failed' ? 'failed' : 'sent',
        updated_at: new Date().toISOString(),
      })
      .eq('id', message.id);
  }

  if (payload.caseId) {
    await admin.from('case_timeline_events').insert({
      case_id: payload.caseId,
      event_type: 'message_sent',
      title: 'Müvekkile mesaj gönderildi',
      description: payload.body,
      metadata: {
        messageId: message.id,
        sendEmailAlso: payload.sendEmailAlso,
        emailStatus: payload.sendEmailAlso ? emailDeliveryStatus : null,
      },
      created_by: access.userId,
    });
  }

  await logDashboardAudit(admin, {
    actorUserId: access.userId,
    action: 'client_message_sent',
    entityType: 'message',
    entityId: message.id,
    metadata: {
      clientId,
      caseId: payload.caseId ?? null,
      sendEmailAlso: payload.sendEmailAlso,
      emailStatus: payload.sendEmailAlso ? emailDeliveryStatus : null,
    },
  });

  return Response.json({
    message: {
      id: message.id,
      publicRefCode: message.public_ref_code,
      status: payload.sendEmailAlso ? (emailDeliveryStatus === 'failed' ? 'failed' : 'sent') : 'sent',
      createdAt: message.created_at,
      caseId: message.case_id,
      emailStatus: payload.sendEmailAlso ? emailDeliveryStatus : null,
      emailError: emailDeliveryError,
    },
  });
}

