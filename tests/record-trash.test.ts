import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({ access: vi.fn(), audit: vi.fn(), admin: vi.fn() }));
vi.mock('@/lib/office/team-access', () => ({ requireInternalOfficeUser: mocked.access }));
vi.mock('@/lib/dashboard/audit', () => ({ logDashboardAudit: mocked.audit }));
vi.mock('@/utils/supabase/admin', () => ({ createAdminClient: mocked.admin }));

import { DELETE, GET, POST } from '@/app/api/dashboard/trash/route';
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
    if (table === 'clients') tables.case_clients = tables.case_clients.filter((row) => !ids.includes(row.client_id));
  };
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
    const where = (test: (row: Row) => boolean) => (tests.push(test), query);
    const query = {
      select: () => query,
      insert: async (row: Row) => (tables[table].push(row), { error: null }),
      update: (next: Row) => ((change = next), query),
      delete: () => ((deleting = true), query),
      eq: (column: string, wanted: unknown) => where((row) => value(row, column) === wanted),
      neq: (column: string, wanted: unknown) => where((row) => value(row, column) !== wanted),
      in: (column: string, wanted: unknown[]) => where((row) => wanted.includes(value(row, column))),
      is: (column: string, wanted: unknown) => where((row) => value(row, column) === wanted),
      not: (column: string, _: string, wanted: unknown) => where((row) => value(row, column) !== wanted),
      contains: (column: string, wanted: string[]) => where((row) => wanted.every((item) => (value(row, column) as string[] | null)?.includes(item))),
      lt: (column: string, limit: string) => where((row) => value(row, column) !== null && String(value(row, column)) < limit),
      gt: (column: string, limit: string) => where((row) => value(row, column) !== null && String(value(row, column)) > limit),
      order: () => query,
      returns: () => query,
      limit: (count: number) => ((max = count), query),
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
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
    expect((await list('cases')).canManage).toBe(false);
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

  it('dilekçe çöpe gider, hazır paragraf doğrudan silinir', async () => {
    const { tables } = database({ udf_library: [row(40), row(41, { kind: 'paragraph' })] });
    await DELETE_LIBRARY(url(40));
    await DELETE_LIBRARY(url(41));
    expect(tables.udf_library.map((item) => item.id)).toEqual([uuid(40)]);
    expect(await trash()).toEqual(['belge 40']);
    expect((await (await GET_LIBRARY(new Request('http://x/api?kind=template'))).json()).items).toEqual([]);
  });

  it('günlük temizlik yalnız süresi dolanı siler', async () => {
    const old = { type: 'doc', trashedAt: ago(TRASH_DAYS + 1) };
    const { admin, tables } = database({ udf_drafts: [row(30, { content: old }), row(31, { content: { type: 'doc', trashedAt: ago(1) } }), row(32)], udf_library: [row(40, { content: old })] });
    expect(await purgeExpiredUdf(admin)).toBe(true);
    expect(tables.udf_drafts.map((item) => item.id)).toEqual([uuid(31), uuid(32)]);
    expect(tables.udf_library).toEqual([]);
  });
});
