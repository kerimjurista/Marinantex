import { beforeEach, expect, it, vi } from 'vitest';

const access = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
const calls = vi.hoisted(() => [] as Array<[string, string, unknown[]]>);
vi.mock('@/lib/office/team-access', () => ({ requireInternalOfficeUser: async () => access.value }));
vi.mock('@/utils/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      const chain: Record<string, unknown> = {
        then: (done: (value: unknown) => void) => done({ data: table === 'cases' ? [{ id: 'dosya-1' }] : [], error: null }),
      };
      for (const name of ['select', 'eq', 'or', 'not', 'gte', 'lte', 'in', 'order', 'limit'])
        chain[name] = (...args: unknown[]) => (calls.push([table, name, args]), chain);
      return chain;
    },
  }),
}));
import { GET } from '@/app/api/assistant/proactive/route';

beforeEach(() => {
  calls.length = 0;
  vi.useFakeTimers({ now: new Date('2027-01-04T15:30:00Z') });
  return () => vi.useRealTimers();
});

it('yardımcı yalnız kendi bürosunun görevlerini okur', async () => {
  access.value = { ok: true, role: 'assistant', userId: 'kisi', bureauId: 'buro' };
  expect((await GET()).status).toBe(200);
  expect(calls).toContainEqual(['cases', 'eq', ['bureau_id', 'buro']]);
  const filters = calls.filter(([table, name]) => table === 'office_tasks' && name === 'or');
  expect(filters).toHaveLength(2);
  for (const [, , [filter]] of filters)
    expect(filter).toBe('case_id.in.(dosya-1),and(case_id.is.null,or(assigned_to.eq.kisi,created_by.eq.kisi))');
});

it('oturum veya büro yoksa veri okumaz', async () => {
  access.value = { ok: false, status: 403, message: 'Büro kapsamı doğrulanamadı.' };
  expect((await GET()).status).toBe(403);
  expect(calls).toHaveLength(0);
});
