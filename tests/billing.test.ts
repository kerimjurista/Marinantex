import { beforeEach, describe, expect, it, vi } from 'vitest';
import { personalNav } from '@/components/layout/workspace-nav';
import { billingTotals, formatMinutes, parseAmount } from '@/lib/billing/entries';

const mocked = vi.hoisted(() => ({ user: vi.fn(), access: vi.fn(), admin: vi.fn() }));
vi.mock('@/lib/office/team-access', () => ({ requireInternalOfficeUser: mocked.user }));
vi.mock('@/lib/dashboard/access', () => ({ canAccessCase: mocked.access }));
vi.mock('@/utils/supabase/admin', () => ({ createAdminClient: mocked.admin }));
import { DELETE, PATCH, POST } from '@/app/api/dashboard/billing/route';

it('reads amounts the way they are written in Turkey', () => {
  expect(['1.500,50', '1500,5', '1500.50', '1.500', '₺ 12.000', '0'].map(parseAmount)).toEqual([1500.5, 1500.5, 1500.5, 1500, 12000, 0]);
  expect(['', '-5', '1,234', '1.50.0', 'on', '9999999999'].map(parseAmount)).toEqual([null, null, null, null, null, null]);
});

it('totals without rounding drift', () => {
  const fees = Array.from({ length: 3 }, () => ({ kind: 'ucret' as const, minutes: 25, amount: 0.1 }));
  expect(billingTotals([...fees, { kind: 'masraf', minutes: null, amount: 100 }, { kind: 'tahsilat', minutes: null, amount: 150.3 }])).toEqual({
    charged: 100.3,
    collected: 150.3,
    balance: -50,
    minutes: 75,
  });
  expect([0, 45, 60, 135].map(formatMinutes)).toEqual(['0 dk', '45 dk', '1 sa', '2 sa 15 dk']);
});

it('moves a page pinned under its old menu entry to the merged one', () => {
  const [first] = personalNav({ pinned: ['/dashboard/time-billing', '/tools/sure-hesaplayici'], hidden: [] });
  expect(first.items.map((item) => item.href)).toEqual(['/tools/sure-hesaplayici']);
});

describe('billing entries stay inside the cases a member may open', () => {
  const caseId = 'd0000000-0000-4000-8000-000000000001';
  const entry = { caseId, kind: 'ucret', date: '2026-12-24', minutes: null, amount: 100, note: 'Dilekçe' };
  const request = (body: unknown) => new Request('http://localhost/api/dashboard/billing', { method: 'POST', body: JSON.stringify(body) });
  const write = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    mocked.user.mockResolvedValue({ ok: true, userId: 'u', role: 'lawyer' });
    const lookup = { select: () => lookup, eq: () => lookup, maybeSingle: async () => ({ data: { case_id: 'other' } }), insert: write, update: write, delete: write };
    mocked.admin.mockReturnValue({ from: () => lookup });
  });

  it('refuses adding, editing and deleting in a foreign case', async () => {
    mocked.access.mockImplementation(async (_: unknown, input: { caseId: string }) => input.caseId !== 'other' && input.caseId !== caseId);
    expect((await POST(request(entry))).status).toBe(404);
    expect((await DELETE(request({ id: caseId }))).status).toBe(404);
    // Kendi dosyasına taşıyarak başka dosyanın kaydını almak da kapalıdır.
    mocked.access.mockImplementation(async (_: unknown, input: { caseId: string }) => input.caseId === caseId);
    expect((await PATCH(request({ id: caseId, entry }))).status).toBe(404);
    expect(write).not.toHaveBeenCalled();
  });

  it('refuses broken dates and empty amounts', async () => {
    mocked.access.mockResolvedValue(true);
    for (const bad of [{ date: '2026-02-30' }, { amount: 0 }, { kind: 'tahsilat', amount: 0, minutes: 30 }, { note: '  ' }, { amount: -1 }])
      expect((await POST(request({ ...entry, ...bad }))).status).toBe(400);
  });
});
