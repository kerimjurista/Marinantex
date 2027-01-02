import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({ access: vi.fn(), audit: vi.fn(), admin: vi.fn(), attachment: vi.fn() }));
vi.mock('@/lib/office/team-access', () => ({ requireInternalOfficeUser: mocked.access }));
vi.mock('@/lib/dashboard/audit', () => ({ logDashboardAudit: mocked.audit }));
vi.mock('@/utils/supabase/admin', () => ({ createAdminClient: mocked.admin }));
vi.mock('@/utils/supabase/server', () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: 'avukat' } }, error: null }) }, from: mocked.admin().from }) }));
vi.mock('@supabase/supabase-js', () => ({ createClient: mocked.admin }));
vi.mock('@/lib/config/env.server', () => ({ serverEnv: {} }));
vi.mock('@/lib/hukuk-ai/quota.server', () => ({ dailyQuota: () => 10, reserveLimit: () => 10, usedToday: async () => ({ questions: 0, edits: 0 }) }));
vi.mock('@/lib/hukuk-ai/documents.server', async (load) => ({ ...(await load<object>()), removeAttachment: mocked.attachment }));

import { GET as GET_ADMIN_INVITES } from '@/app/api/admin/invites/route';
import { GET as GET_CLIENTS } from '@/app/api/dashboard/clients/route';
import { DELETE as DELETE_EVENT, GET as GET_TIMELINE } from '@/app/api/dashboard/cases/timeline/route';
import { DELETE as DELETE_CALENDAR } from '@/app/api/dashboard/calendar/route';
import { DELETE as DELETE_TASK, GET as GET_TASKS, PATCH as PATCH_TASK } from '@/app/api/dashboard/tasks/route';
import { DELETE, GET, POST } from '@/app/api/dashboard/trash/route';
import { POST as NOBLERAI } from '@/app/api/hukuk-ai/workspace/route';
import { DELETE as DELETE_DRAFT, GET as GET_DRAFTS, PUT as PUT_DRAFT } from '@/app/api/udf/drafts/route';
import { DELETE as DELETE_LIBRARY, GET as GET_LIBRARY } from '@/app/api/udf/library/route';
import { DELETE as PURGE_UDF, GET as GET_UDF, POST as RESTORE_UDF } from '@/app/api/udf/trash/route';
import * as appwrite from '@/lib/dashboard/appwrite-documents';
import { TRASH_DAYS } from '@/lib/dashboard/trash-days';
import { purgeExpiredUdf } from '@/lib/udf/account-trash.server';

type Row = Record<string, unknown>;
const uuid = (n: number) => `22222222-2222-4222-8222-${String(n).padStart(12, '0')}`;
const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
const [MINE, OPEN, THEIRS] = [uuid(1), uuid(2), uuid(3)];
const TAG = ['__lex_trash__'];
const CHILDREN: Record<string, string> = { case_documents: 'case_id', case_updates: 'case_id', case_timeline_events: 'case_id', case_clients: 'case_id' };

