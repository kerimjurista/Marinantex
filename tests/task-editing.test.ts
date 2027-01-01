import { beforeEach, expect, it, vi } from 'vitest';
import { GET as getTasks, PATCH as patchTask } from '../app/api/dashboard/tasks/route';
import { DELETE as removeCalendar, GET as getCalendar, PATCH as patchCalendar, POST as postCalendar } from '../app/api/dashboard/calendar/route';
import { guestSource, sample } from '../components/guest/data';
import { dateTimeInputTR, dayRecordsLabel, istanbulDate } from '../lib/date';

const { auth, db } = vi.hoisted(() => ({ auth: vi.fn(), db: vi.fn() }));
vi.mock('@/lib/office/team-access', () => ({ requireInternalOfficeUser: auth }));
vi.mock('@/utils/supabase/admin', () => ({ createAdminClient: db }));

type Row = Record<string, unknown>;
// Filtreleri gerçekten uygulayan bellek içi veritabanı: yetki koşulu kaldırılırsa kayıt değişir ve test düşer.
function memoryDb(tables: Record<string, Row[]>) {
  return {
    from(name: string) {
      const rows = (tables[name] ??= []);
      const checks: Array<(row: Row) => boolean> = [];
      let change: Row | null = null;
      let added: Row[] | null = null;
      let page: [number, number] = [0, Infinity];
      const run = () => {
        if (added) {
          rows.push(...added);
          return added;
        }
        const found = rows.filter((row) => checks.every((check) => check(row)));
        if (change) for (const row of found) Object.assign(row, JSON.parse(JSON.stringify(change)));
        return found.slice(page[0], page[1] + 1);
      };
      const where = (check: (row: Row) => boolean) => {
        checks.push(check);
        return query;
      };
      const query = {
        select: () => query,
        order: () => query,
        limit: () => query,
        range: (start: number, end: number) => ((page = [start, end]), query),
        update: (value: Row) => ((change = value), query),
        insert: (value: Row | Row[]) => ((added = [value].flat().map((row) => ({ id: crypto.randomUUID(), ...row }))), query),
        eq: (key: string, value: unknown) => where((row) => row[key] === value),
        is: (key: string, value: unknown) => where((row) => (row[key] ?? null) === value),
        or: (list: string) =>
          list.startsWith('tags.')
            ? where((row) => !(row.tags as string[] | undefined)?.includes('__lex_trash__'))
            : where((row) => list.split(',').some((part) => row[part.split('.eq.')[0]] === part.split('.eq.')[1])),
        in: (key: string, values: unknown[]) => where((row) => values.includes(row[key])),
        not: (key: string) => where((row) => row[key] != null),
        gte: (key: string, value: string) => where((row) => Date.parse(String(row[key])) >= Date.parse(value)),
        lte: (key: string, value: string) => where((row) => Date.parse(String(row[key])) <= Date.parse(value)),
        maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
        single: async () => ({ data: run()[0] ?? null, error: null }),
        then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: run(), error: null }).then(resolve),
      };
      return query;
    },
  };
}

const [me, other, myCase, otherCase] = Array.from({ length: 4 }, () => crypto.randomUUID());
const due = '2026-12-21T12:00:00.000Z';
const later = '2026-12-28T06:30:00.000Z';
const task = (fields: Row): Row => ({
  id: crypto.randomUUID(),
  case_id: null,
  title: 'Eski başlık',
  description: 'Açıklama',
  status: 'open',
  priority: 'normal',
  due_at: due,
  assigned_to: me,
  created_by: me,
  task_type: 'contract_review',
  deadline_type: 'due_date',
  risk_level: 'medium',
  confidentiality_level: 'restricted',
  ...fields,
});
let tables: Record<string, Row[]>;
const send = (handler: (request: Request) => Promise<Response>, body: unknown) =>
  handler(new Request('https://example.org/api', { method: 'PATCH', body: JSON.stringify(body) }));

beforeEach(() => {
  auth.mockResolvedValue({ ok: true, userId: me, role: 'lawyer', bureauId: 'office' });
  tables = {
    cases: [
      { id: myCase, title: 'Kira dosyası', file_no: '2026/1', status: 'open', lawyer_id: me },
      { id: otherCase, title: 'Başka dosya', file_no: '2026/2', status: 'open', lawyer_id: other },
    ],
    profiles: [
      { id: me, full_name: 'Deniz Örnek' },
      { id: other, full_name: 'Selin Örnek' },
    ],
    office_tasks: [],
  };
  db.mockImplementation(() => memoryDb(tables));
});

