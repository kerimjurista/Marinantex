import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, expect, it } from 'vitest';

const db = new PGlite();
const key = 'a'.repeat(64);
const consume = async (hash = key, limit = 2, windowMs = 60_000) =>
  (await db.query<{ allowed: boolean; remaining: number; reset_at_ms: number }>(
    'select * from public.consume_rate_limit($1, $2, $3)', [hash, limit, windowMs],
  )).rows[0]!;

beforeAll(async () => {
  await db.exec('create role anon; create role authenticated; create role service_role;');
  await db.exec(readFileSync('supabase/migrations/20270101090000_shared_rate_limit.sql', 'utf8'));
});
afterAll(() => db.close());

it('sınıra kadar izin verir, sonra süre dolana dek durdurur', async () => {
  const first = await consume();
  expect(first).toMatchObject({ allowed: true, remaining: 1 });
  expect(Number(first.reset_at_ms)).toBeGreaterThan(Date.now() + 50_000);
  expect(await consume()).toMatchObject({ allowed: true, remaining: 0 });
  const blocked = await consume();
  expect(blocked).toMatchObject({ allowed: false, remaining: 0 });
  expect(blocked.reset_at_ms).toBe(first.reset_at_ms);
  expect((await consume('b'.repeat(64))).allowed).toBe(true);
  await db.query("update public.rate_limit_counters set reset_at = now() - interval '1 second' where key_hash = $1", [key]);
  expect(await consume()).toMatchObject({ allowed: true, remaining: 1 });
});

it('süresi dolan satırları temizler, açık anahtarı reddeder', async () => {
  await db.query("update public.rate_limit_counters set reset_at = now() - interval '2 minutes'");
  await consume('c'.repeat(64));
  expect((await db.query('select key_hash from public.rate_limit_counters')).rows).toEqual([{ key_hash: 'c'.repeat(64) }]);
  await expect(consume('ayse@example.com')).rejects.toThrow('Geçersiz istek sınırı');
});

it('yalnız sunucu anahtarıyla çağrılır', async () => {
  const { rows } = await db.query(`select r as role,
    has_function_privilege(r, 'public.consume_rate_limit(text,integer,bigint)', 'execute') as call,
    has_table_privilege(r, 'public.rate_limit_counters', 'select') as read
    from unnest(array['anon','authenticated','service_role']) r`);
  expect(rows).toEqual([
    { role: 'anon', call: false, read: false },
    { role: 'authenticated', call: false, read: false },
    { role: 'service_role', call: true, read: false },
  ]);
});
