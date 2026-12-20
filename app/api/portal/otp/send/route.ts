import { cookies } from 'next/headers';
import { z } from 'zod';
import { createOtpTicket, issueOtp, OTP_TTL_SECONDS, PORTAL_OTP_TICKET_COOKIE } from '@/lib/portal/otp-store';
import { extractRequestIp } from '@/lib/portal/audit';
import { checkDistributedRateLimit } from '@/lib/security/rate-limit';
import { createClient } from '@/utils/supabase/server';

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.trunc(parsed);
}

const bodySchema = z.object({
  email: z.string().email().optional(),
});

export async function POST(request: Request) {
  const parsed = bodySchema.safeParse(await request.json());

  if (!parsed.success) {
    return new Response('Geçersiz e-posta.', { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return new Response('Portal oturumu doğrulanamadı.', { status: 401 });
  }

  const profileResult = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (profileResult.error || profileResult.data?.role !== 'client') {
    return new Response('Portal 2FA yalnızca müvekkil hesabı içindir.', { status: 403 });
  }

  const sessionEmail = String(user.email ?? '').trim().toLowerCase();
  if (!sessionEmail) {
    return new Response('Kullanıcı e-posta bilgisi doğrulanamadı.', { status: 400 });
  }

  const requestedEmail = parsed.data.email?.trim().toLowerCase();
  if (requestedEmail && requestedEmail !== sessionEmail) {
    return new Response('OTP yalnızca aktif oturum e-postasına gönderilebilir.', { status: 400 });
  }

  const ipAddress = extractRequestIp(request);
  const rateLimit = await checkDistributedRateLimit({
    key: `portal:otp:send:user:${user.id}:ip:${ipAddress}`,
    limit: parsePositiveInt(process.env.PORTAL_OTP_SEND_RATE_LIMIT, 6),
    windowMs: parsePositiveInt(process.env.PORTAL_OTP_SEND_RATE_LIMIT_WINDOW_MS, 10 * 60_000),
    prefix: 'marinantex:portal:otp:send',
  });
  if (!rateLimit.allowed) {
    return Response.json(
      { error: 'Çok fazla OTP talebi. Lütfen sonra tekrar deneyin.' },
      {
        status: 429,
        headers: {
          'x-ratelimit-limit': String(rateLimit.limit),
          'x-ratelimit-remaining': String(rateLimit.remaining),
          'x-ratelimit-reset': String(rateLimit.resetAt),
        },
      }
    );
  }

  const issued = issueOtp(sessionEmail);
  const cookieStore = await cookies();
  const ticket = createOtpTicket(issued.sessionId, issued.code, sessionEmail);
  cookieStore.set(PORTAL_OTP_TICKET_COOKIE, ticket, {
    path: '/',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: OTP_TTL_SECONDS,
  });

  return Response.json({
    sessionId: issued.sessionId,
  });
}
