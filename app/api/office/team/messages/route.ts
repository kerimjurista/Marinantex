import { z } from 'zod';
import { isThreadMember } from '@/lib/office/threads.server';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { createAdminClient } from '@/utils/supabase/admin';
import { logDashboardAudit } from '@/lib/dashboard/audit';

const sendMessageSchema = z.object({
  threadId: z.string().uuid(),
  body: z.string().min(1).max(4000),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export async function GET(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) {
    return Response.json({ error: access.message }, { status: access.status });
  }

  const url = new URL(request.url);
  const threadId = url.searchParams.get('threadId');

  if (!threadId) {
    return Response.json({ error: 'threadId gereklidir.' }, { status: 400 });
  }

  const threadIdParsed = z.string().uuid().safeParse(threadId);
  if (!threadIdParsed.success) {
    return Response.json({ error: 'threadId geçersiz.' }, { status: 400 });
  }

  const limit = Math.min(1000, Math.max(100, Math.trunc(Number(url.searchParams.get('limit'))) || 0));
  const admin = createAdminClient();
  const isMember = await isThreadMember(admin, { threadId, userId: access.userId });
  if (!isMember) {
    return Response.json({ error: 'Bu sohbeti görüntüleme yetkiniz yok.' }, { status: 403 });
  }

  const { data, error } = await admin
    .from('office_messages')
    .select('id, thread_id, sender_id, body, metadata, is_deleted, edited_at, created_at')
    .eq('thread_id', threadId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    return Response.json({ error: 'Mesajlar alınamadı.' }, { status: 500 });
  }

  await admin
    .from('office_thread_members')
    .update({ last_read_at: new Date().toISOString() })
    .eq('thread_id', threadId)
    .eq('user_id', access.userId);

  return Response.json({ messages: (data ?? []).reverse() });
}

export async function POST(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) {
    return Response.json({ error: access.message }, { status: access.status });
  }

  const parsed = sendMessageSchema.safeParse(await request.json());
  if (!parsed.success) {
    return Response.json({ error: 'Geçersiz mesaj verisi.' }, { status: 400 });
  }

  const payload = parsed.data;
  const admin = createAdminClient();
  const isMember = await isThreadMember(admin, { threadId: payload.threadId, userId: access.userId });
  if (!isMember) {
    return Response.json({ error: 'Bu sohbete mesaj gönderme yetkiniz yok.' }, { status: 403 });
  }

  let insertResponse: { data: { id: string } | null; error: { message?: string } | null } | null = null;
  let lastErrorMessage: string | null = null;

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const response = await admin
      .from('office_messages')
      .insert({
        thread_id: payload.threadId,
        sender_id: access.userId,
        body: payload.body,
        metadata: { ...(payload.metadata ?? {}), retryAttempt: attempt },
      })
      .select('id, thread_id, sender_id, body, metadata, is_deleted, edited_at, created_at')
      .single();

    insertResponse = response;
    if (!response.error && response.data) {
      break;
    }

    lastErrorMessage = response.error?.message ?? 'Mesaj insert hatası';
  }

  if (!insertResponse || insertResponse.error || !insertResponse.data) {
    await logDashboardAudit(admin, {
      actorUserId: access.userId,
      action: 'office_message_send_failed',
      entityType: 'office_thread',
      entityId: payload.threadId,
      metadata: {
        reason: lastErrorMessage,
      },
    });
    return Response.json({ error: 'Mesaj gönderilemedi.' }, { status: 500 });
  }

  const data = insertResponse.data;

  const now = new Date().toISOString();
  await admin.from('office_threads').update({ last_message_at: now }).eq('id', payload.threadId);

  await logDashboardAudit(admin, {
    actorUserId: access.userId,
    action: 'office_message_sent',
    entityType: 'office_message',
    entityId: data.id,
    metadata: {
      threadId: payload.threadId,
      length: payload.body.length,
    },
  });

  return Response.json({ message: data });
}
