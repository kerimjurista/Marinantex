import { it, expect, vi, beforeEach } from 'vitest';
import { POST, PATCH } from '../app/api/dashboard/tasks/route';
const { auth, db } = vi.hoisted(() => ({ auth: vi.fn(), db: vi.fn() }));
vi.mock('@/lib/office/team-access', () => ({ requireInternalOfficeUser: auth }));
vi.mock('@/utils/supabase/admin', () => ({ createAdminClient: db }));
const id = crypto.randomUUID();
const request = (body: unknown) =>
  new Request('https://example.org/api/dashboard/tasks', { method: 'POST', body: JSON.stringify(body) });
beforeEach(() => {
  vi.clearAllMocks();
  auth.mockResolvedValue({ ok: true, userId: id });
});
it('creates with title alone and binds both identities to the session', async () => {
  const insert = vi.fn().mockReturnValue({ select: () => ({ single: () => ({ data: { id } }) }) });
  db.mockReturnValue({ from: () => ({ insert }) });
  expect((await POST(request({ title: '  Kontrol et  ' }))).status).toBe(201);
  expect(insert).toHaveBeenCalledWith(
    expect.objectContaining({
      title: 'Kontrol et',
      case_id: null,
      assigned_to: id,
      created_by: id,
      due_at: null,
    }),
  );
});
it.each([
  { title: '    ' },
  { title: 'İncele', assignedTo: id },
  { title: 'İncele', caseId: id },
  { title: 'İncele', dueAt: 'invalid' },
])('rejects invalid task or case bypass', async (body) => {
  expect((await POST(request(body))).status).toBe(400);
  expect(db).not.toHaveBeenCalled();
});
it('constrains changes to personal self-assigned tasks', async () => {
  const q = {
    update: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    maybeSingle: () => ({ data: null }),
  };
  db.mockReturnValue({ from: () => q });
  expect((await PATCH(request({ id, done: true }))).status).toBe(404);
  expect(q.eq.mock.calls).toEqual([
    ['id', id],
    ['assigned_to', id],
    ['created_by', id],
  ]);
  expect(q.is).toHaveBeenCalledWith('case_id', null);
});

it.each(['assistant', 'lawyer'])('limits %s task queries even without matching cases', async (role) => {
  auth.mockResolvedValue({ ok: true, userId: id, role, bureauId: 'office' });
  const cases = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockResolvedValue({ data: [] }) };
  const tasks = {
    select: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(),
    data: [],
  };
  db.mockReturnValue({ from: (name: string) => (name === 'cases' ? cases : tasks) });
  const { GET } = await import('../app/api/dashboard/tasks/route');
  expect((await GET()).status).toBe(200);
  if (role === 'assistant') {
    expect(cases.eq).toHaveBeenCalledWith('bureau_id', 'office');
    expect(tasks.is).toHaveBeenCalledWith('case_id', null);
  } else expect(cases.eq).toHaveBeenCalledWith('lawyer_id', id);
  expect(tasks.or).toHaveBeenCalledWith('assigned_to.eq.' + id + ',created_by.eq.' + id);
});
