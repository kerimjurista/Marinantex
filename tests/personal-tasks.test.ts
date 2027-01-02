import { it, expect, vi, beforeEach } from 'vitest';
import { POST, PATCH, DELETE } from '../app/api/dashboard/tasks/route';
import { TRASHED_TASK } from '../lib/dashboard/task-trash';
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
it('lets only the creator or the assignee complete a task without a case', async () => {
  const q = {
    update: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    not: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    maybeSingle: () => ({ data: null }),
  };
  db.mockReturnValue({ from: () => q });
  expect((await PATCH(request({ id, done: true }))).status).toBe(404);
  expect(q.eq.mock.calls).toEqual([['id', id]]);
  expect(q.or).toHaveBeenCalledWith(`assigned_to.eq.${id},created_by.eq.${id}`);
  expect(q.is).toHaveBeenCalledWith('case_id', null);
});

it.each(['assistant', 'lawyer'])('limits %s task queries even without matching cases', async (role) => {
  auth.mockResolvedValue({ ok: true, userId: id, role, bureauId: 'office' });
  const cases = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), range: vi.fn().mockResolvedValue({ data: [] }) };
  const tasks = {
    select: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    range: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(),
    not: vi.fn().mockReturnThis(),
    data: [],
  };
  db.mockReturnValue({ from: (name: string) => (name === 'cases' ? cases : tasks) });
  const { GET } = await import('../app/api/dashboard/tasks/route');
  expect((await GET()).status).toBe(200);
  if (role === 'assistant') {
    expect(cases.eq).toHaveBeenCalledWith('bureau_id', 'office');
    expect(tasks.is).toHaveBeenCalledWith('case_id', null);
  } else expect(cases.eq).toHaveBeenCalledWith('lawyer_id', id);
  expect(tasks.not).toHaveBeenCalledWith('title', 'like', TRASHED_TASK);
  expect(tasks.or).toHaveBeenCalledWith('assigned_to.eq.' + id + ',created_by.eq.' + id);
});

it('reads every task when there are more than one page of rows', async () => {
  auth.mockResolvedValue({ ok: true, userId: id, role: 'lawyer', bureauId: 'office' });
  const rows = Array.from({ length: 1203 }, (_, n) => ({ id: 't' + n, case_id: null, title: 'Görev', status: 'open', priority: 'normal', assigned_to: null, due_at: null, created_at: '2027-01-01', updated_at: '2027-01-01' }));
  db.mockReturnValue({
    from: (name: string) => {
      const q: Record<string, unknown> = {};
      for (const method of ['select', 'eq', 'order', 'is', 'or', 'not', 'in']) q[method] = () => q;
      q.range = (from: number, to: number) => Object.assign(q, { data: name === 'office_tasks' ? rows.slice(from, to + 1) : [] });
      return q;
    },
  });
  const { GET } = await import('../app/api/dashboard/tasks/route');
  expect((await (await GET()).json()).items).toHaveLength(1203);
});

it('scopes deletion to the authenticated creator and rejects forged owners',async()=>{
  const q = {
    delete: vi.fn(),
    update: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    not: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(),
    maybeSingle: () => ({data:{id,title:'Kontrol'}}),
  };
  db.mockReturnValue({from:()=>q});
  expect((await DELETE(request({id,caseId:null,created_by:id}))).status).toBe(400);
  expect(q.update).not.toHaveBeenCalled();
  const task = crypto.randomUUID();
  expect((await DELETE(request({id:task,caseId:null}))).status).toBe(200);
  expect(q.eq.mock.calls).toEqual([['id',task],['created_by',id],['id',task],['created_by',id],['title','Kontrol']]);
  // Görev çöp kutusuna gider, satır silinmez.
  expect(q.delete).not.toHaveBeenCalled();
  expect(q.update).toHaveBeenCalledWith({title:expect.stringMatching(/^__lex_trash__.+\|Kontrol$/)});
  expect(q.is).toHaveBeenCalledWith('case_id',null);
});