/** Süzgeçleri ve silmenin bağlı kayıtlara etkisini canlı şemadaki gibi uygulayan küçük veritabanı. */
function database(over: Record<string, Row[]> = {}) {
  const tables: Record<string, Row[]> = {
    profiles: [
      { id: 'avukat', bureau_id: 'buro', role: 'lawyer' }, { id: 'ortak', bureau_id: 'buro', role: 'lawyer' },
      { id: 'yardimci', bureau_id: 'buro', role: 'assistant' }, { id: 'yabanci', bureau_id: 'baska', role: 'lawyer' },
    ],
    cases: [
      { id: MINE, title: 'Çöpteki', lawyer_id: 'avukat', bureau_id: 'buro', tags: TAG, updated_at: ago(1) },
      { id: OPEN, title: 'Açık', lawyer_id: 'avukat', bureau_id: 'buro', tags: null, updated_at: ago(1) },
      { id: THEIRS, title: 'Ortağın', lawyer_id: 'ortak', bureau_id: 'buro', tags: TAG, updated_at: ago(1) },
    ],
    clients: [], case_clients: [], case_documents: [], case_updates: [], case_timeline_events: [], case_ledgers: [], office_tasks: [], user_invites: [], udf_drafts: [], udf_library: [],
    hai_threads: [], hai_turns: [], hai_documents: [], hai_personal_threads: [], hai_personal_turns: [], hai_personal_documents: [], hai_limits: [{ id: 1, daily: 10, rpm: 3 }], hai_usage: [],
    ...over,
  };
  const value = (row: Row, column: string): unknown => {
    if (column.startsWith('cases.')) return tables.cases.find((item) => item.id === row.case_id)?.[column.slice(6)] ?? null;
    const [name, key] = column.split('->>');
    if (!key) return row[name] ?? null;
    const inner = (row[name] as Row | null)?.[key] ?? null;
    return inner === null ? null : String(inner);
  };
  const drop = (table: string, gone: Row[]) => {
    tables[table] = tables[table].filter((row) => !gone.includes(row));
    const ids = gone.map((row) => row.id);
    if (table === 'cases') {
      for (const [child, key] of Object.entries(CHILDREN)) tables[child] = tables[child].filter((row) => !ids.includes(row[key]));
      for (const task of tables.office_tasks) if (ids.includes(task.case_id)) task.case_id = null;
    }
    if (/^hai_.*threads$/.test(table)) for (const child of ['turns', 'documents']) tables[table.replace('threads', child)] = tables[table.replace('threads', child)].filter((row) => !ids.includes(row.thread));
    if (table === 'clients') tables.case_clients = tables.case_clients.filter((row) => !ids.includes(row.client_id));
  };
  const like = (row: Row, column: string, wanted: string) => String(value(row, column)).startsWith(wanted.replace(/%$/, ''));
  function from(table: string) {
    const tests: Array<(row: Row) => boolean> = [];
    let change: Row | null = null, deleting = false, max = Infinity;
    const run = () => {
      const hits = tables[table].filter((row) => tests.every((test) => test(row))).slice(0, max);
      if (change) for (const row of hits) Object.assign(row, change);
      const copy = hits.map((row) => ({ ...structuredClone(row), cases: tables.cases.find((item) => item.id === row.case_id), deletedAt: (row.content as Row | undefined)?.trashedAt }));
      if (deleting) drop(table, hits);
      return copy;
    };
    const one = () => {
      const result = Promise.resolve({ data: run()[0] ?? null, error: null });
      return Object.assign(result, { throwOnError: () => result });
    };
    const where = (test: (row: Row) => boolean) => (tests.push(test), query);
    const query = {
      select: () => query,
      insert: (row: Row) => {
        const clash = row.id && tables[table].some((item) => item.id === row.id);
        if (!clash) tables[table].push({ id: `yeni-${tables[table].length}`, created_at: new Date().toISOString(), ...row });
        const result = { error: clash ? { code: '23505' } : null };
        return Object.assign(Promise.resolve(result), { throwOnError: async () => result });
      },
      update: (next: Row) => ((change = next), query),
      delete: () => ((deleting = true), query),
      eq: (column: string, wanted: unknown) => where((row) => value(row, column) === wanted),
      neq: (column: string, wanted: unknown) => where((row) => value(row, column) !== wanted),
      in: (column: string, wanted: unknown[]) => where((row) => wanted.includes(value(row, column))),
      is: (column: string, wanted: unknown) => where((row) => value(row, column) === wanted),
      not: (column: string, operator: string, wanted: unknown) => where((row) => (operator === 'like' ? !like(row, column, wanted as string) : value(row, column) !== wanted)),
      like: (column: string, wanted: string) => where((row) => like(row, column, wanted)),
      match: (wanted: Row) => where((row) => Object.entries(wanted).every(([column, item]) => value(row, column) === item)),
      or: (list: string) => where((row) => list.split(',').some((part) => {
        const [, column, operator, wanted] = /^(.+)\.(eq|neq|is)\.(.+)$/.exec(part)!;
        const found = value(row, column);
        return operator === 'is' ? found === null : (found === wanted) === (operator === 'eq');
      })),
      throwOnError: () => query,
      single: () => one(),
      contains: (column: string, wanted: string[]) => where((row) => wanted.every((item) => (value(row, column) as string[] | null)?.includes(item))),
      lt: (column: string, limit: string) => where((row) => value(row, column) !== null && String(value(row, column)) < limit),
      gt: (column: string, limit: string) => where((row) => value(row, column) !== null && String(value(row, column)) > limit),
      order: () => query,
      returns: () => query,
      limit: (count: number) => ((max = count), query),
      range: (from: number, to: number) => ((max = to - from + 1), query),
      maybeSingle: () => one(),
      then: (done: (result: object) => unknown) => Promise.resolve({ data: run(), error: null }).then(done),
    };
    return query;
  }
  const admin = { from, rpc: async () => ({ data: { state: 'conflict' }, error: null }) };
  mocked.admin.mockReturnValue(admin);
  return { admin: admin as never, tables };
}