it('changes the due date and priority of a personal task and keeps the rest', async () => {
  const row = task({});
  tables.office_tasks.push(row);
  const before = { ...row };
  expect((await send(patchTask, { id: row.id, dueAt: later, priority: 'high' })).status).toBe(200);
  expect(row).toEqual({ ...before, due_at: later, priority: 'high', updated_at: expect.any(String) });
  expect((await send(patchTask, { id: row.id, title: 'Yeni başlık' })).status).toBe(200);
  expect(row).toMatchObject({ title: 'Yeni başlık', due_at: later, priority: 'high', status: 'open' });
  expect((await send(patchTask, { id: row.id, dueAt: null })).status).toBe(200);
  expect(row).toMatchObject({ title: 'Yeni başlık', due_at: null });
});

it('leaves tasks of other people and case tasks untouched on the personal route', async () => {
  const rows = [
    task({ assigned_to: other, created_by: other }),
    task({ assigned_to: me, created_by: other }),
    task({ case_id: myCase }),
  ];
  tables.office_tasks.push(...rows);
  const before = structuredClone(rows);
  for (const row of rows)
    expect((await send(patchTask, { id: row.id, dueAt: later, priority: 'high', title: 'Ele geçirildi' })).status).toBe(404);
  expect(rows).toEqual(before);
});

it('lets both sides of a delegated task complete it, but only the creator edit it', async () => {
  const mine = task({ assigned_to: other, created_by: me });
  const received = task({ assigned_to: me, created_by: other });
  const foreign = task({ assigned_to: other, created_by: other });
  tables.office_tasks.push(mine, received, foreign);
  expect((await send(patchTask, { id: received.id, done: true })).status).toBe(200);
  expect((await send(patchTask, { id: mine.id, done: true })).status).toBe(200);
  expect((await send(patchTask, { id: foreign.id, done: true })).status).toBe(404);
  expect((await send(patchTask, { id: mine.id, title: 'Yeni başlık' })).status).toBe(200);
  expect([mine.status, received.status, foreign.status, mine.title]).toEqual(['done', 'done', 'open', 'Yeni başlık']);
});

it('moves a personal task between statuses for both sides and keeps the rest', async () => {
  const received = task({ assigned_to: me, created_by: other });
  const foreign = task({ assigned_to: other, created_by: other });
  const inCase = task({ case_id: myCase });
  tables.office_tasks.push(received, foreign, inCase);
  const before = { ...received };
  for (const status of ['in_progress', 'done', 'open']) {
    expect((await send(patchTask, { id: received.id, status })).status).toBe(200);
    expect(received).toEqual({ ...before, status, updated_at: expect.any(String) });
  }
  expect((await send(patchTask, { id: foreign.id, status: 'done' })).status).toBe(404);
  expect((await send(patchTask, { id: inCase.id, status: 'done' })).status).toBe(404);
  expect((await send(patchTask, { id: received.id, status: 'iptal' })).status).toBe(400);
  expect((await send(patchTask, { id: received.id, status: 'done', title: 'Yeni başlık' })).status).toBe(400);
  expect([foreign.status, inCase.status, received.status]).toEqual(['open', 'open', 'open']);
});

it('moves only the date of a member calendar event', async () => {
  const event: Row = {
    id: 'e1', case_id: myCase, event_type: 'reminder', title: 'Duruşma', description: 'Salon 3',
    metadata: { eventKind: 'hearing', scheduledAt: due, workflowStatus: 'prepared' },
  };
  tables.case_timeline_events = [event];
  const move = { source: 'timeline_event', itemId: 'e1', caseId: myCase, scheduledAt: later };
  expect((await send(patchCalendar, move)).status).toBe(200);
  expect(event).toMatchObject({ title: 'Duruşma', description: 'Salon 3', metadata: { eventKind: 'hearing', scheduledAt: later, workflowStatus: 'prepared' } });
  expect((await send(patchCalendar, { ...move, scheduledAt: due })).status).toBe(200);
  expect(event.metadata).toEqual({ eventKind: 'hearing', scheduledAt: due, workflowStatus: 'prepared' });
});

