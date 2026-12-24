import { describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { acceptInvite } from '@/lib/auth/invites.server';
import { loginErrorMessage, passwordErrorMessage, recoverySession } from '@/lib/auth/messages';

type Write = { table: string; values: Record<string, unknown>; filters: unknown[][] };
function fakeAdmin(rows: { invite: object | null; inviter: object | null; fail?: string }) {
  const writes: Write[] = [];
  const admin = {
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          single: async () => ({ data: rows.invite, error: rows.invite ? null : {} }),
          maybeSingle: async () => ({ data: rows.inviter, error: null }),
        }),
      }),
      update: (values: Record<string, unknown>) => {
        const write: Write = { table, values, filters: [] };
        writes.push(write);
        const query = {
          eq: (...args: unknown[]) => (write.filters.push(args), query),
          is: (...args: unknown[]) => (write.filters.push(args), query),
          then: (done: (value: unknown) => void) => done({ error: rows.fail === table ? {} : null }),
        };
        return query;
      },
    }),
  };
  return { admin: admin as unknown as SupabaseClient, writes };
}
const input = { inviteId: 'i', userId: 'u', role: 'assistant' as const, email: 'a@example.invalid' };

describe('davetin tamamlanması', () => {
  it('kişiyi davet edenin bürosuna bağlar', async () => {
    const { admin, writes } = fakeAdmin({ invite: { invited_by: 'l', invited_client_id: null }, inviter: { role: 'lawyer', bureau_id: 'b' } });
    expect(await acceptInvite(admin, input)).toBe(true);
    expect(writes.map((w) => w.table)).toEqual(['profiles', 'user_invites']);
    expect(writes[0]).toMatchObject({ values: { bureau_id: 'b' }, filters: [['id', 'u'], ['bureau_id', null]] });
  });
  it('müvekkil kaydını eşler', async () => {
    const { admin, writes } = fakeAdmin({ invite: { invited_by: 'l', invited_client_id: 'c' }, inviter: { role: 'lawyer', bureau_id: 'b' } });
    await acceptInvite(admin, { ...input, role: 'client' });
    expect(writes[1]).toMatchObject({ table: 'clients', values: { profile_id: 'u', status: 'active' }, filters: [['deleted_at', null], ['id', 'c']] });
  });
  it('müvekkilin daveti büro üyeliği vermez', async () => {
    const { admin, writes } = fakeAdmin({ invite: { invited_by: 'x', invited_client_id: null }, inviter: { role: 'client', bureau_id: 'b' } });
    await acceptInvite(admin, input);
    expect(writes.map((w) => w.table)).toEqual(['user_invites']);
  });
  it('büro bağlanamazsa davet kullanılmış sayılmaz', async () => {
    const { admin, writes } = fakeAdmin({ invite: { invited_by: 'l', invited_client_id: null }, inviter: { role: 'lawyer', bureau_id: 'b' }, fail: 'profiles' });
    expect(await acceptInvite(admin, input)).toBe(false);
    expect(writes.map((w) => w.table)).toEqual(['profiles']);
  });
});

describe('giriş iletileri', () => {
  it('yalnız bilinen kodları gösterir', () => {
    expect(loginErrorMessage()).toBeNull();
    expect(loginErrorMessage('access_denied', 'otp_expired')).toContain('süresi dolmuş');
    expect(loginErrorMessage('constructor')).toBe('Giriş doğrulaması başarısız oldu. Lütfen tekrar deneyin.');
    expect(passwordErrorMessage('same_password')).toContain('eskisiyle aynı');
  });
  it('şifre bağlantısındaki oturumu okur', () => {
    expect(recoverySession('#access_token=a&refresh_token=r&type=recovery')).toEqual({ access_token: 'a', refresh_token: 'r' });
    expect(recoverySession('#access_token=a&refresh_token=r&type=signup')).toBeNull();
    expect(recoverySession('')).toBeNull();
  });
});