const store = { ready: vi.fn(), write: vi.fn(), read: vi.fn(), verify: vi.fn(), retainedBytes: vi.fn(), remove: vi.fn() };
const as = (userId: string, role = 'lawyer', bureauId = 'buro') => mocked.access.mockResolvedValue({ ok: true, userId, role, bureauId });
const send = (body: object, method = 'POST') => new Request('http://x/api', { method, body: JSON.stringify(body) });
const list = async (kind: string) => (await GET(new Request('http://x/api?kind=' + kind))).json();
const names = async (kind: string) => (await list(kind)).items.map((item: Row) => item.name);
const document = (n: number, caseId: string, extra: Row = {}): Row => ({
  id: uuid(n), case_id: caseId, file_name: `belge-${n}.pdf`, file_size: 10, storage_path: `appwrite-v1/${caseId}/${uuid(n)}`, deleted_at: null, metadata: {}, ...extra,
});

beforeEach(() => {
  vi.resetAllMocks();
  as('avukat');
  vi.spyOn(appwrite, 'localDocuments').mockReturnValue(store);
});
afterEach(() => vi.restoreAllMocks());

describe('ortak çöp kutusu listesi', () => {
  it('avukata kendi, asistana bürosunun silinenlerini gösterir', async () => {
    database({ case_documents: [document(10, OPEN, { deleted_at: ago(2) }), document(11, OPEN), document(12, OPEN, { deleted_at: ago(TRASH_DAYS + 1) }), document(13, THEIRS, { deleted_at: ago(1) })] });
    expect(await names('cases')).toEqual(['Çöpteki']);
    expect(await names('documents')).toEqual(['belge-10.pdf']);
    as('yardimci', 'assistant');
    expect(await list('cases')).toMatchObject({ canRestore: false, canPurge: false });
    expect(await names('cases')).toEqual(['Çöpteki', 'Ortağın']);
    as('yabanci', 'lawyer', 'baska');
    expect([await names('cases'), await names('documents')]).toEqual([[], []]);
  });

  it('oturumsuz isteği ve asistanın değişikliğini reddeder', async () => {
    const { tables } = database({ clients: [{ id: uuid(20), full_name: 'Ayşe', created_by: 'avukat', deleted_at: null }] });
    as('yardimci', 'assistant');
    expect((await DELETE(send({ kind: 'cases', id: MINE }, 'DELETE'))).status).toBe(403);
    expect((await POST(send({ kind: 'clients', id: uuid(20), action: 'trash' }))).status).toBe(403);
    mocked.access.mockResolvedValue({ ok: false, status: 401, message: 'Oturum yok.' });
    expect((await GET(new Request('http://x/api?kind=cases'))).status).toBe(401);
    expect(tables.cases).toHaveLength(3);
    expect(tables.clients[0].deleted_at).toBeNull();
  });
});

