import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';

interface RateLimitResult {
  success: boolean;
  remaining: number;
  limit: number;
  reset: number;
}

function estimateTokenUsage(text: string): number {
  const roughTokenCount = Math.ceil(text.length / 4);
  return Math.max(1, roughTokenCount);
}

const upstashUrl = process.env.UPSTASH_REDIS_REST_URL;
const upstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;

const TOKENS_PER_MINUTE = 60_000;
const WINDOW_MS = 60_000;
const redis = upstashUrl && upstashToken ? new Redis({ url: upstashUrl, token: upstashToken, retry: false }) : null;

const ratelimit = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(TOKENS_PER_MINUTE, '1 m'),
      analytics: false,
      timeout: 1_000,
      prefix: 'babylexit:ai:token',
    })
  : null;

// Upstash yoksa veya yanıt vermezse bellek içi token sınırı uygulanır.
const UPSTASH_COOLDOWN_MS = 30_000;
let upstashDownUntil = 0;
const localBuckets = new Map<string, { used: number; resetAt: number }>();
function localTokenLimit(identifier: string, cost: number): RateLimitResult {
  const now = Date.now();
  const bucket = localBuckets.get(identifier);
  const current = bucket && now < bucket.resetAt ? bucket : { used: 0, resetAt: now + WINDOW_MS };
  const success = current.used + cost <= TOKENS_PER_MINUTE;
  if (success) current.used += cost;
  localBuckets.set(identifier, current);
  return { success, remaining: Math.max(TOKENS_PER_MINUTE - current.used, 0), limit: TOKENS_PER_MINUTE, reset: current.resetAt };
}

export async function enforceTokenRateLimit(identifier: string, textPayload: string): Promise<RateLimitResult> {
  const tokenCost = estimateTokenUsage(textPayload);
  if (!ratelimit || Date.now() < upstashDownUntil) return localTokenLimit(identifier, tokenCost);

  let result: Awaited<ReturnType<Ratelimit['limit']>>;
  try {
    result = await ratelimit.limit(identifier, { rate: tokenCost });
  } catch {
    upstashDownUntil = Date.now() + UPSTASH_COOLDOWN_MS;
    return localTokenLimit(identifier, tokenCost);
  }
  if (result.reason === 'timeout') {
    upstashDownUntil = Date.now() + UPSTASH_COOLDOWN_MS;
    return localTokenLimit(identifier, tokenCost);
  }

  return {
    success: result.success,
    remaining: result.remaining,
    limit: result.limit,
    reset: result.reset,
  };
}
