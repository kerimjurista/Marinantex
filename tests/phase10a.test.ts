import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const access = vi.hoisted(() => ({ requireInternalOfficeUser: vi.fn() }));
vi.mock('@/lib/office/team-access', () => access);
vi.mock('@/utils/supabase/client', () => ({ createClient: vi.fn() }));
vi.mock('@/utils/supabase/admin', () => ({ createAdminClient: vi.fn() }));
vi.mock('@/lib/dashboard/client-access', () => ({ resolveInternalUserBureauScope: vi.fn() }));

import { GET } from '@/app/api/dashboard/cases/list/route';
import { guestSource, sample } from '@/components/guest/data';
import { fetchDashboardCases } from '@/lib/queries';

type Row = { id: string; lawyer_id: string; status: string; updated_at: string; tags: string[] | null; title: string };
const daysAgo = (days: number) => new Date(Date.now() - days * 86400000).toISOString();

// Zincirdeki süzgeçleri gerçekten uygulayan küçük bir Supabase karşılığı.
function database(rows: Row[]) {
  return {
    from: (table: string) => {
      let found = table === 'cases' ? [...rows] : [];
      let range: [number, number] | null = null;
      const keep = (test: (row: Record<string, unknown>) => boolean) => { found = found.filter((r) => test(r)); return query; };
      const query = {
        select: () => query, order: () => query, limit: () => query, is: () => query,
        or: () => keep((r) => !(r.tags as string[] | null)?.includes('__lex_trash__')),
        eq: (key: string, value: unknown) => keep((r) => r[key] === value),
        in: (key: string, values: unknown[]) => keep((r) => values.includes(r[key])),
        lt: (key: string, value: string) => keep((r) => String(r[key]) < value),
        gte: (key: string, value: string) => keep((r) => String(r[key]) >= value),
        range: (from: number, to: number) => { range = [from, to]; return query; },
        then: (done: (result: unknown) => unknown) => Promise.resolve({
          data: (range ? found.slice(range[0], range[1] + 1) : found).map((r) => ({ ...r, case_updates: [], office_tasks: [], case_clients: [] })),
          count: found.length, error: null,
        }).then(done),
      };
      return query;
    },
  };
}

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn((url: string) => GET(new Request('http://localhost' + url))));
});
afterEach(() => vi.unstubAllGlobals());

const file = (id: string, status: string, days: number, extra: Partial<Row> = {}): Row =>
  ({ id, lawyer_id: 'u1', status, updated_at: daysAgo(days), tags: null, title: id, ...extra });

it('altıdan fazla dosyası olan üyede güncellenmeyen bütün açık dosyaları sayar', async () => {
  const stale = Array.from({ length: 9 }, (_, i) => file('eski' + i, i % 2 ? 'open' : 'in_progress', 11 + i));
  const rows = [
    ...Array.from({ length: 7 }, (_, i) => file('yeni' + i, 'open', i)),
    ...stale,
    file('kapalı', 'closed', 40), file('arşiv', 'archived', 90),
    file('çöp', 'open', 30, { tags: ['__lex_trash__'] }), file('başkasının', 'open', 30, { lawyer_id: 'u2' }),
  ];
  access.requireInternalOfficeUser.mockResolvedValue({ ok: true, userId: 'u1', role: 'lawyer', supabase: database(rows) });

  const counter = await fetchDashboardCases({ quickView: 'high_risk', page: 1, pageSize: 1 });
  const list = await fetchDashboardCases({ quickView: 'high_risk', page: 1, pageSize: 20 });
  expect(counter.pagination.total).toBe(9);
  expect(list.pagination.total).toBe(9);
  expect(list.items.map((i) => i.id).sort()).toEqual(stale.map((r) => r.id).sort());
});

it('misafirde de kapalı ve arşivlenmiş dosyayı saymaz', async () => {
  const data = sample();
  data.cases[3].status = 'closed';
  const result = await guestSource(data, () => {}).list({ quickView: 'high_risk' });
  expect(result.pagination.total).toBe(1);
});
