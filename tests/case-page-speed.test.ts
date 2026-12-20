import { it, expect, vi } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import { GET } from '@/app/api/dashboard/cases/list/route';
const access = vi.hoisted(() => vi.fn());
vi.mock('@/lib/office/team-access', () => ({ requireInternalOfficeUser: access }));
vi.mock('@/utils/supabase/admin', () => ({ createAdminClient: vi.fn() }));
vi.mock('@/lib/dashboard/client-access', () => ({ resolveInternalUserBureauScope: vi.fn() }));
it('rejects requests before reading case records', async () => {
  access.mockResolvedValue({ ok: false, status: 401, message: 'no' });
  expect((await GET(new Request('https://example.org/?itemsOnly=1'))).status).toBe(401);
});
it('uses one scoped request for home and keeps counts for the full list', async () => {
  const urls: URL[] = [];
  const supabase = createClient('https://example.org', 'fixture', {
    global: {
      fetch: async (input, init) => {
        urls.push(new URL(String(input)));
        return new Response(
          init?.method === 'HEAD'
            ? null
            : JSON.stringify([
                {
                  id: 'c',
                  case_updates: [{ created_at: '2026-01-01' }],
                  office_tasks: [],
                  case_clients: [{ clients: null }, { clients: { id: 'a', full_name: 'Fixture' } }],
                },
              ]),
          { headers: { 'content-range': '0-0/1', 'content-type': 'application/json' } },
        );
      },
    },
  });
  access.mockResolvedValue({ ok: true, userId: 'lawyer1', role: 'lawyer', supabase });
  const home = await (await GET(new Request('https://example.org/?itemsOnly=1&quickView=active'))).json();
  expect(urls).toHaveLength(1);
  expect(urls[0].searchParams.get('case_updates.limit')).toBe('1');
  expect(urls[0].searchParams.get('office_tasks.limit')).toBe('1');
  expect(urls[0].searchParams.get('case_clients.clients.deleted_at')).toBe('is.null');
  expect(home.items[0]).toMatchObject({ clientName: 'Fixture', lastNoteAt: '2026-01-01', lastTaskAt: null });
  const full = await (await GET(new Request('https://example.org/'))).json();
  expect(urls).toHaveLength(6);
  expect(full.stats.total).toBe(4);
  expect(full.items).toEqual(home.items);
  expect(urls.every((u) => u.searchParams.get('lawyer_id') === 'eq.lawyer1')).toBe(true);
});