describe('dosyayı kalıcı silme', () => {
  const full = () => database({
    case_documents: [document(10, MINE), document(11, MINE, { deleted_at: ago(1) }), document(12, OPEN)],
    case_updates: [{ id: 'n', case_id: MINE }], case_clients: [{ id: 'l', case_id: MINE, client_id: uuid(20), deleted_at: null }],
    office_tasks: [{ id: 't1', case_id: MINE }, { id: 't2', case_id: OPEN }], clients: [{ id: uuid(20), full_name: 'Ayşe', created_by: 'avukat', deleted_at: null }],
  });

  it('belgeleri depodan, dosyayı ve bağlı kayıtları veritabanından siler; ötekilere dokunmaz', async () => {
    const { tables } = full();
    expect((await DELETE(send({ kind: 'cases', id: MINE }, 'DELETE'))).status).toBe(200);
    expect(store.remove.mock.calls.map(([id]) => id)).toEqual([uuid(10), uuid(11)]);
    expect(tables.cases.map((row) => row.id)).toEqual([OPEN, THEIRS]);
    expect(tables.case_documents.map((row) => row.id)).toEqual([uuid(12)]);
    expect(tables.office_tasks).toEqual([{ id: 't2', case_id: OPEN }]);
    expect([tables.case_updates, tables.case_clients, tables.case_timeline_events]).toEqual([[], [], []]);
    expect(tables.clients).toHaveLength(1);
    expect(mocked.audit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ action: 'case_purged', entityId: MINE }));
  });

  it('çöpte olmayan veya başkasının dosyasını silmez', async () => {
    const { tables } = full();
    for (const id of [OPEN, THEIRS]) expect((await DELETE(send({ kind: 'cases', id }, 'DELETE'))).status).toBe(404);
    expect(tables.cases).toHaveLength(3);
    expect(store.remove).not.toHaveBeenCalled();
  });

  it('depo hata verirse dosya ve görevleri çöp kutusunda kalır', async () => {
    const { tables } = full();
    store.remove.mockRejectedValue(new Error('depo'));
    expect((await DELETE(send({ kind: 'cases', id: MINE }, 'DELETE'))).status).toBe(503);
    expect(tables.cases).toHaveLength(3);
    expect(tables.office_tasks).toHaveLength(2);
    store.remove.mockResolvedValue(undefined);
    expect((await DELETE(send({ kind: 'cases', id: MINE }, 'DELETE'))).status).toBe(200);
  });

  it('silinmesi yasak kaydı olan dosyanın belgelerine hiç dokunmaz', async () => {
    const { tables } = full();
    tables.case_ledgers.push({ case_id: MINE });
    expect((await DELETE(send({ kind: 'cases', id: MINE }, 'DELETE'))).status).toBe(409);
    expect(tables.case_documents.find((row) => row.id === uuid(10))?.deleted_at).toBeNull();
    expect(store.remove).not.toHaveBeenCalled();
  });
});

describe('müvekkil çöp kutusu', () => {
  const client = (over: Row = {}) => ({ id: uuid(20), full_name: 'Ayşe', email: 'a@example.com', created_by: 'avukat', profile_id: null, deleted_at: null, ...over });

  it('taşır, geri alır, kalıcı siler; daveti ve bağlantısı da gider', async () => {
    const { tables } = database({
      clients: [client({ source_invite_id: 'd0' }), client({ id: uuid(21) })], case_clients: [{ id: 'l', case_id: OPEN, client_id: uuid(20), deleted_at: null }],
      user_invites: [{ id: 'd0', invited_client_id: null }, { id: 'd1', invited_client_id: uuid(20) }, { id: 'd2', invited_client_id: uuid(21) }],
    });
    const target = { kind: 'clients', id: uuid(20) };
    expect((await DELETE(send(target, 'DELETE'))).status).toBe(404);
    expect((await POST(send({ ...target, action: 'trash' }))).status).toBe(200);
    expect(await names('clients')).toEqual(['Ayşe']);
    expect((await POST(send({ ...target, action: 'restore' }))).status).toBe(200);
    expect(tables.clients[0].deleted_at).toBeNull();
    expect(tables.case_clients).toHaveLength(1);
    await POST(send({ ...target, action: 'trash' }));
    expect((await DELETE(send(target, 'DELETE'))).status).toBe(200);
    expect(tables.clients.map((row) => row.id)).toEqual([uuid(21)]);
    expect(tables.user_invites.map((row) => row.id)).toEqual(['d2']);
    expect(tables.case_clients).toEqual([]);
    expect(tables.cases).toHaveLength(3);
  });

  it('başka büronun müvekkilini göstermez, taşımaz, silmez', async () => {
    const { tables } = database({ clients: [client({ created_by: 'yabanci', deleted_at: ago(1) })] });
    expect(await names('clients')).toEqual([]);
    expect((await DELETE(send({ kind: 'clients', id: uuid(20) }, 'DELETE'))).status).toBe(404);
    expect((await POST(send({ kind: 'clients', id: uuid(20), action: 'restore' }))).status).toBe(404);
    expect(tables.clients).toHaveLength(1);
  });

  it('başka avukatın dosyasına bağlı müvekkili kalıcı silmez', async () => {
    const { tables } = database({ clients: [client({ deleted_at: ago(1) })], case_clients: [{ id: 'l', case_id: THEIRS, client_id: uuid(20), deleted_at: null }] });
    expect((await DELETE(send({ kind: 'clients', id: uuid(20) }, 'DELETE'))).status).toBe(409);
    expect(tables.clients).toHaveLength(1);
  });
});

