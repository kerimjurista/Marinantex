import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const jar = vi.hoisted(() => new Map<string, string>());
const counts = vi.hoisted(() => new Map<string, number>());
vi.mock('next/headers', () => ({ cookies: async () => ({ get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined), set: (name: string, value: string) => jar.set(name, value) }) }));
vi.mock('@/utils/supabase/admin', async () => { const { from } = await import('./site-db'); return { createAdminClient: () => ({ from }) }; });
vi.mock('@/utils/supabase/server', async () => { const { session } = await import('./site-db'); return { createClient: async () => session() }; });
vi.mock('@/lib/security/rate-limit', () => ({ checkDistributedRateLimit: async ({ key, limit }: { key: string; limit: number }) => { counts.set(key, (counts.get(key) ?? 0) + 1); return { allowed: counts.get(key)! <= limit }; } }));
import { mock } from './site-db';
import { POST } from '@/app/api/site/giris/route';
import * as site from '@/app/api/site/route';
import * as team from '@/app/api/site/team/route';
import * as photo from '@/app/api/site/team/photo/route';
import * as approvals from '@/app/api/site/approvals/route';
import * as posts from '@/app/api/site/posts/route';
import { betaAllowed } from '@/lib/site/beta.server';

const A = randomUUID(), B = randomUUID();
const CODE = 'deneme-kodu';
const as = (id: string | null) => { mock.user = id ? { id, email: 'ada@example.test' } : null; };
const enter = (code: unknown) => POST(new Request('http://x/api', { method: 'POST', body: JSON.stringify({ code }) }));
const get = (path = '') => new Request('http://x/api' + path);
const all = async () => (await Promise.all([site.GET(get()), posts.GET(get()), team.GET(get()), approvals.GET(), photo.GET(get(`?id=${randomUUID()}`))])).map(({ status }) => status);

beforeEach(() => {
  vi.stubEnv('SITE_BETA_CODE', CODE);
  vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'anahtar');
  jar.clear();
  counts.clear();
  Object.assign(mock, { role: 'lawyer', broken: {}, clock: 0, tables: { lawyer_site_admins: [{ owner: A }] } });
  as(A);
});
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

it('parola girilmeden hiçbir site verisi açılmaz, girilince açılır', async () => {
  expect(await all()).toEqual([403, 403, 403, 403, 403]);
  expect((await enter('yanlis')).status).toBe(403);
  expect(jar.size).toBe(0);
  expect((await enter(` ${CODE} `)).status).toBe(200);
  expect((await all()).slice(0, 4)).toEqual([200, 200, 200, 200]);
});
it('izin başka hesaba, değişen parolaya, süresi geçmiş veya elle yazılmış çereze geçmez', async () => {
  await enter(CODE);
  expect([await betaAllowed(A), await betaAllowed(B)]).toEqual([true, false]);
  const good = jar.get('site-beta')!;
  for (const bad of ['', 'x', `${Number(good.split('.')[0]) + 1}.${good.split('.')[1]}`, `${good.split('.')[0]}.${'a'.repeat(64)}`]) {
    jar.set('site-beta', bad);
    expect(await betaAllowed(A), bad).toBe(false);
  }
  jar.set('site-beta', good);
  vi.useFakeTimers({ now: Date.now() + 31 * 86_400_000, toFake: ['Date'] });
  expect(await betaAllowed(A)).toBe(false);
  vi.useRealTimers();
  vi.stubEnv('SITE_BETA_CODE', 'yeni-kod');
  expect(await betaAllowed(A)).toBe(false);
});
it('deneme sayısı sınırlıdır, sınırdan sonra doğru parola da geçmez', async () => {
  for (let i = 0; i < 5; i++) expect((await enter('yanlis')).status).toBe(403);
  expect((await enter(CODE)).status).toBe(429);
});
it('oturumsuz ve bozuk istek reddedilir', async () => {
  for (const bad of ['', 5, null, 'a'.repeat(61)]) expect((await enter(bad)).status).toBe(400);
  as(null);
  expect((await enter(CODE)).status).toBe(401);
});
it('yayındaki sunucuda parola unutulursa kapalı kalır, "acik" herkese açar', async () => {
  vi.stubEnv('SITE_BETA_CODE', '');
  expect(await betaAllowed(A)).toBe(true);
  vi.stubEnv('VERCEL', '1');
  expect(await betaAllowed(A)).toBe(false);
  expect((await enter('acik')).status).toBe(403);
  vi.stubEnv('SITE_BETA_CODE', 'acik');
  expect(await betaAllowed(A)).toBe(true);
});
