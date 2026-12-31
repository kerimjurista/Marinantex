import { createHash } from 'node:crypto';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { checkSimpleRateLimit, type RateLimitResult } from '@/lib/source-search/simple-rate-limit';

interface DistributedRateLimitInput {
  key: string;
  limit: number;
  windowMs: number;
  prefix?: string;
}

const UPSTASH_URL = process.env.UPSTASH_REDIS_REST_URL?.trim();
const UPSTASH_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
// Upstash yanıt vermezse istek bekletilmez ve geçirilmez: yedek sınıra düşülür.
const UPSTASH_TIMEOUT_MS = 1_000;
const redis =
  UPSTASH_URL && UPSTASH_TOKEN ? new Redis({ url: UPSTASH_URL, token: UPSTASH_TOKEN, retry: false }) : null;
const limiterCache = new Map<string, Ratelimit>();
// Upstash bir kez yanıt vermezse bir süre doğrudan yedek sınır kullanılır.
const UPSTASH_COOLDOWN_MS = 30_000;
let upstashDownUntil = 0;

function resolveLimiter(limit: number, windowMs: number, prefix: string): Ratelimit | null {
  if (!redis) return null;

  const seconds = Math.max(1, Math.trunc(windowMs / 1_000));
  const cacheKey = `${prefix}:${limit}:${seconds}`;
  const existing = limiterCache.get(cacheKey);
  if (existing) return existing;

  const created = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(limit, `${seconds} s`),
    prefix,
    analytics: false,
    timeout: UPSTASH_TIMEOUT_MS,
  });
  limiterCache.set(cacheKey, created);
  return created;
}

// İlk yedek ortak veritabanıdır: bütün sunucular aynı sayacı görür. O da yanıt vermezse sunucu kendi belleğinde sayar.
const DATABASE_TIMEOUT_MS = 1_500;
let databaseDownUntil = 0;

export async function checkSharedFallback(input: DistributedRateLimitInput, prefix: string): Promise<RateLimitResult> {
  const local = () => checkSimpleRateLimit(input.key, input.limit, input.windowMs);
  if (Date.now() < databaseDownUntil) return local();
  try {
    const { createAdminClient } = await import('@/utils/supabase/admin');
    const { data, error } = await createAdminClient()
      .rpc('consume_rate_limit', {
        // Anahtar IP adresi veya e-posta içerebilir; veritabanına yalnız özeti yazılır.
        p_key_hash: createHash('sha256').update(`${prefix}:${input.key}`).digest('hex'),
        p_limit: input.limit,
        p_window_ms: Math.trunc(input.windowMs),
      })
      .abortSignal(AbortSignal.timeout(DATABASE_TIMEOUT_MS));
    const row = (data as { allowed: boolean; remaining: number; reset_at_ms: number }[] | null)?.[0];
    if (error || !row) throw new Error('shared rate limit unavailable');
    return { allowed: row.allowed, limit: input.limit, remaining: row.remaining, resetAt: Number(row.reset_at_ms) };
  } catch {
    databaseDownUntil = Date.now() + UPSTASH_COOLDOWN_MS;
    return local();
  }
}

export async function checkDistributedRateLimit(input: DistributedRateLimitInput): Promise<RateLimitResult> {
  const prefix = input.prefix ?? 'marinantex:rate-limit';
  const fallback = () => checkSharedFallback(input, prefix);
  const limiter = resolveLimiter(input.limit, input.windowMs, prefix);

  if (!limiter || Date.now() < upstashDownUntil) {
    return fallback();
  }

  try {
    const result = await limiter.limit(input.key);
    // Süre aşımında kütüphane isteği geçirir; bunun yerine yedek sınır uygulanır.
    if (result.reason === 'timeout') {
      upstashDownUntil = Date.now() + UPSTASH_COOLDOWN_MS;
      return fallback();
    }
    return {
      allowed: result.success,
      limit: result.limit,
      remaining: Math.max(result.remaining, 0),
      resetAt: result.reset,
    };
  } catch {
    upstashDownUntil = Date.now() + UPSTASH_COOLDOWN_MS;
    return fallback();
  }
}

