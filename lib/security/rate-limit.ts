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
const redis = UPSTASH_URL && UPSTASH_TOKEN ? new Redis({ url: UPSTASH_URL, token: UPSTASH_TOKEN }) : null;
const limiterCache = new Map<string, Ratelimit>();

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
    analytics: true,
  });
  limiterCache.set(cacheKey, created);
  return created;
}

export async function checkDistributedRateLimit(input: DistributedRateLimitInput): Promise<RateLimitResult> {
  const prefix = input.prefix ?? 'marinantex:rate-limit';
  const fallback = () => checkSimpleRateLimit(input.key, input.limit, input.windowMs);
  const limiter = resolveLimiter(input.limit, input.windowMs, prefix);

  if (!limiter) {
    return fallback();
  }

  try {
    const result = await limiter.limit(input.key);
    return {
      allowed: result.success,
      limit: result.limit,
      remaining: Math.max(result.remaining, 0),
      resetAt: result.reset,
    };
  } catch {
    return fallback();
  }
}