describe('UDF çöp kutusu', () => {
  const row = (n: number, extra: Row = {}): Row => ({ id: uuid(n), owner: 'avukat', bureau: 'buro', name: `belge ${n}`, revision: 3, kind: 'template', content: { type: 'doc', content: [] }, ...extra });
  const url = (n: number, kind = 'draft') => new Request(`http://x/api?kind=${kind}&id=${uuid(n)}`);
  const trash = async () => (await (await GET_UDF()).json()).items.map((item: Row) => item.name);
  const drafts = async () => (await (await GET_DRAFTS(new Request('http://x/api'))).json()).items.map((item: Row) => item.name);

  it('silinen taslak çöpe gider, listeden ve açmadan kalkar, geri alınınca eskisi gibidir', async () => {
    const { tables } = database({ udf_drafts: [row(30), row(31, { owner: 'ortak' })] });
    await DELETE_DRAFT(url(30));
    expect([await drafts(), await trash()]).toEqual([[], ['belge 30']]);
    expect((await GET_DRAFTS(url(30))).status).toBe(404);
    expect(tables.udf_drafts[0].revision).toBe(4);
    expect((await RESTORE_UDF(url(30))).status).toBe(200);
    expect(tables.udf_drafts[0]).toMatchObject({ content: { type: 'doc', content: [] }, revision: 5 });
    expect(tables.udf_drafts[0].content).not.toHaveProperty('trashedAt');
    expect([await drafts(), await trash()]).toEqual([['belge 30'], []]);
  });

  it('açık kalan sekme çöpteki taslağı kopya olarak geri getirmez', async () => {
    database({ udf_drafts: [row(30)] });
    const save = () => PUT_DRAFT(send({ id: uuid(30), name: 'x', content: { type: 'doc' }, revision: 3 }, 'PUT'));
    expect((await (await save()).json()).code).toBe('CONFLICT');
    await DELETE_DRAFT(url(30));
    expect((await (await save()).json()).code).toBe('MISSING');
  });

  it('kalıcı silme yalnız çöptekini ve yalnız sahibininkini siler', async () => {
    const { tables } = database({ udf_drafts: [row(30), row(31, { owner: 'ortak', content: { type: 'doc', trashedAt: ago(1) } })] });
    await PURGE_UDF(url(30));
    await PURGE_UDF(url(31));
    expect((await RESTORE_UDF(url(31))).status).toBe(404);
    expect(tables.udf_drafts).toHaveLength(2);
    await DELETE_DRAFT(url(30));
    await PURGE_UDF(url(30));
    expect(tables.udf_drafts.map((item) => item.id)).toEqual([uuid(31)]);
  });

  it('dilekçe ve hazır paragraf çöpe gider, geri gelir, kalıcı silinir', async () => {
    const { tables } = database({ udf_library: [row(40), row(41, { kind: 'paragraph' })] });
    await DELETE_LIBRARY(url(40));
    await DELETE_LIBRARY(url(41));
    expect((await (await GET_UDF()).json()).items.map((item: Row) => item.kind).sort()).toEqual(['paragraph', 'template']);
    expect((await (await GET_LIBRARY(new Request('http://x/api?kind=template'))).json()).items).toEqual([]);
    const paragraphs = async () => (await (await GET_LIBRARY(new Request('http://x/api?kind=paragraph'))).json()).items.length;
    expect(await paragraphs()).toBe(0);
    expect((await RESTORE_UDF(url(41, 'paragraph'))).status).toBe(200);
    expect(await paragraphs()).toBe(1);
    await DELETE_LIBRARY(url(41));
    await PURGE_UDF(url(41, 'paragraph'));
    expect(tables.udf_library.map((item) => item.id)).toEqual([uuid(40)]);
  });

  it('günlük temizlik yalnız süresi dolanı siler', async () => {
    const old = { type: 'doc', trashedAt: ago(TRASH_DAYS + 1) };
    const { admin, tables } = database({ udf_drafts: [row(30, { content: old }), row(31, { content: { type: 'doc', trashedAt: ago(1) } }), row(32)], udf_library: [row(40, { content: old })] });
    expect(await purgeExpiredUdf(admin)).toBe(true);
    expect(tables.udf_drafts.map((item) => item.id)).toEqual([uuid(31), uuid(32)]);
    expect(tables.udf_library).toEqual([]);
  });
});

