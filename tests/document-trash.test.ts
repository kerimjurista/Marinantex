import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({
  access: vi.fn(), canAccessCase: vi.fn(), audit: vi.fn(), admin: vi.fn(),
}));
vi.mock('@/lib/office/team-access', () => ({ requireInternalOfficeUser: mocked.access }));
vi.mock('@/lib/dashboard/access', () => ({ canAccessCase: mocked.canAccessCase }));
vi.mock('@/lib/dashboard/audit', () => ({ logDashboardAudit: mocked.audit }));
vi.mock('@/utils/supabase/admin', () => ({ createAdminClient: mocked.admin }));

import { GET as runDaily } from '@/app/api/cron/document-trash/route';
import { DELETE, GET, POST } from '@/app/api/dashboard/cases/documents/trash/route';
import * as appwrite from '@/lib/dashboard/appwrite-documents';
import { daysLeft, purgeDocument, purgeExpired, TRASH_DAYS, type TrashRow } from '@/lib/dashboard/document-trash';
import vercel from '@/vercel.json';

type Row = Record<string, unknown>;
const caseId = '11111111-1111-4111-8111-111111111111';
const otherCase = '99999999-9999-4999-8999-999999999999';
const id = (n: number) => `22222222-2222-4222-8222-${String(n).padStart(12, '0')}`;
const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const external = (n: number) => `appwrite-v1/${caseId}/${id(n)}`;

const doc = (n: number, extra: Row = {}): Row => ({
  id: id(n), case_id: caseId, file_name: `belge-${n}.pdf`, file_size: 10, content_base64: null,
  storage_path: external(n), deleted_at: ago(1), metadata: { pending: false, office: 'office' }, ...extra,
});

/** Süzgeçleri gerçekten uygulayan küçük bir veritabanı; koşullu yazmaların yarış davranışı böyle denenir. */
function database(documents: Row[]) {
  const tables: Record<string, Row[]> = { case_documents: documents, case_timeline_events: [], udf_drafts: [], udf_library: [] };
  const value = (row: Row, column: string) => {
    const [name, key] = column.split('->>');
    if (!key) return row[name] ?? null;
    const inner = (row[name] as Row | null)?.[key];
    return inner === undefined || inner === null ? null : String(inner);
  };
  const removed: string[] = [];
  const bucket = { remove: vi.fn(async (paths: string[]) => { removed.push(...paths); return { error: null as null | object }; }) };
  function from(table: string) {
    const tests: Array<(row: Row) => boolean> = [];
    let change: Row | null = null, deleting = false, max = Infinity;
    const run = () => {
      const hits = tables[table].filter((row) => tests.every((test) => test(row))).slice(0, max);
      if (deleting) tables[table] = tables[table].filter((row) => !hits.includes(row));
      if (change) for (const row of hits) Object.assign(row, change);
      return hits.map((row) => structuredClone(row));
    };
    const where = (test: (row: Row) => boolean) => { tests.push(test); return query; };
    const query = {
      select: () => query,
      insert: async (row: Row) => { tables[table].push(row); return { error: null }; },
      update: (next: Row) => { change = next; return query; },
      delete: () => { deleting = true; return query; },
      eq: (column: string, wanted: unknown) => where((row) => value(row, column) === wanted),
      is: (column: string, wanted: unknown) => where((row) => value(row, column) === wanted),
      not: (column: string, _: string, wanted: unknown) => where((row) => value(row, column) !== wanted),
      lt: (column: string, limit: string) => where((row) => value(row, column) !== null && String(value(row, column)) < limit),
      gt: (column: string, limit: string) => where((row) => value(row, column) !== null && String(value(row, column)) > limit),
      order: () => query,
      limit: (count: number) => { max = count; return query; },
      maybeSingle: async () => ({ data: run()[0] ?? null, error: null }),
      then: (done: (result: object) => unknown) => Promise.resolve({ data: run(), error: null }).then(done),
    };
    return query;
  }
  const admin = { from, storage: { from: () => bucket } };
  mocked.admin.mockReturnValue(admin);
  return { admin: admin as never, tables, bucket, removed, ids: () => tables.case_documents.map((row) => row.id) };
}

const store = { ready: vi.fn(), write: vi.fn(), read: vi.fn(), verify: vi.fn(), retainedBytes: vi.fn(), remove: vi.fn() };
const send = (body: object, method = 'POST') => new Request('http://localhost/api', { method, body: JSON.stringify(body) });
const list = async () => (await GET(new Request('http://localhost/api?caseId=' + caseId))).json();

