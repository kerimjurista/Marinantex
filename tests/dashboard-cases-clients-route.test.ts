import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({
  requireInternalOfficeUser: vi.fn(),
  createAdminClient: vi.fn(),
  canAccessCase: vi.fn(),
  logDashboardAudit: vi.fn(),
  resolveScope: vi.fn(),
  resolveClients: vi.fn(),
}));

vi.mock('@/lib/dashboard/client-access', () => ({
  resolveInternalUserBureauScope: mocked.resolveScope,
  resolveAccessibleClientIds: mocked.resolveClients,
}));

vi.mock('@/lib/office/team-access', () => ({
  requireInternalOfficeUser: mocked.requireInternalOfficeUser,
}));

vi.mock('@/utils/supabase/admin', () => ({
  createAdminClient: mocked.createAdminClient,
}));

vi.mock('@/lib/dashboard/access', () => ({
  canAccessCase: mocked.canAccessCase,
}));

vi.mock('@/lib/dashboard/audit', () => ({
  logDashboardAudit: mocked.logDashboardAudit,
}));

import { DELETE, POST } from '@/app/api/dashboard/cases/clients/route';

function buildCaseClientsUpsertChain(result: unknown) {
  return {
    upsert: vi.fn().mockResolvedValue(result),
  };
}

function buildCaseClientsDeleteChain(result: unknown) {
  const chain = {
    update: vi.fn(),
    eq: vi.fn(),
    is: vi.fn(),
  };
  chain.update.mockReturnValue(chain);
  chain.eq.mockReturnValue(chain);
  chain.is.mockResolvedValue(result);
  return chain;
}

describe('/api/dashboard/cases/clients authorization', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('POST returns 403 when case access is denied', async () => {
    mocked.requireInternalOfficeUser.mockResolvedValue({
      ok: true,
      userId: 'assistant-user',
      role: 'assistant',
    });
    mocked.canAccessCase.mockResolvedValue(false);
    const admin = { from: vi.fn() };
    mocked.createAdminClient.mockReturnValue(admin);

    const response = await POST(
      new Request('http://localhost/api/dashboard/cases/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caseId: '11111111-1111-4111-8111-111111111111',
          clientIds: ['22222222-2222-4222-8222-222222222222'],
        }),
      }),
    );
    const payload = (await response.json()) as { error?: string };

    expect(response.status).toBe(403);
    expect(payload.error).toBe('Bu dosyada müvekkil eşleme yetkiniz yok.');
    expect(admin.from).not.toHaveBeenCalled();
  });

  it('POST refuses a client of another office', async () => {
    mocked.requireInternalOfficeUser.mockResolvedValue({ ok: true, userId: 'lawyer-user', role: 'lawyer' });
    mocked.canAccessCase.mockResolvedValue(true);
    mocked.resolveScope.mockResolvedValue({ bureauId: 'bureau', bureauProfileIds: ['lawyer-user'] });
    mocked.resolveClients.mockResolvedValue(new Set());
    const admin = { from: vi.fn() };
    mocked.createAdminClient.mockReturnValue(admin);
    const response = await POST(
      new Request('http://localhost/api/dashboard/cases/clients', {
        method: 'POST',
        body: JSON.stringify({
          caseId: '11111111-1111-4111-8111-111111111111',
          clientIds: ['22222222-2222-4222-8222-222222222222'],
        }),
      }),
    );
    expect(response.status).toBe(400);
    expect(admin.from).not.toHaveBeenCalled();
  });

  it('POST links clients for authorized lawyer', async () => {
    mocked.requireInternalOfficeUser.mockResolvedValue({
      ok: true,
      userId: 'lawyer-user',
      role: 'lawyer',
    });
    mocked.canAccessCase.mockResolvedValue(true);

    mocked.resolveScope.mockResolvedValue({ bureauId: 'bureau', bureauProfileIds: ['lawyer-user'] });
    mocked.resolveClients.mockResolvedValue(new Set(['22222222-2222-4222-8222-222222222222']));
    const upsertChain = buildCaseClientsUpsertChain({ error: null });
    const timelineInsert = { insert: vi.fn().mockResolvedValue({ error: null }) };
    const admin = {
      from: vi
        .fn()
        .mockReturnValueOnce(upsertChain)
        .mockReturnValueOnce(timelineInsert),
    };
    mocked.createAdminClient.mockReturnValue(admin);

    const response = await POST(
      new Request('http://localhost/api/dashboard/cases/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caseId: '11111111-1111-4111-8111-111111111111',
          clientIds: ['22222222-2222-4222-8222-222222222222'],
          relationNote: 'Asil',
        }),
      }),
    );
    const payload = (await response.json()) as { linkedCount?: number };

    expect(response.status).toBe(200);
    expect(payload.linkedCount).toBe(1);
    expect(mocked.logDashboardAudit).toHaveBeenCalled();
  });

  it('DELETE returns 403 when case access is denied', async () => {
    mocked.requireInternalOfficeUser.mockResolvedValue({
      ok: true,
      userId: 'assistant-user',
      role: 'assistant',
    });
    mocked.canAccessCase.mockResolvedValue(false);
    const admin = { from: vi.fn() };
    mocked.createAdminClient.mockReturnValue(admin);

    const response = await DELETE(
      new Request('http://localhost/api/dashboard/cases/clients', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caseId: '11111111-1111-4111-8111-111111111111',
          clientId: '22222222-2222-4222-8222-222222222222',
        }),
      }),
    );
    const payload = (await response.json()) as { error?: string };

    expect(response.status).toBe(403);
    expect(payload.error).toBe('Bu dosyada müvekkil eşleme yetkiniz yok.');
    expect(admin.from).not.toHaveBeenCalled();
  });

  it('DELETE unlinks client for authorized lawyer', async () => {
    mocked.requireInternalOfficeUser.mockResolvedValue({
      ok: true,
      userId: 'lawyer-user',
      role: 'lawyer',
    });
    mocked.canAccessCase.mockResolvedValue(true);

    const deleteChain = buildCaseClientsDeleteChain({ error: null });
    const timelineInsert = { insert: vi.fn().mockResolvedValue({ error: null }) };
    const profile = { select: () => profile, eq: () => profile, maybeSingle: async () => ({ data: { profile_id: 'client-user' }, error: null }) };
    const detach = vi.fn();
    const caseRow = { update: (row: object) => (detach(row), caseRow), eq: vi.fn(() => caseRow), error: null };
    const admin = {
      from: vi.fn((table: string) => ({ case_clients: deleteChain, clients: profile, cases: caseRow, case_timeline_events: timelineInsert })[table]),
    };
    mocked.createAdminClient.mockReturnValue(admin);

    const response = await DELETE(
      new Request('http://localhost/api/dashboard/cases/clients', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caseId: '11111111-1111-4111-8111-111111111111',
          clientId: '22222222-2222-4222-8222-222222222222',
        }),
      }),
    );
    const payload = (await response.json()) as { success?: boolean };

    expect(response.status).toBe(200);
    expect(payload.success).toBe(true);
    expect(detach).toHaveBeenCalledWith({ client_id: null });
    expect(caseRow.eq).toHaveBeenCalledWith('client_id', 'client-user');
    expect(mocked.logDashboardAudit).toHaveBeenCalled();
  });
});