it.each([{}, { dueAt: 'yarın' }, { priority: 'acil' }, { title: 'ab' }, { title: 'Başlık', assigned_to: other }, { done: true, dueAt: later }, { dueAt: later, caseId: myCase }])(
  'rejects %j on the personal route',
  async (body) => {
    const row = task({});
    tables.office_tasks.push(row);
    expect((await send(patchTask, { id: row.id, ...body })).status).toBe(400);
    expect(row).toMatchObject({ title: 'Eski başlık', due_at: due, priority: 'normal' });
  },
);

it('changes the due date, priority and completion of a task in an own case', async () => {
  const row = task({ case_id: myCase });
  tables.office_tasks.push(row);
  const item = { source: 'task_deadline', itemId: row.id, caseId: myCase };
  const before = { ...row };
  expect((await send(patchCalendar, { ...item, scheduledAt: later, priority: 'high' })).status).toBe(200);
  expect(row).toEqual({ ...before, due_at: later, priority: 'high', updated_at: expect.any(String) });
  expect((await send(patchCalendar, { ...item, title: 'Yeni başlık' })).status).toBe(200);
  expect(row).toMatchObject({ title: 'Yeni başlık', due_at: later, status: 'open' });
  expect((await send(patchCalendar, { ...item, status: 'done' })).status).toBe(200);
  expect(row).toMatchObject({ status: 'done', due_at: later, priority: 'high', title: 'Yeni başlık' });
});

it('refuses calendar changes to a case of another lawyer, also when the case id is swapped', async () => {
  const row = task({ case_id: otherCase, assigned_to: me });
  tables.office_tasks.push(row);
  const before = { ...row };
  const change = { source: 'task_deadline', itemId: row.id, scheduledAt: later, status: 'done', title: 'Ele geçirildi' };
  expect((await send(patchCalendar, { ...change, caseId: otherCase })).status).toBe(403);
  expect((await send(patchCalendar, { ...change, caseId: myCase })).status).toBe(404);
  expect((await send(removeCalendar, { source: 'task_deadline', itemId: row.id, caseId: otherCase })).status).toBe(403);
  expect(row).toEqual(before);
});

it('lets the assignee complete, and only complete, a task in the case of a colleague', async () => {
  const row = task({ case_id: otherCase, assigned_to: me });
  const theirs = task({ case_id: otherCase, assigned_to: other });
  tables.office_tasks.push(row, theirs);
  const item = { source: 'task_deadline', caseId: otherCase, status: 'done' };
  expect((await send(patchCalendar, { ...item, itemId: theirs.id })).status).toBe(403);
  expect((await send(patchCalendar, { ...item, itemId: row.id, priority: 'high' })).status).toBe(403);
  expect((await send(patchCalendar, { ...item, itemId: row.id })).status).toBe(200);
  expect(row).toMatchObject({ status: 'done', priority: 'normal' });
  expect(theirs.status).toBe('open');
});

const december = async (query = '') => {
  const response = await getCalendar(new Request('https://example.org/api?from=2026-12-01&to=2026-12-31' + query));
  return (await response.json()) as { items: Row[]; cases: Row[]; assignees: Row[] };
};

it('shows the reminders of a task that is due after the visible range', async () => {
  const row = task({ case_id: myCase, title: 'Cevap', due_at: '2027-01-02T09:00:00Z' });
  tables.office_tasks.push(row);
  tables.case_timeline_events = [
    {
      id: 'r1', case_id: myCase, event_type: 'reminder', title: 'Cevap (3 gün kaldı)',
      metadata: { taskId: row.id, scheduledAt: '2026-12-30T09:00:00Z', calendarSync: { kind: 'task_pre_reminder', offsetDays: 3 } },
    },
  ];
  const shown = await december();
  expect(shown.items.map((item) => item.title)).toEqual(['Cevap (3 gün kaldı)']);
  expect(shown.assignees).toEqual([]);
});

it('reads every calendar record of a large office, not only the first thousand', async () => {
  tables.case_timeline_events = Array.from({ length: 2300 }, (_, index) => ({
    id: 'e' + index, case_id: myCase, event_type: 'reminder', title: 'Kayıt ' + index, metadata: { scheduledAt: '2026-12-10T09:00:00Z', eventKind: 'hearing' },
  }));
  expect((await december()).items).toHaveLength(2300);
});

