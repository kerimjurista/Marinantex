import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({ requireInternalOfficeUser: vi.fn() }));
vi.mock('@/lib/office/team-access', () => ({ requireInternalOfficeUser: mocked.requireInternalOfficeUser }));
vi.mock('@/utils/supabase/admin', () => ({ createAdminClient: vi.fn() }));
vi.mock('@/lib/dashboard/client-access', () => ({ resolveInternalUserBureauScope: vi.fn() }));

import { GET } from '@/app/api/dashboard/cases/list/route';
import { touchCases } from '@/lib/dashboard/touch-case';

const row = (index: number) => ({
  id: 'c' + index, case_code: null, tags: null, title: 'Dosya ' + index, status: 'open', updated_at: '2026-12-01T00:00:00Z',
  file_no: '2026/' + index, client_display_name: null, case_updates: [], office_tasks: [],
  case_clients: [{ public_ref_code: 'b', clients: { id: 'm', full_name: index === 700 ? 'İpek Şahin' : 'Başka Kişi', public_ref_code: 'm', file_no: null } }],
});

/** Veritabanı servisi gibi: istenen aralık listenin sonundaysa PGRST103 döner. */
function database(total: number) {
  const reads: string[] = [];
  const from = (table: string) => {
    reads.push(table);
    let head = false;
    let range = [0, 999];
    const query: Record<string, unknown> = {};
    for (const name of ['or', 'is', 'not', 'order', 'limit', 'eq', 'in', 'contains', 'gte', 'lt']) query[name] = () => query;
    query.select = (_: string, options?: { head?: boolean }) => ((head = !!options?.head), query);
    query.range = (start: number, end: number) => ((range = [start, end]), query);
    query.then = (done: (value: unknown) => void) => {
      if (head) return done({ count: total, error: null });
      if (range[0] > 0 && range[0] >= total) return done({ data: null, count: null, error: { code: 'PGRST103' } });
      const data = Array.from({ length: total }, (_, index) => row(index)).slice(range[0], range[1] + 1);
      return done({ data, count: total, error: null });
    };
    return query;
  };
  mocked.requireInternalOfficeUser.mockResolvedValue({ ok: true, userId: 'u', role: 'lawyer', supabase: { from } });
  return reads;
}
const list = async (search: string) => {
  const response = await GET(new Request('http://localhost/api/dashboard/cases/list?' + search));
  return { status: response.status, body: await response.json() };
};

describe('dosya listesi', () => {
  beforeEach(() => vi.clearAllMocks());

  it('uzun listede müvekkil adıyla arar, kimlikleri ayrı isteklere dizmez', async () => {
    const reads = database(800);
    const { status, body } = await list('q=ipek+sahin&page=1&pageSize=20');
    expect(status).toBe(200);
    expect(body.items.map((item: { id: string }) => item.id)).toEqual(['c700']);
    expect(body.pagination.total).toBe(1);
    expect(new Set(reads)).toEqual(new Set(['cases']));
  });

  it('dosya numarasıyla arar', async () => {
    database(30);
    expect((await list('q=2026/29')).body.items).toHaveLength(1);
  });

  it('boşta kalan sayfa istenince hata vermez, kaç sayfa olduğunu bildirir', async () => {
    database(20);
    const { status, body } = await list('page=2&pageSize=20');
    expect(status).toBe(200);
    expect(body).toMatchObject({ items: [], pagination: { total: 20, totalPages: 1 } });
  });
});

describe('dosyanın son güncelleme tarihi', () => {
  it('yalnız verilen dosyalarda ilerler', async () => {
    const within = vi.fn().mockResolvedValue({ error: null });
    const update = vi.fn(() => ({ in: within }));
    await touchCases({ from: () => ({ update }) } as never, ['a', 'b']);
    expect(update).toHaveBeenCalledWith({ updated_at: expect.any(String) });
    expect(within).toHaveBeenCalledWith('id', ['a', 'b']);
  });

  it('yazılamazsa asıl kaydı bozmaz', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(touchCases({ from: () => { throw new Error(); } } as never, ['a'])).resolves.toBeUndefined();
    quiet.mockRestore();
  });
});
