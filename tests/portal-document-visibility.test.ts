import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({ createAdminClient: vi.fn() }));
vi.mock('@/utils/supabase/admin', () => ({ createAdminClient: mocked.createAdminClient }));
vi.mock('@/lib/office/team-access', () => ({ requireInternalOfficeUser: async () => ({ ok: true, userId: 'u', bureauId: 'b', role: 'lawyer' }) }));
vi.mock('@/lib/dashboard/access', () => ({ canAccessCase: async () => true }));
vi.mock('@/lib/dashboard/audit', () => ({ logDashboardAudit: vi.fn() }));
vi.mock('@/lib/portal/access', () => ({
  requirePortalClientAccess: async () => ({ ok: true, context: { userId: 'c', clientId: 'cl', bureauId: 'b' } }),
  findPortalCase: async (_context: unknown, id: string) => (id === CASE ? { id: CASE, title: 'Dava' } : null),
}));
vi.mock('@/lib/security/rate-limit', () => ({ checkDistributedRateLimit: async () => ({ allowed: true }) }));

import { PATCH, POST } from '@/app/api/dashboard/cases/documents/route';
import { POST as sendDocument } from '@/app/api/portal/documents/route';
import { GET as download } from '@/app/api/portal/documents/[documentId]/route';
import { POST as sendMessage } from '@/app/api/portal/messages/route';
import { loadDocuments, loadHearings, loadTimeline } from '@/lib/portal/data.server';
import { bucketOptions, MAX_FILE } from '@/lib/dashboard/document-storage';
import { attachmentHeader } from '@/lib/portal/document-visibility';

const CASE = '11111111-1111-4111-8111-111111111111';
const HIDDEN = '22222222-2222-4222-8222-222222222222';
const SHOWN = '33333333-3333-4333-8333-333333333333';
const OLD = '44444444-4444-4444-8444-444444444444';

type Row = Record<string, unknown>;
let tables: Record<string, Row[]>;

/** Sorguyu bellekteki satırlarda çalıştıran küçük istemci. */
function fakeAdmin() {
  const bucket = {
    upload: async () => ({ error: null }),
    info: async () => ({ data: { size: 1, contentType: 'application/pdf' }, error: null }),
    createSignedUploadUrl: async () => ({ data: { token: 't' }, error: null }),
  };
  return {
    storage: {
      from: () => bucket,
      getBucket: async () => ({ data: { public: false, file_size_limit: MAX_FILE, allowed_mime_types: bucketOptions.allowedMimeTypes } }),
    },
    from(name: string) {
      let rows = tables[name] ?? [];
      let change: Row | null = null;
      const run = () => {
        if (change) rows.forEach((row) => Object.assign(row, change));
        return { data: rows as unknown, error: null };
      };
      const query: Record<string, unknown> = {
        eq: (key: string, value: unknown) => ((rows = rows.filter((row) => row[key] === undefined || row[key] === value)), query),
        in: (key: string, values: unknown[]) => ((rows = rows.filter((row) => values.includes(row[key]))), query),
        not: (key: string, operator: string, value: string | null) => {
          if (operator === 'is' && value === null) return (rows = rows.filter((row) => row[key] != null)), query;
          expect(operator).toBe('cs');
          const [[field, unwanted]] = Object.entries(JSON.parse(value!) as Row) as [[string, unknown]];
          rows = rows.filter((row) => (row[key] as Row)[field] !== unwanted);
          return query;
        },
        insert: (row: Row) => {
          rows = [{ id: 'new', ...row }];
          (tables[name] ??= []).push(rows[0]!);
          return query;
        },
        update: (row: Row) => ((change = row), query),
        maybeSingle: async () => ({ data: (run().data as Row[])[0] ?? null, error: null }),
        single: async () => ({ data: (run().data as Row[])[0] ?? null, error: null }),
        then: (resolve: (value: unknown) => unknown) => resolve(run()),
      };
      for (const same of ['select', 'is', 'order', 'limit', 'ilike', 'gte', 'lte', 'range', 'returns']) query[same] = () => query;
      return query;
    },
  };
}

const row = (id: string, name: string, metadata: Row) => ({ id, case_id: CASE, file_name: name, content_base64: 'YQ==', file_size: 1, metadata });
const params = <T extends object>(value: T) => ({ params: Promise.resolve(value) });
const cases = [{ id: CASE, title: 'Dava', status: 'open' as const, updatedAt: '', fileNo: null }];
const visibleIds = async () => (await loadDocuments(CASE, 'c')).map((item) => item.id);

