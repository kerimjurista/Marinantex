import { describe, expect, it, vi } from 'vitest';
import { sessionOptions } from '@/lib/auth/remember';
import { POST } from '@/app/api/auth/forgot-password/route';

const state = vi.hoisted(() => ({ error: null as unknown, redirect: '' }));
vi.mock('@supabase/supabase-js', async (load) => ({
  ...(await load<typeof import('@supabase/supabase-js')>()),
  createClient: () => ({
    auth: {
      resetPasswordForEmail: async (_email: string, options: { redirectTo: string }) => {
        state.redirect = options.redirectTo;
        return { error: state.error };
      },
    },
  }),
}));
vi.mock('@/lib/config/env.server', () => ({ serverEnv: {} }));
vi.mock('@/lib/security/bot-check', () => ({ botCheck: async () => true }));

const ask = (email: string, nextPath?: string) =>
  POST(new Request('https://example.invalid/api', { method: 'POST', body: JSON.stringify({ email, nextPath }) }));

describe('Beni hatırla', () => {
  const kept = { path: '/', maxAge: 100, expires: new Date(1), sameSite: 'lax' as const };
  it('açıkken çerez süresini değiştirmez', () => expect(sessionOptions(false, 'sb-x-auth-token', kept)).toBe(kept));
  it('kapalıyken yalnız süreyi kaldırır', () =>
    expect(sessionOptions(true, 'sb-x-auth-token.0', kept)).toEqual({ path: '/', sameSite: 'lax' }));
  it('çıkışta silme isteğini bozmaz', () =>
    expect(sessionOptions(true, 'sb-x-auth-token', { maxAge: 0 })).toEqual({ maxAge: 0 }));
  it('e-posta bağlantısının doğrulama kaydını kısaltmaz', () =>
    expect(sessionOptions(true, 'sb-x-auth-token-code-verifier', kept)).toBe(kept));
});

describe('Şifre sıfırlama', () => {
  it('hizmet arızasında gönderildi demez', async () => {
    const { AuthRetryableFetchError } = await import('@supabase/supabase-js');
    state.error = new AuthRetryableFetchError('x', 503);
    expect((await ask('ariza@example.invalid')).status).toBe(503);
  });
  it('hesapla ilgili hatada aynı yanıtı verir', async () => {
    state.error = { code: 'user_not_found' };
    expect((await ask('yok@example.invalid')).status).toBe(200);
  });
  it('başka siteye götüren dönüş adresini taşımaz', async () => {
    state.error = null;
    await ask('bir@example.invalid', '/\t/saldiri.example');
    expect(new URL(state.redirect).searchParams.has('next')).toBe(false);
    await ask('iki@example.invalid', '/tools/udf');
    expect(new URL(state.redirect).searchParams.get('next')).toBe('/tools/udf');
  });
});
