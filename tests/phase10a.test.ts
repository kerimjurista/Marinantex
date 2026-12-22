import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const access = vi.hoisted(() => ({ requireInternalOfficeUser: vi.fn() }));
vi.mock('@/lib/office/team-access', () => access);
vi.mock('@/utils/supabase/client', () => ({ createClient: vi.fn() }));
vi.mock('@/utils/supabase/admin', () => ({ createAdminClient: vi.fn() }));
vi.mock('@/lib/dashboard/client-access', () => ({ resolveInternalUserBureauScope: vi.fn() }));

import { GET } from '@/app/api/dashboard/cases/list/route';
import { guestSource, sample } from '@/components/guest/data';
import { fetchDashboardCases } from '@/lib/queries';
import { caseFile as file, casesDatabase as database } from './fixtures/cases-db';

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn((url: string) => GET(new Request('http://localhost' + url))));
});
afterEach(() => vi.unstubAllGlobals());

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
