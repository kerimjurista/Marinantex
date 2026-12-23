import { beforeEach, describe, expect, it, vi } from 'vitest';
const { user, auth, office } = vi.hoisted(() => {
  const user = {
    id: 'demo',
    email_confirmed_at: '2026-01-01',
    identities: [{ provider: 'google' }],
    user_metadata: {} as Record<string, unknown>,
  };
  const auth = {
    getUser: vi.fn(async () => ({ data: { user } })),
    updateUser: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
      Object.assign(user.user_metadata, data);
      return { data: { user }, error: null };
    }),
  };
  return { user, auth, office: vi.fn() };
});
vi.mock('@/lib/config/env.server', () => ({ serverEnv: {} }));
vi.mock('@/utils/supabase/server', () => ({ createClient: async () => ({ auth }) }));
vi.mock('@/lib/office/team-access', () => ({ requireInternalOfficeUser: office }));
vi.mock('@/lib/hukuk-ai/sources', () => ({ lookup: vi.fn() }));
vi.mock('@/lib/hukuk-ai/quota.server', () => ({ dailyQuota: () => 10, usedToday: async () => ({ questions: 0, edits: 0 }) }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: () => {
      const q = {
        select: () => q,
        match: () => q,
        order: () => q,
        throwOnError: () => ({ data: [], count: 0 }),
        eq: () => q,
        single: () => ({ data: { daily: 10, rpm: 5 } }),
      };
      return q;
    },
  }),
}));
import { POST } from '@/app/api/hukuk-ai/workspace/route';
function post(body: object, google = false) {
  return POST(
    new Request('https://example.org/api/hukuk-ai/workspace', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(google ? { 'x-lexlieu-local': 'member' } : {}) },
      body: JSON.stringify(body),
    }),
  );
}
beforeEach(() => {
  vi.clearAllMocks();
  user.user_metadata = {};
  office.mockImplementation(async () => ({
    ok: true,
    userId: user.id,
    bureauId: 'office',
    supabase: { auth },
    nobleraiChoice: user.user_metadata.noblerai_v1,
  }));
});
describe('Noblerai preference', () => {
  it.each([true, false])('remembers consent separately from optional backup, google=%s', async (google) => {
    const read = async () => (await (await post({ action: 'list' }, google)).json()).consent;
    expect(await read()).toBeNull();
    for (const backup of [false, true, false]) {
      expect((await post({ action: 'consent', backup }, google)).status).toBe(200);
      expect(await read()).toBe(backup);
      expect(auth.updateUser).toHaveBeenLastCalledWith({ data: { noblerai_v1: backup } });
    }
  });
  it('does not accept another user or arbitrary metadata', async () => {
    expect((await post({ action: 'consent', backup: true, userId: 'other' })).status).toBe(400);
    expect(auth.updateUser).not.toHaveBeenCalled();
  });
  it('does not report a failed preference update as accepted', async () => {
    auth.updateUser.mockRejectedValueOnce(new Error('offline'));
    expect((await post({ action: 'consent', backup: true })).status).toBe(503);
  });
});
