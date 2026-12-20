import { describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/auth/callback/route';

const state = vi.hoisted(() => ({
  profile: null as { role: string } | null,
  invite: false,
  provider: 'google',
  error: false,
}));
vi.mock('@/utils/supabase/server', () => ({
  createClient: async () => ({
    auth: {
      exchangeCodeForSession: async () => ({}),
      signOut: async () => ({}),
      getUser: async () => ({ data: { user: {
        id: 'fixture', email: 'fixture@example.invalid', email_confirmed_at: '2026-01-01',
        identities: [{provider: state.provider}],
      } } }),
    },
    from: () => ({ select: () => ({ eq: () => ({
      maybeSingle: async () => ({ data: state.profile, error: state.error }),
    }) }) }),
  }),
}));
vi.mock('@/utils/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({ select: () => ({ eq: () => ({ order: () => ({
      limit: async () => ({ data: state.invite ? [{target_role: 'assistant', expires_at:'2099-01-01', accepted_at:null}] : [] }),
    }) }) }) }),
  }),
}));

describe('Launch login destinations', () => {
  it.each([
    ['lawyer', false, 'google', false, '/dashboard'],
    ['client', false, 'google', false, '/portal'],
    [null, false, 'google', false, '/dashboard'],
    [null, true, 'google', false, '/onboarding'],
    [null, false, 'email', false, '/dashboard'],
    [null, true, 'email', false, '/onboarding'],
    [null, false, 'google', true, '/login'],
  ] as const)('role %s invite %s provider %s error %s -> %s', async (role, invite, provider, error, path) => {
    Object.assign(state, { profile: role ? { role } : null, invite, provider, error });
    const result = await GET(new Request('https://example.invalid/auth/callback?code=fixture'));
    expect(new URL(result.headers.get('location')!).pathname).toBe(path);
  });
});