beforeEach(() => {
  mocked.createAdminClient.mockImplementation(fakeAdmin);
  tables = {
    case_documents: [row(HIDDEN, 'gizli.udf', { clientVisible: false }), row(SHOWN, 'açık.udf', { clientVisible: true }), row(OLD, 'eski.pdf', { extension: 'pdf' })],
    case_timeline_events: [HIDDEN, SHOWN, OLD].map((documentId, index) => ({
      id: `e${index}`, case_id: CASE, event_type: 'document_upload', title: 'Belge', description: String(documentId), metadata: { documentId }, created_at: '2026-12-22',
    })),
  };
});

describe('müvekkile kapalı belge', () => {
  it('belge listesinde çıkmaz, eski belgeler açık kalır', async () => {
    expect((await loadDocuments(CASE, 'c')).map((item) => item.fileName)).toEqual(['açık.udf', 'eski.pdf']);
  });

  it('adresi bilinse de indirilemez', async () => {
    const get = (documentId: string) => download(new Request('http://x/'), params({ documentId }));
    expect((await get(HIDDEN)).status).toBe(404);
    expect((await get(SHOWN)).status).toBe(200);
    tables.case_documents![1]!.case_id = HIDDEN;
    expect((await get(SHOWN)).status).toBe(404);
  });

  it('başka müvekkilin gönderdiği belge görünmez ve indirilmez', async () => {
    Object.assign(tables.case_documents![1]!, { uploaded_by: 'baska', metadata: { clientVisible: true, fromClient: true } });
    expect(await visibleIds()).toEqual([OLD]);
    expect((await download(new Request('http://x/'), params({ documentId: SHOWN }))).status).toBe(404);
  });

  it('gelişmelerde adıyla görünmez', async () => {
    expect((await loadTimeline(CASE, await visibleIds())).map((item) => item.id)).toEqual(['e1', 'e2']);
  });
});

it('görev, iç not, elle eklenen kayıt ve mesaj gelişmelerde görünmez, açık not bir kez görünür', async () => {
  const events: Array<[string, Row]> = [
    ['görev', { taskId: 't', dueAt: '2026-12-25T09:00:00Z' }],
    ['iç not', { isPublicToClient: false, noteId: 'n1' }],
    ['elle eklenen Duruşma notu', {}],
    ['haber notu', { origin: 'dashboard_news' }],
    ['açık not', { isPublicToClient: true, noteId: 'n2' }],
    ['mesaj', { messageId: 'm' }],
    ['durum', { status: 'open' }],
    ['Duruşma', { eventKind: 'hearing', scheduledAt: '2027-01-05T09:00:00Z' }],
    ['Eski duruşma', { eventKind: 'hearing', scheduledAt: '2026-01-05T09:00:00Z' }],
    ['Ertelenen duruşma', { eventKind: 'hearing', scheduledAt: '2027-01-06T09:00:00Z', workflowStatus: 'postponed' }],
    ['Duruşma hazırlığı görevi', { taskId: 't', scheduledAt: '2027-01-04T09:00:00Z' }],
  ];
  tables.case_timeline_events = events.map(([title, metadata]) => ({
    id: title, case_id: CASE, event_type: 'reminder', title, description: null, metadata, created_at: '2026-12-22',
  }));
  tables.case_updates = [
    { id: 'n1', case_id: CASE, message: 'gizli', is_public_to_client: false, date: '2026-12-22' },
    { id: 'n2', case_id: CASE, message: 'paylaşılan', is_public_to_client: true, date: '2026-12-23' },
  ];
  const line = await loadTimeline(CASE, []);
  expect(line.map((item) => item.id)).toEqual(['n2', 'durum', 'Duruşma', 'Eski duruşma', 'Ertelenen duruşma']);
  expect(JSON.stringify(line)).not.toContain('gizli');
  expect((await loadHearings(cases, new Date('2026-12-24T12:00:00Z'))).map((item) => item.title)).toEqual(['Duruşma']);
});

