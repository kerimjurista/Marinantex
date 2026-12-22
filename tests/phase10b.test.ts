import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const access = vi.hoisted(() => ({ requireInternalOfficeUser: vi.fn() }));
vi.mock('@/lib/office/team-access', () => access);
vi.mock('@/utils/supabase/client', () => ({ createClient: vi.fn() }));
vi.mock('@/utils/supabase/admin', () => ({ createAdminClient: vi.fn() }));
vi.mock('@/lib/dashboard/client-access', () => ({ resolveInternalUserBureauScope: vi.fn() }));

import { GET } from '@/app/api/dashboard/cases/list/route';
import { fetchDashboardCases } from '@/lib/queries';
import { THEME_OPTIONS } from '@/lib/theme/theme-presets';
import { caseFile, casesDatabase } from './fixtures/cases-db';

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn((url: string) => GET(new Request('http://localhost' + url))));
});
afterEach(() => vi.unstubAllGlobals());

it('üst sayaçlar çöp kutusunu saymaz ve her biri kendi listesiyle aynıdır', async () => {
  const trash = { tags: ['__lex_trash__'] };
  access.requireInternalOfficeUser.mockResolvedValue({
    ok: true, userId: 'u1', role: 'lawyer',
    supabase: casesDatabase([
      ...Array.from({ length: 8 }, (_, i) => caseFile('açık' + i, 'open', i)),
      caseFile('süren', 'in_progress', 1, { tags: ['kira'] }), caseFile('kapalı', 'closed', 2),
      caseFile('arşiv', 'archived', 3), caseFile('çöp1', 'archived', 4, trash), caseFile('çöp2', 'archived', 5, trash),
      caseFile('başkasının', 'open', 1, { lawyer_id: 'u2' }),
    ]),
  });
  const total = async (query: Parameters<typeof fetchDashboardCases>[0]) => (await fetchDashboardCases(query)).pagination.total;
  const { stats } = await fetchDashboardCases({});
  expect(stats).toEqual({ total: 11, open: 8, inProgress: 1, closed: 1, archived: 1, trashed: 2 });
  expect(stats.total).toBe(await total({}));
  expect(stats.open).toBe(await total({ statusFilter: 'open' }));
  expect(stats.inProgress).toBe(await total({ statusFilter: 'in_progress' }));
  expect(stats.closed).toBe(await total({ statusFilter: 'closed' }));
  // Çöp kutusu yalnız "Arşiv" listesinde, etiketiyle görünür; kartta ayrıca yazılır.
  expect(stats.archived + (stats.trashed ?? 0)).toBe(await total({ statusFilter: 'archived' }));
  // Genel bakış rozeti: altıdan fazla açık dosyanın tamamı.
  expect(await total({ quickView: 'active', pageSize: 100 })).toBe(9);
});

it('mavi temanın adı değişir, kayıtlı değeri aynı kalır', () => {
  expect(THEME_OPTIONS.find((option) => option.value === 'young-mode')?.label).toBe('Mavi tema');
});