it('does not show an approved legal deadline as finished', async () => {
  tables.limitation_acceptances = [{ id: 'l1', case_id: myCase, estimated_date: '2026-12-20', accepted_at: '2026-12-01T10:15:00Z' }];
  const [item] = (await december()).items;
  expect(item).toMatchObject({ workflowStatus: 'planned', canEdit: false, description: 'Onay tarihi: 01.12.2026' });
});

it.each([['hearing', 1], ['service', 1], ['deadline', 0]])('keeps the chosen kind %s when a task is added with the record', async (eventKind, events) => {
  const body = { caseId: myCase, title: 'İlk kayıt', scheduledAt: '2026-12-22T09:00:00.000Z', eventKind, createTask: true };
  expect((await send(postCalendar, body)).status).toBe(200);
  const own = (tables.case_timeline_events ?? []).filter((row) => !(row.metadata as Row).taskId && row.event_type === 'reminder');
  expect(own.map((row) => (row.metadata as Row).eventKind)).toEqual(events ? [eventKind] : []);
  expect(tables.office_tasks.filter((row) => row.title === 'İlk kayıt')).toHaveLength(1);
});

it('does not call a past record postponed unless someone chose that', async () => {
  const event = (id: string, metadata: Row) => ({
    id, case_id: myCase, event_type: 'reminder', title: id, metadata: { scheduledAt: '2020-12-05T09:00:00Z', ...metadata },
  });
  tables.case_timeline_events = [event('eski', {}), event('ertelenen', { workflowStatus: 'postponed' })];
  const response = await getCalendar(new Request('https://example.org/api?from=2020-12-01&to=2020-12-31'));
  const { items } = (await response.json()) as { items: Row[] };
  expect(items.map((item) => [item.title, item.workflowStatus])).toEqual([['eski', 'planned'], ['ertelenen', 'postponed']]);
});

it('keeps every case in the list while one is filtered and hides trashed cases', async () => {
  tables.cases.push(
    { id: 'c2', title: 'İkinci', lawyer_id: me },
    { id: 'c3', title: 'Çöpteki', lawyer_id: me, tags: ['__lex_trash__'] },
  );
  tables.office_tasks.push(task({ case_id: 'c3', title: 'Çöpteki görev', created_at: due }), task({ case_id: 'c2', title: 'Diğer', created_at: due }));
  const shown = await december('&caseId=' + myCase);
  expect(shown.cases.map((item) => item.title)).toEqual(['Kira dosyası', 'İkinci']);
  expect(shown.items).toEqual([]);
  expect((await december()).items.map((item) => item.title)).toEqual(['Diğer']);
  const list = (await (await getTasks()).json()) as { items: Row[] };
  expect(list.items.map((item) => item.title)).toEqual(['Diğer']);
});

it.each(['open', 'in_progress'])('keeps a member task %s and lists it undated after removing it from the calendar', async (status) => {
  const row = task({ case_id: myCase, status, created_at: due });
  const reminder: Row = { id: 'r1', case_id: myCase, event_type: 'reminder', metadata: { taskId: row.id, reminderType: 'task_due' } };
  tables.office_tasks.push(row);
  tables.case_timeline_events = [reminder];
  const before = { ...row };
  expect((await send(removeCalendar, { source: 'task_deadline', itemId: row.id, caseId: myCase })).status).toBe(200);
  expect(row).toEqual({ ...before, due_at: null, updated_at: expect.any(String) });
  // Hatırlatma senkronu ve denetim kaydı aynen çalışır.
  expect(reminder.deleted_at).toEqual(expect.any(String));
  expect(tables.app_audit_logs).toEqual([expect.objectContaining({ action: 'calendar_task_removed', entity_id: row.id })]);
  const list = (await (await getTasks()).json()) as { items: Row[] };
  expect(list.items).toEqual([expect.objectContaining({ id: row.id, dueAt: null, status })]);
});

it('finds member calendar records by assignee name', async () => {
  tables.office_tasks.push(task({ case_id: myCase, title: 'Bana ait' }), task({ case_id: myCase, title: 'Ona ait', assigned_to: other }));
  const search = async (q: string) => {
    const url = 'https://example.org/api?from=2026-12-01&to=2026-12-31&q=' + encodeURIComponent(q);
    return ((await (await getCalendar(new Request(url))).json()) as { items: Array<{ title: string }> }).items.map((i) => i.title);
  };
  expect(await search('selin')).toEqual(['Ona ait']);
  expect(await search('deniz örnek')).toEqual(['Bana ait']);
});