describe('görev çöp kutusu', () => {
  const due = '2027-02-01T09:00:00.000Z';
  const task = (n: number, extra: Row = {}): Row => ({ id: uuid(n), case_id: null, title: `Görev ${n}`, description: null, status: 'open', priority: 'high', assigned_to: 'avukat', created_by: 'avukat', due_at: due, created_at: ago(3), updated_at: ago(3), ...extra });
  const shown = async () => (await (await GET_TASKS()).json()).items.map((item: Row) => item.title);
  const drop = (n: number, caseId: string | null = null) => DELETE_TASK(send({ id: uuid(n), caseId }, 'DELETE'));
  const live = (tables: Record<string, Row[]>) => tables.case_timeline_events.filter((row) => row.event_type === 'reminder' && !row.deleted_at).length;

  it('silinen görev listeden kalkar, düzenlenemez, geri alınınca eskisi gibidir', async () => {
    const { tables } = database({ office_tasks: [task(50), task(51)] });
    const before = structuredClone(tables.office_tasks[0]);
    expect((await drop(50)).status).toBe(200);
    expect([await shown(), await names('tasks')]).toEqual([['Görev 51'], ['Görev 50']]);
    expect((await PATCH_TASK(send({ id: uuid(50), done: true }, 'PATCH'))).status).toBe(404);
    expect((await drop(50)).status).toBe(404);
    expect((await POST(send({ kind: 'tasks', id: uuid(50), action: 'restore' }))).status).toBe(200);
    expect(tables.office_tasks[0]).toEqual(before);
    expect(await names('tasks')).toEqual([]);
  });

  it('dosya görevinin hatırlatmaları çöpe gidince kalkar, geri alınca gelir, kalıcı silinince yok olur', async () => {
    const { tables } = database({ office_tasks: [task(50, { case_id: OPEN })], case_timeline_events: [{ id: 'not', case_id: OPEN, event_type: 'user_action', title: 'Yeni görev oluşturuldu', metadata: { taskId: uuid(50) }, deleted_at: null }] });
    const turn = () => POST(send({ kind: 'tasks', id: uuid(50), action: 'restore' }));
    await drop(50, OPEN);
    expect((await list('tasks')).items[0].detail).toBe('Açık');
    await turn();
    expect(live(tables)).toBe(4);
    await drop(50, OPEN);
    expect(live(tables)).toBe(0);
    // Görevin hatırlatmaları takvim çöpünde ayrıca görünmez.
    expect(await names('events')).toEqual([]);
    expect((await DELETE(send({ kind: 'tasks', id: uuid(50) }, 'DELETE'))).status).toBe(200);
    expect(tables.office_tasks).toEqual([]);
    expect(tables.case_timeline_events.map((row) => row.id)).toEqual(['not']);
  });

  it('kişi yalnız kendi oluşturduğu görevi görür, geri alır ve siler; çöpte olmayan silinmez', async () => {
    const { tables } = database({ office_tasks: [task(50), task(51, { created_by: 'yardimci', assigned_to: 'yardimci' })] });
    await drop(50);
    as('yardimci', 'assistant');
    expect(await names('tasks')).toEqual([]);
    expect((await POST(send({ kind: 'tasks', id: uuid(50), action: 'restore' }))).status).toBe(404);
    expect((await DELETE(send({ kind: 'tasks', id: uuid(50) }, 'DELETE'))).status).toBe(404);
    expect((await DELETE(send({ kind: 'tasks', id: uuid(51) }, 'DELETE'))).status).toBe(404);
    expect(tables.office_tasks).toHaveLength(2);
    // Asistan kendi görevini yönetebilir.
    await drop(51);
    expect(await list('tasks')).toMatchObject({ canRestore: true, canPurge: true });
    expect((await DELETE(send({ kind: 'tasks', id: uuid(51) }, 'DELETE'))).status).toBe(200);
    expect(tables.office_tasks.map((row) => row.id)).toEqual([uuid(50)]);
  });
});

