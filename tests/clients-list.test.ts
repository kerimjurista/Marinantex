import { beforeEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]> }));
vi.mock('@/lib/office/team-access', () => ({
  requireInternalOfficeUser: async () => ({ ok: true, userId: 'avukat', role: 'lawyer', bureauId: 'buro' }),
}));
vi.mock('@/utils/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      let rows = [...(state.tables[table] ?? [])];
      // Gerçek veritabanı gibi: tek istekte en çok 1000 satır.
      const done = () => ({ data: rows.slice(0, 1000), error: null });
      const query: Record<string, unknown> = {
        select: () => query,
        order: () => query,
        eq: (column: string, value: unknown) => ((rows = rows.filter((row) => row[column] === value)), query),
        in: (column: string, values: unknown[]) => ((rows = rows.filter((row) => values.includes(row[column]))), query),
        is: (column: string) => ((rows = rows.filter((row) => (row[column] ?? null) === null)), query),
        not: (column: string) => ((rows = rows.filter((row) => (row[column] ?? null) !== null)), query),
        or: () => ((rows = rows.filter((row) => row.bureau_id === 'buro')), query),
        limit: (count: number) => ((rows = rows.slice(0, count)), query),
        range: (from: number, to: number) => ((rows = rows.slice(from, to + 1)), query),
        maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve(done()).then(resolve),
      };
      return query;
    },
  }),
}));

import { GET } from '@/app/api/dashboard/clients/route';
import { GET as getCases } from '@/app/api/dashboard/clients/[id]/cases/route';

const client = (id: string, createdBy: string, updatedAt: string, profileId: string | null = null) => ({
  id, full_name: 'Müvekkil ' + id, created_by: createdBy, updated_at: updatedAt, status: 'active', profile_id: profileId,
});
const list = async () => (await GET(new Request('http://localhost/api/dashboard/clients'))).json();

beforeEach(() => {
  state.tables = {
    profiles: [{ id: 'avukat', bureau_id: 'buro' }, { id: 'yabanci', bureau_id: 'diger' }],
    clients: [client('a', 'avukat', '2026-01-01', 'hesap'), client('b', 'yabanci', '2026-01-02'), client('c', 'yabanci', '2026-01-03')],
    cases: [
      { id: 'd1', status: 'open', bureau_id: 'buro', tags: [] },
      { id: 'd2', status: 'open', bureau_id: 'buro', tags: ['__lex_trash__'] },
      { id: 'd3', status: 'open', bureau_id: 'diger', tags: null },
    ],
    case_clients: [
      { id: 1, case_id: 'd1', client_id: 'a' }, { id: 2, case_id: 'd1', client_id: 'b' },
      { id: 3, case_id: 'd2', client_id: 'a' }, { id: 4, case_id: 'd3', client_id: 'c' },
    ],
    user_invites: [],
  };
});

it('yalnız büronun müvekkillerini verir; ortak dosya bir kez, çöpteki dosya hiç sayılmaz', async () => {
  const body = await list();
  expect(body.clients.map((item: { id: string }) => item.id)).toEqual(['b', 'a']);
  expect(body.clients[1]).toMatchObject({ caseCount: 1, openCaseCount: 1, hasPortalAccount: true });
  expect(body.clients[0].hasPortalAccount).toBe(false);
  expect(body.activeCaseCount).toBe(1);
});

it('başka büroların çok sayıda yeni kaydı büronun müvekkilini ve davetini listeden düşürmez', async () => {
  for (let n = 0; n < 1500; n++) {
    state.tables.clients.unshift(client('y' + n, 'yabanci', '2027-01-01'));
    state.tables.user_invites.push({ id: 'y' + n, target_role: 'client', invited_by: 'yabanci', email: 'x', created_at: '2027-01-01', expires_at: '2027-01-02' });
  }
  for (let n = 0; n < 1100; n++) state.tables.clients.push(client('k' + n, 'avukat', '2025-01-01'));
  state.tables.user_invites.push({ id: 'bizim', target_role: 'client', invited_by: 'avukat', email: 'a', created_at: '2026-01-01', expires_at: '2026-01-02' });
  const body = await list();
  expect(body.clients).toHaveLength(1102);
  expect(body.invites.map((item: { id: string }) => item.id)).toEqual(['bizim']);
});

it('müvekkilin dosya penceresinde çöpteki dosya yoktur', async () => {
  const body = await (await getCases(new Request('http://localhost'), { params: Promise.resolve({ id: 'a' }) })).json();
  expect(body.items.map((item: { id: string }) => item.id)).toEqual(['d1']);
});
