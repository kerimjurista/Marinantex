import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({ limit: vi.fn(), rpc: vi.fn() }));
vi.mock('@upstash/redis', () => ({ Redis: class {} }));
vi.mock('@upstash/ratelimit', () => ({
  Ratelimit: class { static slidingWindow = () => ({}); limit = mocked.limit; },
}));
vi.mock('@/utils/supabase/admin', () => ({
  createAdminClient: () => ({ rpc: (...args: unknown[]) => ({ abortSignal: () => mocked.rpc(...args) }) }),
}));

const input = { key: 'login:203.0.113.7:ayse@example.com', limit: 2, windowMs: 60_000 };
async function load() {
  vi.resetModules();
  return (await import('@/lib/security/rate-limit')).checkDistributedRateLimit;
}

describe('ortak istek sınırı', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('UPSTASH_REDIS_REST_URL', 'https://redis.example.com');
    vi.stubEnv('UPSTASH_REDIS_REST_TOKEN', 'test');
  });

  it('Upstash çalışırken veritabanına gitmez', async () => {
    mocked.limit.mockResolvedValue({ success: true, limit: 2, remaining: 1, reset: 1 });
    expect((await (await load())(input)).allowed).toBe(true);
    expect(mocked.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ['hata verirse', () => mocked.limit.mockRejectedValue(new Error('down'))],
    ['süreyi aşarsa', () => mocked.limit.mockResolvedValue({ success: true, reason: 'timeout' })],
  ])('Upstash %s ortak sayacın kararını uygular, anahtarı açık yazmaz', async (_name, fail) => {
    fail();
    mocked.rpc.mockResolvedValue({ data: [{ allowed: false, remaining: 0, reset_at_ms: '99' }], error: null });
    expect(await (await load())(input)).toEqual({ allowed: false, limit: 2, remaining: 0, resetAt: 99 });
    const [name, args] = mocked.rpc.mock.calls[0]!;
    expect(name).toBe('consume_rate_limit');
    expect(args.p_key_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(args)).not.toContain('ayse');
  });

  it('veritabanı da yanıt vermezse sunucu kendi sayar ve bir süre yeniden sormaz', async () => {
    mocked.limit.mockRejectedValue(new Error('down'));
    mocked.rpc.mockResolvedValue({ data: null, error: { message: 'yok' } });
    const check = await load();
    expect([(await check(input)).allowed, (await check(input)).allowed, (await check(input)).allowed]).toEqual([true, true, false]);
    expect(mocked.rpc).toHaveBeenCalledOnce();
  });
});