describe('müvekkilin gönderdikleri', () => {
  const send = (name: string, content: string, caseId = CASE) => {
    const form = new FormData();
    form.set('caseId', caseId);
    form.set('file', new File([content], name));
    return sendDocument(new Request('http://x/', { method: 'POST', body: form }));
  };

  it('belge dosyaya müvekkile açık olarak eklenir', async () => {
    expect((await send('dekont.pdf', '%PDF-1.7')).status).toBe(200);
    expect(tables.case_documents!.at(-1)).toMatchObject({ file_name: 'dekont.pdf', uploaded_by: 'c', deleted_at: null, metadata: { clientVisible: true, pending: false } });
    expect(tables.case_timeline_events!.at(-1)).toMatchObject({ title: 'Müvekkil belge gönderdi', event_type: 'document_upload' });
  });

  it('uzantısına uymayan, desteklenmeyen veya başka dosyaya giden belge kaydedilmez', async () => {
    expect((await send('sahte.pdf', '<html>')).status).toBe(400);
    expect((await send('program.exe', 'MZ')).status).toBe(400);
    expect((await send('a.pdf', '%PDF-1.7', HIDDEN)).status).toBe(403);
    expect(tables.case_documents).toHaveLength(3);
  });

  it('mesaj büroyla ortak kayda yazılır, başka dosyaya yazılamaz', async () => {
    const write = (body: Row) => sendMessage(new Request('http://x/', { method: 'POST', body: JSON.stringify(body) }));
    expect((await write({ message: 'Merhaba', caseId: CASE })).status).toBe(200);
    expect(tables.messages).toMatchObject([{ client_id: 'cl', case_id: CASE, sender_user_id: 'c', body: 'Merhaba', metadata: { source: 'portal', bureauId: 'b' } }]);
    expect((await write({ message: 'Merhaba', caseId: HIDDEN })).status).toBe(403);
    expect((await write({ message: '   ' })).status).toBe(400);
    expect(tables.messages).toHaveLength(1);
  });
});

describe('büronun seçimi', () => {
  const upload = (clientVisible?: string) => {
    const form = new FormData();
    form.set('caseId', CASE);
    form.set('file', new File(['a'], 'a.pdf', { type: 'application/pdf' }));
    if (clientVisible) form.set('clientVisible', clientVisible);
    return POST(new Request('http://x/', { method: 'POST', body: form }));
  };
  const saved = () => (tables.case_documents!.at(-1)!.metadata as Row).clientVisible;

  it('yeni belge yalnızca açıkça istenirse müvekkile açılır', async () => {
    expect((await upload()).status).toBe(200);
    expect(saved()).toBe(false);
    await upload('true');
    expect(saved()).toBe(true);
  });

  it('iki adımlı yüklemede de belge kapalı başlar ve tamamlanınca seçim korunur', async () => {
    const send = (data: Row) => POST(new Request('http://x/', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ caseId: CASE, ...data }),
    }));
    for (const clientVisible of [undefined, true]) {
      const file = { fileName: 'a.pdf', mimeType: 'application/pdf', size: 1, clientVisible };
      const { documentId } = (await (await send({ action: 'prepare', ...file })).json()) as { documentId: string };
      expect(saved()).toBe(clientVisible === true);
      expect((await send({ action: 'finish', documentId })).status).toBe(200);
      expect(tables.case_documents!.at(-1)).toMatchObject({ deleted_at: null, metadata: { pending: false, clientVisible: clientVisible === true } });
    }
  });

  it('görünürlük sonradan değişir, öteki bilgiler korunur', async () => {
    const response = await PATCH(new Request('http://x/', { method: 'PATCH', body: JSON.stringify({ caseId: CASE, documentId: OLD, clientVisible: false }) }));
    expect(response.status).toBe(200);
    expect(tables.case_documents![2]!.metadata).toEqual({ extension: 'pdf', clientVisible: false });
  });

  it('belge tarihi görünürlüğü değiştirmeden kaydedilir ve kaldırılır; geçersiz gün ve boş istek reddedilir', async () => {
    const patch = (change: object) => PATCH(new Request('http://x/', { method: 'PATCH', body: JSON.stringify({ caseId: CASE, documentId: OLD, ...change }) }));
    const before = tables.case_documents![2]!.metadata as Row;
    expect((await patch({ documentDate: '2024-03-12' })).status).toBe(200);
    expect(tables.case_documents![2]!.metadata).toEqual({ ...before, documentDate: '2024-03-12' });
    for (const change of [{ documentDate: '2024-02-31' }, { documentDate: '12.03.2024' }, { kind: 'Uydurma' }, { found: { date: 'x', kind: null } }, {}]) expect((await patch(change)).status).toBe(400);
    expect((await patch({ documentDate: null, kind: 'Karar' })).status).toBe(200);
    expect(tables.case_documents![2]!.metadata).toEqual({ ...before, documentDate: null, kind: 'Karar' });
  });
});

it('indirme başlığı Türkçe adı taşır', () => {
  expect(attachmentHeader('Şikâyet (1).udf')).toContain("filename*=UTF-8''%C5%9Eik%C3%A2yet%20%281%29.udf");
});
