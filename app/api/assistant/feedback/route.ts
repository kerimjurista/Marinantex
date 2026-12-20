import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { getSessionUser } from '@/lib/auth/session';
import { checkAssistantRateLimit } from '@/lib/assistant/rate-limit';
import { writeAuditLog } from '@/lib/assistant/repository';

export const runtime = 'nodejs';

const feedbackSchema = z.object({
  conversationId: z.string().uuid().optional(),
  messageId: z.string().min(1).max(120),
  useful: z.boolean(),
});

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return Response.json({ error: 'Oturum doğrulanamadı.' }, { status: 401 });
  }

  const rate = checkAssistantRateLimit({
    key: `assistant-feedback:${user.id}`,
    limit: 80,
    windowMs: 60_000,
  });
  if (!rate.ok) {
    return Response.json({ error: 'Çok sık geri bildirim gönderildi.' }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const parsed = feedbackSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json({ error: 'Geçersiz geri bildirim isteği.' }, { status: 400 });
  }

  await writeAuditLog({
    user,
    category: 'assistant_feedback',
    action: parsed.data.useful ? 'useful' : 'not_useful',
    summary: parsed.data.useful ? 'Asistan yanıtı yararlı bulundu.' : 'Asistan yanıtı yetersiz bulundu.',
    entityType: 'assistant_message',
    entityId: parsed.data.messageId,
    details: {
      conversationId: parsed.data.conversationId ?? null,
      useful: parsed.data.useful,
    } as Prisma.InputJsonValue,
  });

  return Response.json({ ok: true });
}
