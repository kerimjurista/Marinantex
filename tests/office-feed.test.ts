import { beforeEach, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ tables: {} as Record<string, Record<string, unknown>[]>, limit: 0, member: true }));
vi.mock('@/lib/office/team-access', () => ({ requireInternalOfficeUser: async () => ({ ok: true, userId: 'u', role: 'lawyer' }) }));
vi.mock('@/lib/dashboard/client-access', () => ({ resolveInternalUserBureauScope: async () => ({ bureauId: 'b', bureauProfileIds: ['u'] }) }));
vi.mock('@/lib/office/threads.server', () => ({ isThreadMember: async () => state.member }));
vi.mock('@/utils/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      let rows = [...(state.tables[table] ?? [])];
      const query: Record<string, unknown> = {
        in: (column: string, values: unknown[]) => ((rows = rows.filter((row) => values.includes(row[column]))), query),
        limit: (count: number) => ((state.limit = count), (rows = rows.slice(0, count)), query),
        range: (from: number, to: number) => ((rows = rows.slice(from, to + 1)), query),
        // Gerçek veritabanı gibi: tek istekte en çok 1000 satır.
        then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: rows.slice(0, 1000), error: null }).then(resolve),
      };
      for (const name of ['select', 'eq', 'is', 'order', 'update']) query[name] = () => query;
      return query;
    },
  }),
}));

import { GET as feed } from '@/app/api/office/feed/posts/route';
import { GET as messages } from '@/app/api/office/team/messages/route';

const thread = '11111111-1111-4111-8111-111111111111';
beforeEach(() => {
  state.member = true;
  state.tables = {
    feed_posts: [{ id: 'g', author_id: 'u', post_type: 'short_note', title: null, body: 'x', case_id: null, metadata: {} }],
    profiles: [{ id: 'u', full_name: 'Üye', role: 'lawyer' }],
    feed_comments: Array.from({ length: 1203 }, (_, index) => ({ id: 'y' + index, post_id: 'g', author_id: 'u', body: String(index) })),
    office_messages: Array.from({ length: 1500 }, (_, index) => ({ id: 'm' + index, thread_id: thread })),
  };
});

it('bin yorumdan sonrakiler de görünür', async () => {
  const body = await (await feed()).json();
  expect(body.items[0].comments).toHaveLength(1203);
  expect(body.items[0].comments.at(-1).body).toBe('1202');
});

it('eski mesajlar istendikçe açılır; üye olmayan hiçbirini okuyamaz', async () => {
  const read = (limit: string) => messages(new Request(`http://localhost/api/office/team/messages?threadId=${thread}${limit}`));
  for (const [asked, given] of [['', 100], ['&limit=400', 400], ['&limit=99999', 1000], ['&limit=abc', 100], ['&limit=-5', 100]] as const) {
    expect((await (await read(asked)).json()).messages).toHaveLength(given);
  }
  state.member = false;
  expect((await read('&limit=400')).status).toBe(403);
});
