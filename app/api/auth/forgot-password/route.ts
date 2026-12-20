import { botCheck } from '@/lib/security/bot-check';
import { createHash } from 'node:crypto';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { serverEnv } from '@/lib/config/env.server';
import { extractRequestIp } from '@/lib/portal/audit';
import { checkDistributedRateLimit } from '@/lib/security/rate-limit';

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.trunc(parsed);
}

function isSafeNext(nextPath: string | undefined): nextPath is string {
  if (!nextPath) return false;
  return nextPath.startsWith('/') && !nextPath.startsWith('//') && !nextPath.startsWith('/api');
}

function hashEmail(email: string): string {
  return createHash('sha256').update(email).digest('hex');
}

const bodySchema = z.object({
  email: z.string().email(),
  expectedRole: z.enum(['lawyer', 'assistant', 'client']).optional(),
  nextPath: z.string().optional(),
  honeypot: z.string().optional(),
  humanA: z.number().int().min(1).max(20),
  humanB: z.number().int().min(1).max(20),
  humanAnswer: z.number().int().min(0).max(40),
  formStartedAt: z.number().int().positive().optional(),
  turnstileToken: z.string().min(10).optional(),
});

const genericSuccess = {
  success: true,
  message: 'Eğer bu e-posta kayıtlıysa şifre sıfırlama bağlantısı gönderildi.',
};

export async function POST(request: Request) {
  let payloadInput: unknown;
  try {
    payloadInput = await request.json();
  } catch {
    return Response.json({ success: false, error: 'Geçersiz istek gövdesi.' }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(payloadInput);
  if (!parsed.success) {
    return Response.json({ success: false, error: 'Geçersiz istek verisi.' }, { status: 400 });
  }

  const normalizedEmail = parsed.data.email.trim().toLowerCase();
  const ipAddress = extractRequestIp(request);
  const elapsedMs = parsed.data.formStartedAt ? Date.now() - parsed.data.formStartedAt : null;
  const isLikelyBot =
    Boolean(parsed.data.honeypot && parsed.data.honeypot.trim().length > 0) ||
    (elapsedMs !== null && elapsedMs >= 0 && elapsedMs < 1_200);

  if (isLikelyBot) {
    return Response.json(genericSuccess, { status: 200 });
  }

  if (parsed.data.humanA + parsed.data.humanB !== parsed.data.humanAnswer) {
    return Response.json({ success: false, error: 'İnsan doğrulaması başarısız oldu.' }, { status: 400 });
  }

  const turnstileValid = await botCheck(parsed.data.turnstileToken, 'recovery');
  if (!turnstileValid) {
    return Response.json({ success: false, error: 'İnsan doğrulaması başarısız oldu.' }, { status: 400 });
  }

  const ipRateLimit = await checkDistributedRateLimit({
    key: `auth:forgot:ip:${ipAddress}`,
    limit: parsePositiveInt(process.env.AUTH_FORGOT_PASSWORD_RATE_LIMIT, 6),
    windowMs: parsePositiveInt(process.env.AUTH_FORGOT_PASSWORD_RATE_LIMIT_WINDOW_MS, 10 * 60_000),
    prefix: 'marinantex:auth:forgot:ip',
  });

  if (!ipRateLimit.allowed) {
    return Response.json(
      { success: false, error: 'Çok fazla şifre yenileme denemesi yapıldı. Lütfen daha sonra tekrar deneyin.' },
      {
        status: 429,
        headers: {
          'x-ratelimit-limit': String(ipRateLimit.limit),
          'x-ratelimit-remaining': String(ipRateLimit.remaining),
          'x-ratelimit-reset': String(ipRateLimit.resetAt),
        },
      },
    );
  }

  const emailRateLimit = await checkDistributedRateLimit({
    key: `auth:forgot:email:${hashEmail(normalizedEmail)}`,
    limit: parsePositiveInt(process.env.AUTH_FORGOT_PASSWORD_EMAIL_RATE_LIMIT, 4),
    windowMs: parsePositiveInt(process.env.AUTH_FORGOT_PASSWORD_EMAIL_RATE_LIMIT_WINDOW_MS, 30 * 60_000),
    prefix: 'marinantex:auth:forgot:email',
  });

  if (!emailRateLimit.allowed) {
    return Response.json(
      { success: false, error: 'Bu e-posta için kısa sürede çok fazla istek alındı. Lütfen daha sonra tekrar deneyin.' },
      {
        status: 429,
        headers: {
          'x-ratelimit-limit': String(emailRateLimit.limit),
          'x-ratelimit-remaining': String(emailRateLimit.remaining),
          'x-ratelimit-reset': String(emailRateLimit.resetAt),
        },
      },
    );
  }

  const origin = new URL(request.url).origin;
  const redirectUrl = new URL('/reset-password', origin);
  if (parsed.data.expectedRole) {
    redirectUrl.searchParams.set('as', parsed.data.expectedRole);
  }
  if (isSafeNext(parsed.data.nextPath)) {
    redirectUrl.searchParams.set('next', parsed.data.nextPath);
  }

  const supabase = createSupabaseClient(serverEnv.NEXT_PUBLIC_SUPABASE_URL, serverEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
    redirectTo: redirectUrl.toString(),
  });

  if (error) {
    return Response.json({ success: false, error: 'Şifre sıfırlama işlemi şu anda tamamlanamadı. Lütfen tekrar deneyin.' }, { status: 502 });
  }

  return Response.json(genericSuccess, { status: 200 });
}