it('edits guest tasks without losing or inventing a due date', async () => {
  const data = sample();
  const guest = guestSource(data, vi.fn());
  const item = data.events.find((e) => e.source === 'task_deadline')!;
  const patch = (fields: object) =>
    guest.request('/api/dashboard/calendar', { method: 'PATCH', body: JSON.stringify({ itemId: item.id, source: 'task_deadline', ...fields }) });
  const view = () => guest.events().find((e) => e.id === item.id)!;
  const original = view().dueAt;
  await patch({ title: 'Yeni başlık' });
  expect(view()).toMatchObject({ title: 'Yeni başlık', dueAt: original });
  await patch({ scheduledAt: later, priority: 'low' });
  expect(view()).toMatchObject({ dueAt: later, priority: 'low', title: 'Yeni başlık' });
  await guest.request('/api/dashboard/calendar', { method: 'DELETE', body: JSON.stringify({ itemId: item.id }) });
  expect(view().dueAt).toBeNull();
  await patch({ priority: 'high' });
  expect(view().dueAt).toBeNull();
  await patch({ scheduledAt: due });
  expect(view()).toMatchObject({ dueAt: due, undated: false });
});

it('splits sample tasks between two people in search, filter and workload', async () => {
  const data = sample();
  const guest = guestSource(data, vi.fn());
  const load = async (query: string) =>
    (await (await guest.request('/api/dashboard/calendar?' + query)).json()) as {
      items: Array<{ assigneeId: string; source: string }>;
      assignees: Array<{ id: string; fullName: string; itemCount: number }>;
    };
  const all = await load('');
  expect(all.items).toHaveLength(8);
  expect(all.assignees.map((a) => [a.fullName, a.itemCount])).toEqual([['Deniz Örnek', 2], ['Selin Örnek', 2]]);
  const [, second] = all.assignees;
  for (const query of ['q=selin', 'assigneeId=' + second.id]) {
    const result = await load(query);
    expect(result.items).toHaveLength(2);
    expect(result.items.every((i) => i.assigneeId === second.id && i.source === 'task_deadline')).toBe(true);
    expect(result.assignees.map((a) => a.itemCount)).toEqual([2, 2]);
  }
  // Duruşma süresi türü yalnız duruşma günündeki görevde kullanılır.
  for (const e of data.events.filter((e) => e.deadlineType === 'hearing_date'))
    expect(data.events.some((h) => h.caseId === e.caseId && h.eventKind === 'hearing' && h.when.slice(0, 10) === e.when.slice(0, 10) && h.when > e.when)).toBe(true);
  // Sorumlusu yazılmamış eski oturum kayıtları ilk kişide kalır.
  delete data.events.find((e) => e.assignedTo === second.id)!.assignedTo;
  expect((await load('')).assignees.map((a) => a.itemCount)).toEqual([3, 1]);
});

it('converts due dates to Istanbul time and back, also across midnight', () => {
  expect(dateTimeInputTR('2026-12-21T21:30:00Z')).toBe('2026-12-22T00:30');
  expect(istanbulDate(dateTimeInputTR('2026-12-21T21:30:00Z')).toISOString()).toBe('2026-12-21T21:30:00.000Z');
  expect(dateTimeInputTR('bozuk')).toBe('');
});

it('names mini calendar days with the full date and record counts', () => {
  const item = (source: string, eventKind: string, title = '') => ({ source, eventKind, title });
  expect(dayRecordsLabel('2026-12-21', [item('timeline_event', 'hearing'), item('task_deadline', 'deadline'), item('task_deadline', 'deadline')])).toBe(
    '21 Aralık 2026 Pazartesi, 1 duruşma, 2 görev',
  );
  expect(dayRecordsLabel('2027-01-01', [item('holiday', 'reminder', 'Yılbaşı'), item('timeline_event', 'service')])).toBe('1 Ocak 2027 Cuma, Yılbaşı, 1 diğer kayıt');
  expect(dayRecordsLabel('2026-12-21', [])).toBe('21 Aralık 2026 Pazartesi, kayıt yok');
  expect(dayRecordsLabel('2026-12-21')).toBe('21 Aralık 2026 Pazartesi');
});
