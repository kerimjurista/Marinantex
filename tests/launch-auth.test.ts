import { describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/auth/callback/route';
import { safeNext } from '@/lib/auth/next-path';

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
    from: () => ({ select: () => ({ eq: () => ({ is: () => ({ gt: () => ({ order: () => ({
      limit: async () => ({ data: state.invite ? [{target_role: 'assistant'}] : [] }),
    }) }) }) }) }) }),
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
  // Tarayıcı sekme ve satır sonunu yok saydığı için bu adresler başka siteye gider.
  it.each(['/\t/saldiri.example', '/\n/saldiri.example', '//saldiri.example', '/\\saldiri.example', 'https://saldiri.example'])(
    'başka siteye götüren dönüş adresini kabul etmez: %j', async (next) => {
      expect(safeNext(next)).toBeNull();
      Object.assign(state, { profile: { role: 'lawyer' }, invite: false, provider: 'google', error: false });
      const result = await GET(new Request('https://example.invalid/auth/callback?code=fixture&next=' + encodeURIComponent(next)));
      expect(result.headers.get('location')).toBe('https://example.invalid/dashboard');
    });
  it('site içi dönüş adresini sorgusuyla korur', async () => {
    expect(safeNext('/dashboard/cases?q=Ağaç 1')).toBe('/dashboard/cases?q=Ağaç 1');
    expect(safeNext(['/a', '/b'])).toBeNull();
    const result = await GET(new Request('https://example.invalid/auth/callback?code=fixture&next=%2Fdashboard%2Fcases%3Fq%3D1'));
    expect(result.headers.get('location')).toBe('https://example.invalid/dashboard/cases?q=1');
  });
});