describe('takvim çöp kutusu', () => {
  const event = (n: number, extra: Row = {}): Row => ({ id: uuid(n), case_id: OPEN, event_type: 'reminder', title: `Kayıt ${n}`, description: null, metadata: { scheduledAt: '2027-02-01T09:00:00.000Z' }, created_by: 'avukat', deleted_at: null, ...extra });
  const act = (id: number) => POST(send({ kind: 'events', id: uuid(id), action: 'restore' }));
  const purge = (id: number) => DELETE(send({ kind: 'events', id: uuid(id) }, 'DELETE'));

  it('takvimden ve dosya geçmişinden silinenler çöpe gider, geri gelir, kalıcı silinir', async () => {
    const { tables } = database({ case_timeline_events: [event(60), event(61, { event_type: 'note' })] });
    expect((await DELETE_CALENDAR(send({ source: 'timeline_event', itemId: uuid(60), caseId: OPEN }, 'DELETE'))).status).toBe(200);
    expect((await DELETE_EVENT(send({ caseId: OPEN, eventId: uuid(61) }, 'DELETE'))).status).toBe(200);
    expect((await names('events')).sort()).toEqual(['Kayıt 60', 'Kayıt 61']);
    expect((await act(60)).status).toBe(200);
    expect((await (await GET_TIMELINE(new Request('http://x/api?caseId=' + OPEN))).json()).items.map((item: Row) => item.title)).toEqual(['Kayıt 60']);
    expect((await purge(60)).status).toBe(404);
    expect((await purge(61)).status).toBe(200);
    expect(tables.case_timeline_events.map((row) => row.id)).toEqual([uuid(60)]);
  });

  it('asistan takvim kaydını geri alır ama kalıcı silemez; başka avukatın kaydına kimse dokunamaz', async () => {
    const gone = { deleted_at: ago(1) };
    const { tables } = database({ case_timeline_events: [event(60, gone), event(61, { ...gone, event_type: 'note' }), event(62, { ...gone, case_id: THEIRS })] });
    expect(await names('events')).toEqual(['Kayıt 60', 'Kayıt 61']);
    expect([(await act(62)).status, (await purge(62)).status]).toEqual([404, 404]);
    as('yardimci', 'assistant');
    expect(await list('events')).toMatchObject({ canRestore: true, canPurge: false });
    expect(await names('events')).toEqual(['Kayıt 60', 'Kayıt 62']);
    expect([(await purge(60)).status, (await act(61)).status, (await act(60)).status]).toEqual([403, 404, 200]);
    as('yabanci', 'lawyer', 'baska');
    expect(await names('events')).toEqual([]);
    expect((await act(61)).status).toBe(404);
    expect(tables.case_timeline_events).toHaveLength(3);
  });

  it('görevin kendi hatırlatması buradan geri alınamaz', async () => {
    database({ case_timeline_events: [event(60, { deleted_at: ago(1), metadata: { taskId: uuid(50) } })] });
    expect(await names('events')).toEqual([]);
    expect([(await act(60)).status, (await purge(60)).status]).toEqual([404, 404]);
  });
});