beforeEach(() => {
  vi.resetAllMocks();
  mocked.access.mockResolvedValue({ ok: true, userId: 'avukat', bureauId: 'office', role: 'lawyer' });
  mocked.canAccessCase.mockResolvedValue(true);
  vi.spyOn(appwrite, 'localDocuments').mockReturnValue(store);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe('Çöp kutusu listesi', () => {
  it('yalnız bu dosyanın süresi dolmamış silinmiş belgelerini gösterir', async () => {
    database([
      doc(1), doc(2, { deleted_at: null }), doc(3, { deleted_at: ago(TRASH_DAYS + 1) }),
      doc(4, { metadata: { pending: true } }), doc(5, { case_id: otherCase }), doc(6, { metadata: {}, storage_path: null }),
    ]);
    const { items, canManage } = await list();
    expect(items.map((item: Row) => item.id)).toEqual([id(1), id(6)]);
    expect(items[0]).toMatchObject({ fileName: 'belge-1.pdf', daysLeft: TRASH_DAYS - 1, purging: false });
    expect(JSON.stringify(items)).not.toContain('appwrite');
    expect(canManage).toBe(true);
  });

  it('kalan günü telefon galerisi gibi geri sayar', () => {
    const now = Date.now();
    const at = (days: number) => daysLeft(new Date(now - days * DAY).toISOString(), now);
    expect([at(0), at(0.5), at(14.5), at(15), at(20)]).toEqual([15, 15, 1, 0, 0]);
  });

  it('yardımcı görür ama geri alamaz ve silemez; dosyaya yetkisi olmayan hiç göremez', async () => {
    const { ids, tables } = database([doc(1)]);
    mocked.access.mockResolvedValue({ ok: true, userId: 'yardimci', bureauId: 'office', role: 'assistant' });
    expect((await list()).canManage).toBe(false);
    expect((await POST(send({ caseId, documentId: id(1) }))).status).toBe(403);
    expect((await DELETE(send({ caseId, documentIds: [id(1)] }, 'DELETE'))).status).toBe(403);
    mocked.access.mockResolvedValue({ ok: true, userId: 'avukat', bureauId: 'office', role: 'lawyer' });
    mocked.canAccessCase.mockResolvedValue(false);
    expect((await GET(new Request('http://localhost/api?caseId=' + caseId))).status).toBe(403);
    expect((await POST(send({ caseId, documentId: id(1) }))).status).toBe(403);
    expect((await DELETE(send({ caseId, documentIds: [id(1)] }, 'DELETE'))).status).toBe(403);
    expect(ids()).toEqual([id(1)]);
    expect(tables.case_documents[0].deleted_at).toBeTruthy();
    expect(store.remove).not.toHaveBeenCalled();
  });
});

describe('Geri alma', () => {
  it('belgeyi önceki hâliyle geri getirir ve geçmişe yazar', async () => {
    const { tables } = database([doc(1, { metadata: { clientVisible: true, office: 'office' } })]);
    expect((await POST(send({ caseId, documentId: id(1) }))).status).toBe(200);
    expect(tables.case_documents[0]).toMatchObject({ deleted_at: null, metadata: { clientVisible: true } });
    expect(tables.case_timeline_events[0]).toMatchObject({ title: 'Belge çöp kutusundan geri alındı', description: 'belge-1.pdf' });
    expect((await list()).items).toEqual([]);
  });

  it('süresi dolan, yarım yüklenen, başka dosyadaki ve silinmekte olan belgeyi geri almaz', async () => {
    const { tables } = database([
      doc(1, { deleted_at: ago(TRASH_DAYS + 1) }), doc(2, { metadata: { pending: true } }),
      doc(3, { case_id: otherCase }), doc(4, { metadata: { purging: true } }),
    ]);
    const statuses = [];
    for (const n of [1, 2, 3, 4]) statuses.push((await POST(send({ caseId, documentId: id(n) }))).status);
    expect(statuses).toEqual([404, 404, 404, 409]);
    expect(tables.case_documents.every((row) => row.deleted_at)).toBe(true);
  });
});

describe('Kalıcı silme', () => {
  it('dosyayı depodan, kaydı veritabanından siler; seçilmeyen ve kullanımdaki belgeye dokunmaz', async () => {
    const { ids, removed, tables } = database([
      doc(1), doc(2, { storage_path: `${caseId}/${id(2)}` }), doc(3, { storage_path: null, content_base64: 'YQ==' }),
      doc(4), doc(5, { deleted_at: null }),
    ]);
    const response = await DELETE(send({ caseId, documentIds: [1, 2, 3, 5].map(id) }, 'DELETE'));
    expect(await response.json()).toEqual({ deleted: 3, failed: 0 });
    expect(ids()).toEqual([id(4), id(5)]);
    expect(store.remove.mock.calls).toEqual([[id(1), 10]]);
    expect(removed).toEqual([`${caseId}/${id(2)}`]);
    expect(tables.case_timeline_events.map((row) => row.title)).toEqual(Array(3).fill('Belge kalıcı olarak silindi'));
  });

  it('depo hata verirse kaydı kaybetmez, silindi demez ve yeniden denenebilir', async () => {
    const { ids, tables } = database([doc(1)]);
    store.remove.mockRejectedValueOnce(new Error());
    const failed = await DELETE(send({ caseId, documentIds: [id(1)] }, 'DELETE'));
    expect(failed.status).toBe(503);
    expect(await failed.json()).toMatchObject({ deleted: 0, failed: 1 });
    expect(ids()).toEqual([id(1)]);
    expect(tables.case_timeline_events).toEqual([]);
    expect((await list()).items[0].purging).toBe(true);
    expect((await DELETE(send({ caseId, documentIds: [id(1)] }, 'DELETE'))).status).toBe(200);
    expect(ids()).toEqual([]);
  });

  it('depo bağlı değilse veya konum uyuşmuyorsa kayda hiç dokunmaz', async () => {
    const { tables, admin } = database([doc(1), doc(2, { storage_path: `${otherCase}/${id(2)}` })]);
    const before = structuredClone(tables.case_documents);
    vi.mocked(appwrite.localDocuments).mockReturnValue(null);
    for (const row of before) expect(await purgeDocument(admin, row as TrashRow, 'avukat')).toBe(false);
    expect(tables.case_documents).toEqual(before);
  });

  it('aynı anda geri alınan belgenin dosyasını silmez', async () => {
    const { tables, admin } = database([doc(1)]);
    const seen = structuredClone(tables.case_documents[0]) as TrashRow;
    await POST(send({ caseId, documentId: id(1) }));
    expect(await purgeDocument(admin, seen, null)).toBe(false);
    expect(store.remove).not.toHaveBeenCalled();
    expect(tables.case_documents[0].deleted_at).toBeNull();
  });
});

describe('Günlük temizlik', () => {
  it('yalnız 15 günü dolanları, yarım kalan silmeleri ve eski yarım yüklemeleri temizler', async () => {
    const { ids, admin, tables } = database([
      doc(1, { deleted_at: ago(15.1) }), doc(2, { deleted_at: ago(14.9) }), doc(3, { deleted_at: null, created_at: ago(400) }),
      doc(4, { metadata: { purging: true } }), doc(5, { deleted_at: ago(20), metadata: { pending: true } }), doc(6, { metadata: { pending: true } }),
    ]);
    expect(await purgeExpired(admin)).toEqual({ purged: 3, failed: 0 });
    expect(ids()).toEqual([id(2), id(3), id(6)]);
    expect(tables.case_timeline_events).toHaveLength(2);
    expect(tables.case_timeline_events[0]).toMatchObject({ created_by: null, title: expect.stringContaining('15 gün') });
  });

  it('biri silinemezse ötekileri siler ve hatayı bildirir', async () => {
    const { ids } = database([doc(1, { deleted_at: ago(16) }), doc(2, { deleted_at: ago(16) })]);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    store.remove.mockRejectedValueOnce(new Error());
    const response = await runDaily(new Request('http://localhost/api/cron/document-trash'));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false });
    expect(ids()).toEqual([id(1)]);
    expect((await runDaily(new Request('http://localhost/api/cron/document-trash'))).status).toBe(200);
    expect(ids()).toEqual([]);
  });

  it('anahtar tanımlıysa anahtarsız çağrıyı reddeder; Vercel zamanlaması doğru adresi çağırır', async () => {
    const { ids } = database([doc(1, { deleted_at: ago(16) })]);
    vi.stubEnv('CRON_SECRET', 'deneme-anahtari');
    expect((await runDaily(new Request('http://localhost/'))).status).toBe(401);
    expect(ids()).toHaveLength(1);
    const allowed = new Request('http://localhost/', { headers: { authorization: 'Bearer deneme-anahtari' } });
    expect((await runDaily(allowed)).status).toBe(200);
    expect(ids()).toHaveLength(0);
    expect(vercel.crons).toContainEqual({ path: '/api/cron/document-trash', schedule: '0 2 * * *' });
  });
});
