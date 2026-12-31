import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({ user: vi.fn(), admin: vi.fn(), access: vi.fn(), audit: vi.fn() }));
vi.mock('@/lib/office/team-access', () => ({ requireInternalOfficeUser: mocked.user }));
vi.mock('@/utils/supabase/admin', () => ({ createAdminClient: mocked.admin }));
vi.mock('@/lib/dashboard/audit', () => ({ logDashboardAudit: mocked.audit }));
vi.mock('@/lib/dashboard/client-access', () => ({ canAccessClient: mocked.access, bureauCaseFilter: vi.fn(), resolveInternalUserBureauScope: vi.fn() }));
import { PATCH } from '@/app/api/dashboard/clients/[id]/route';

type Step = { data?: unknown; error?: { code?: string } | null };
/** Sorgular sırayla yanıtlanır; yazılanlar kaydedilir. */
function database(steps: Step[]) {
  const writes: { table: string; value: Record<string, unknown> }[] = [];
  mocked.admin.mockReturnValue({
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const name of ['select', 'eq', 'is', 'in']) chain[name] = () => chain;
      chain.update = (value: Record<string, unknown>) => (writes.push({ table, value }), chain);
      const next = () => Promise.resolve({ data: null, error: null, ...steps.shift() });
      chain.maybeSingle = next;
      chain.then = (done: (value: unknown) => unknown, fail: (error: unknown) => unknown) => next().then(done, fail);
      return chain;
    },
  });
  return writes;
}
const input = { fullName: 'Ayşe Örnek', email: 'yeni@example.com', phone: '', partyType: '', fileNo: '', updatedAt: '2026-12-31T10:00:00Z' };
const send = (body: unknown = input) =>
  PATCH(new Request('http://localhost/api', { method: 'PATCH', body: JSON.stringify(body) }), { params: Promise.resolve({ id: 'c1' }) });
const existing = (extra = {}) => ({ data: { id: 'c1', email: 'eski@example.com', profile_id: null, ...extra } });

describe('müvekkil bilgilerini düzenleme', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.user.mockResolvedValue({ ok: true, userId: 'u1' });
    mocked.access.mockResolvedValue(true);
  });
  it('erişimi olmayan kullanıcı değiştiremez', async () => {
    mocked.access.mockResolvedValue(false);
    const writes = database([]);
    expect((await send()).status).toBe(403);
    expect(writes).toEqual([]);
  });
  it('geçersiz bilgiyi kaydetmez', async () => {
    expect((await send({ ...input, email: 'adres-degil' })).status).toBe(400);
  });
  it('portal hesabı olan müvekkilin e-postasını değiştirmez', async () => {
    const writes = database([existing({ profile_id: 'p1' })]);
    expect((await send()).status).toBe(409);
    expect(writes).toEqual([]);
  });
  it('arada değişen kaydın üzerine yazmaz', async () => {
    database([existing(), { data: [] }, { data: null }]);
    expect((await send()).status).toBe(409);
    expect(mocked.audit).not.toHaveBeenCalled();
  });
  it('e-postayı ve bekleyen daveti birlikte günceller', async () => {
    const writes = database([existing(), { data: [{ id: 'i1' }] }, { data: { id: 'c1' } }, {}]);
    expect((await send()).status).toBe(200);
    expect(writes.map((write) => [write.table, write.value.email])).toEqual([['clients', 'yeni@example.com'], ['user_invites', 'yeni@example.com']]);
    expect(mocked.audit).toHaveBeenCalledOnce();
  });
  it('davet taşınamazsa müvekkil eski adresine döner', async () => {
    const writes = database([existing(), { data: [{ id: 'i1' }] }, { data: { id: 'c1' } }, { error: { code: '23505' } }, {}]);
    expect((await send()).status).toBe(409);
    expect(writes.at(-1)).toEqual({ table: 'clients', value: { email: 'eski@example.com' } });
  });
});
