import type { SupabaseClient, User } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { tokenUserId, verifyAndRead } from '@/lib/security/early-read';

const token = (sub: string) => `x.${btoa(JSON.stringify({ sub }))}.y`;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
function authOf(claimed: string | null, verified: string | null, delay = 0) {
  return {
    getSession: async () => ({ data: { session: claimed ? { access_token: token(claimed) } : null } }),
    getUser: async () => {
      await wait(delay);
      return { data: { user: verified ? ({ id: verified } as User) : null }, error: verified ? null : new Error('geçersiz') };
    },
  } as unknown as Pick<SupabaseClient['auth'], 'getSession' | 'getUser'>;
}
const profile = (id: string) => ({ data: { id }, error: null });

describe('oturum ve profil', () => {
  it('profili doğrulama bitmeden ister', async () => {
    const order: string[] = [];
    const auth = authOf('a', 'a', 20);
    const { user, read } = await verifyAndRead(auth, async (id) => {
      order.push('profil');
      return profile(id);
    });
    order.push('doğrulandı');
    expect((await read()).data.id).toBe(user!.id);
    expect(order).toEqual(['profil', 'doğrulandı']);
  });

  it('anahtardaki kimlik doğrulanandan farklıysa onun kaydını vermez', async () => {
    const { read } = await verifyAndRead(authOf('baskasi', 'gercek'), async (id) => profile(id));
    expect((await read()).data.id).toBe('gercek');
  });

  it('doğrulanmayan oturuma kayıt vermez', async () => {
    const { user, read } = await verifyAndRead(authOf('a', null), async (id) => profile(id));
    expect(user).toBeNull();
    await expect(read()).rejects.toThrow();
  });

  it('oturum yoksa veritabanına hiç gitmez', async () => {
    const query = vi.fn(async (id: string) => profile(id));
    await verifyAndRead(authOf(null, null), query);
    expect(query).not.toHaveBeenCalled();
  });

  it('erken okuma hata verirse yeniden okur', async () => {
    const query = vi.fn(async (id: string) => ({ data: { id }, error: query.mock.calls.length === 1 ? 'ağ' : null }));
    const { read } = await verifyAndRead(authOf('a', 'a'), query);
    expect((await read()).error).toBeNull();
    expect(query).toHaveBeenCalledTimes(2);
  });

  it('bozuk anahtarda çökmez', () => expect([tokenUserId(undefined), tokenUserId('bozuk')]).toEqual([null, null]));
});