describe('Noblerai çöp kutusu', () => {
  const own = { owner: 'avukat', bureau: 'buro' };
  const talk = (n: number, extra: Row = {}): Row => ({ ...own, id: uuid(n), title: `Sohbet ${n}`, pinned: false, archived: false, updated_at: ago(1), ...extra });
  const ask = async (action: string, thread?: number) => {
    const response = await NOBLERAI(new Request('http://x/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action, ...(thread && { thread: uuid(thread) }) }) }));
    return { status: response.status, body: await response.json() };
  };
  const both = async () => { const { body } = await ask('list'); return [body.threads, body.trash].map((rows: Row[]) => rows.map((row) => row.title)); };
  const full = () => database({
    hai_threads: [talk(70), talk(71), talk(72, { owner: 'ortak' })],
    hai_turns: [{ ...own, id: 's', thread: uuid(70), question: 'soru', answer: 'yanıt' }],
    hai_documents: [{ ...own, id: 'ek', thread: uuid(70), name: 'Belge.pdf', content: 'metin' }],
  });

  it('silinen sohbet çöpe gider, açılamaz, geri alınınca soruları ve ekiyle döner', async () => {
    const { tables } = full();
    expect((await ask('delete', 70)).status).toBe(200);
    expect(await both()).toEqual([['Sohbet 71'], ['Sohbet 70']]);
    expect([(await ask('open', 70)).status, (await ask('delete', 70)).status]).toEqual([404, 404]);
    expect(mocked.attachment).not.toHaveBeenCalled();
    expect((await ask('restore', 70)).status).toBe(200);
    expect(await both()).toEqual([['Sohbet 70', 'Sohbet 71'], []]);
    expect((await ask('open', 70)).body).toMatchObject({ turns: [{ question: 'soru' }], docs: [{ id: 'ek' }] });
    expect(tables.hai_documents).toHaveLength(1);
  });

  it('kalıcı silme sorularını, yanıtlarını ve eklerini de siler; çöpte olmayana ve başkasınınkine dokunmaz', async () => {
    const { tables } = full();
    expect([(await ask('purge', 70)).status, (await ask('purge', 72)).status, (await ask('restore', 72)).status]).toEqual([404, 404, 404]);
    expect((await ask('delete', 72)).status).toBe(404);
    expect(tables.hai_documents.some((row) => row.thread === uuid(72) && row.owner === 'ortak')).toBe(false);
    await ask('delete', 70);
    expect((await ask('purge', 70)).status).toBe(200);
    expect(tables.hai_threads.map((row) => row.id)).toEqual([uuid(71), uuid(72)]);
    expect(tables.hai_turns).toEqual([]);
    expect(tables.hai_documents.filter((row) => row.thread === uuid(70))).toEqual([]);
  });
});

describe('çöpteki müvekkilin daveti', () => {
  it('iki davet listesinde de görünmez, müvekkil geri alınınca döner', async () => {
    const invite = (n: number, extra: Row): Row => ({ id: uuid(n), email: `m${n}@example.com`, target_role: 'client', invited_by: 'avukat', invited_client_id: null, accepted_at: null, created_at: ago(1), ...extra });
    const person = (n: number, extra: Row = {}): Row => ({ id: uuid(n), full_name: `Kişi ${n}`, created_by: 'avukat', profile_id: null, source_invite_id: null, deleted_at: null, ...extra });
    const { tables } = database({
      clients: [person(20, { deleted_at: ago(1) }), person(21), person(22, { deleted_at: ago(1), source_invite_id: uuid(82) })],
      user_invites: [invite(80, { invited_client_id: uuid(20) }), invite(81, { invited_client_id: uuid(21) }), invite(82, {}), invite(83, {})],
    });
    const lists = async () => {
      const page = await (await GET_CLIENTS(new Request('http://x/api'))).json();
      return [page.invites, page.directory.filter((row: Row) => row.type === 'invite'), (await (await GET_ADMIN_INVITES()).json()).invites].map((rows: Row[]) => rows.map((row) => row.email));
    };
    const kept = ['m81@example.com', 'm83@example.com'];
    expect(await lists()).toEqual([kept, kept, kept]);
    for (const row of tables.clients) row.deleted_at = null;
    expect((await lists()).map((rows) => rows.length)).toEqual([4, 4, 4]);
  });
});
