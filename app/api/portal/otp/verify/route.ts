import { cookies } from 'next/headers';
import { z } from 'zod';
import { OTP_TTL_SECONDS, PORTAL_OTP_TICKET_COOKIE, verifyOtpAttempt } from '@/lib/portal/otp-store';
import { createClient } from '@/utils/supabase/server';
import { extractRequestIp } from '@/lib/portal/audit';
import { issuePortalSession, setPortalSessionCookies } from '@/lib/portal/session';
import { checkDistributedRateLimit } from '@/lib/security/rate-limit';

const bodySchema = z.object({
  sessionId: z.string().uuid(),
  code: z.string().length(6),
});

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.trunc(parsed);
}

export async function POST(request: Request) {
  const parsed = bodySchema.safeParse(await request.json());

  if (!parsed.success) {
    return new Response('OTP doğrulama verisi geçersiz.', { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    return new Response('Portal oturumu doğrulanamadı.', { status: 401 });
  }

  const profileResult = await supabase.from('profiles').select('role, bureau_id').eq('id', user.id).maybeSingle();
  if (profileResult.error || profileResult.data?.role !== 'client') {
    return new Response('Portal 2FA yalnızca müvekkil hesabı içindir.', { status: 403 });
  }
  if (!profileResult.data.bureau_id) {
    return new Response('Tenant kapsamı doğrulanamadı.', { status: 403 });
  }

  const email = String(user.email ?? '').trim().toLowerCase();
  if (!email) {
    return new Response('Kullanıcı e-posta bilgisi doğrulanamadı.', { status: 400 });
  }

  const cookieStore = await cookies();
  const otpTicket = cookieStore.get(PORTAL_OTP_TICKET_COOKIE)?.value ?? null;
  const ipAddress = extractRequestIp(request);
  const verifyRateLimit = await checkDistributedRateLimit({
    key: `portal:otp:verify:user:${user.id}:ip:${ipAddress}`,
    limit: parsePositiveInt(process.env.PORTAL_OTP_VERIFY_RATE_LIMIT, 12),
    windowMs: parsePositiveInt(process.env.PORTAL_OTP_VERIFY_RATE_LIMIT_WINDOW_MS, 10 * 60_000),
    prefix: 'marinantex:portal:otp:verify',
  });
  if (!verifyRateLimit.allowed) {
    return Response.json(
      { error: 'Çok fazla doğrulama denemesi. Lütfen sonra tekrar deneyin.' },
      {
        status: 429,
        headers: {
          'x-ratelimit-limit': String(verifyRateLimit.limit),
          'x-ratelimit-remaining': String(verifyRateLimit.remaining),
          'x-ratelimit-reset': String(verifyRateLimit.resetAt),
        },
      }
    );
  }

  const otpAttemptRateLimit = await checkDistributedRateLimit({
    key: `portal:otp:attempt:session:${parsed.data.sessionId}:email:${email}`,
    limit: parsePositiveInt(process.env.PORTAL_OTP_VERIFY_ATTEMPT_LIMIT, 6),
    windowMs: parsePositiveInt(process.env.PORTAL_OTP_VERIFY_ATTEMPT_WINDOW_MS, OTP_TTL_SECONDS * 1_000),
    prefix: 'marinantex:portal:otp:attempt',
  });
  if (!otpAttemptRateLimit.allowed) {
    cookieStore.set(PORTAL_OTP_TICKET_COOKIE, '', {
      path: '/',
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      maxAge: 0,
    });
    return Response.json(
      { error: 'OTP deneme limiti aşıldı. Yeni kod isteyin.' },
      {
        status: 429,
        headers: {
          'x-ratelimit-limit': String(otpAttemptRateLimit.limit),
          'x-ratelimit-remaining': String(otpAttemptRateLimit.remaining),
          'x-ratelimit-reset': String(otpAttemptRateLimit.resetAt),
        },
      }
    );
  }

  const verification = verifyOtpAttempt({
    sessionId: parsed.data.sessionId,
    code: parsed.data.code,
    email,
    ticketToken: otpTicket,
  });

  if (!verification.valid) {
    if (verification.nextTicketToken) {
      cookieStore.set(PORTAL_OTP_TICKET_COOKIE, verification.nextTicketToken, {
        path: '/',
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: OTP_TTL_SECONDS,
      });
    } else if (verification.shouldClearTicket) {
      cookieStore.set(PORTAL_OTP_TICKET_COOKIE, '', {
        path: '/',
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        maxAge: 0,
      });
    }

    if (verification.reason === 'attempts_exceeded') {
      return new Response('OTP deneme limiti aşıldı. Yeni kod isteyin.', { status: 429 });
    }
    return new Response('OTP kodu doğrulanamadı.', { status: 401 });
  }

  let issuedSession:
    | {
        sessionId: string;
        deviceId: string;
        accessExpiresAt: string;
        refreshExpiresAt: string;
        persisted: boolean;
      }
    | undefined;

  try {
    const createdSession = await issuePortalSession({
      userId: user.id,
      tenantId: profileResult.data.bureau_id,
      cookieStore,
      ipAddress,
      userAgent: request.headers.get('user-agent'),
      preferredDeviceName: request.headers.get('x-device-name'),
      twoFactorMethod: 'email_otp',
    });

    setPortalSessionCookies(cookieStore, {
      accessToken: createdSession.accessToken,
      refreshToken: createdSession.refreshToken,
      sessionId: createdSession.sessionId,
      deviceId: createdSession.deviceId,
    });

    issuedSession = {
      sessionId: createdSession.sessionId,
      deviceId: createdSession.deviceId,
      accessExpiresAt: createdSession.accessExpiresAt,
      refreshExpiresAt: createdSession.refreshExpiresAt,
      persisted: createdSession.persisted,
    };
  } catch {
    issuedSession = undefined;
  }

  cookieStore.set('portal_2fa_verified', 'true', {
    path: '/',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 60 * 60 * 8,
  });
  cookieStore.set(PORTAL_OTP_TICKET_COOKIE, '', {
    path: '/',
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 0,
  });

  return Response.json({
    success: true,
    sessionId: issuedSession?.sessionId ?? null,
    deviceId: issuedSession?.deviceId ?? null,
    accessExpiresAt: issuedSession?.accessExpiresAt ?? null,
    refreshExpiresAt: issuedSession?.refreshExpiresAt ?? null,
    persisted: issuedSession?.persisted ?? false,
  });
}
