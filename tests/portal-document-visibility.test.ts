import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({ createAdminClient: vi.fn() }));
vi.mock('@/utils/supabase/admin', () => ({ createAdminClient: mocked.createAdminClient }));
vi.mock('@/lib/office/team-access', () => ({ requireInternalOfficeUser: async () => ({ ok: true, userId: 'u', bureauId: 'b', role: 'lawyer' }) }));
vi.mock('@/lib/dashboard/access', () => ({ canAccessCase: async () => true }));
vi.mock('@/lib/dashboard/audit', () => ({ logDashboardAudit: vi.fn() }));
vi.mock('@/lib/portal/audit', () => ({ extractRequestIp: () => null, writePortalAuditEvent: async () => undefined }));
vi.mock('@/lib/portal/access', () => ({
  requirePortalClientAccess: async () => ({ ok: true, context: { userId: 'c', clientId: 'cl', bureauId: 'b' } }),
  resolvePortalCaseAccess: async () => ({ id: CASE }),
  listPortalAccessibleCases: async () => [{ id: CASE, title: 'Dava', status: 'open', updatedAt: '' }],
}));
vi.mock('@/lib/portal/signed-link', () => ({
  createPortalSignedDownloadToken: () => ({ token: 't', expiresAt: '' }),
  verifyPortalSignedDownloadToken: () => ({ valid: true, payload: { userId: 'c', tenantId: 'b', caseId: CASE, documentId: HIDDEN } }),
}));

import { PATCH, POST } from '@/app/api/dashboard/cases/documents/route';
import { GET as listAll } from '@/app/api/portal/documents/route';
import { GET as download } from '@/app/api/portal/documents/download/route';
import { GET as listCase } from '@/app/api/portal/cases/[caseId]/documents/route';
import { GET as signedUrl } from '@/app/api/portal/cases/[caseId]/documents/[documentId]/signed-url/route';
import { GET as timeline } from '@/app/api/portal/cases/[caseId]/timeline/route';
import { GET as caseDetail } from '@/app/api/portal/cases/[caseId]/route';
import { GET as hearings } from '@/app/api/portal/hearings/route';
import { GET as search } from '@/app/api/portal/search/route';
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
      for (const same of ['select', 'is', 'order', 'limit', 'ilike', 'gte', 'lte', 'range']) query[same] = () => query;
      return query;
    },
  };
}

const row = (id: string, name: string, metadata: Row) => ({ id, case_id: CASE, file_name: name, content_base64: 'YQ==', file_size: 1, metadata });
const params = <T extends object>(value: T) => ({ params: Promise.resolve(value) });
const names = async (response: Response, key: string) =>
  ((await response.json()) as Record<string, Array<{ fileName: string }>>)[key]!.map((item) => item.fileName);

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
  it('portalın belge listelerinde ve aramasında çıkmaz, eski belgeler açık kalır', async () => {
    const expected = ['açık.udf', 'eski.pdf'];
    expect(await names(await listCase(new Request('http://x/'), params({ caseId: CASE })), 'items')).toEqual(expected);
    expect(await names(await listAll(new Request('http://x/')), 'items')).toEqual(expected);
    expect(await names(await search(new Request('http://x/?q=belge')), 'documents')).toEqual(expected);
  });

  it('bağlantısı bilinse de indirilemez', async () => {
    expect((await signedUrl(new Request('http://x/'), params({ caseId: CASE, documentId: HIDDEN }))).status).toBe(404);
    expect((await signedUrl(new Request('http://x/'), params({ caseId: CASE, documentId: SHOWN }))).status).toBe(200);
    expect((await download(new Request('http://x/?token=t'))).status).toBe(404);
  });

  it('zaman çizelgesinde adıyla görünmez', async () => {
    const { items } = (await (await timeline(new Request('http://x/'), params({ caseId: CASE }))).json()) as { items: Array<{ id: string }> };
    expect(items.map((item) => item.id)).toEqual(['e1', 'e2']);
  });
});

it('görevler, iç notlar ve elle eklenen kayıtlar müvekkile gitmez', async () => {
  const events: Array<[string, Row]> = [
    ['görev', { taskId: 't', dueAt: '2026-12-25T09:00:00Z' }],
    ['iç not', { isPublicToClient: false }],
    ['elle eklenen Duruşma notu', {}],
    ['haber notu', { origin: 'dashboard_news' }],
    ['açık not', { isPublicToClient: true }],
    ['mesaj', { messageId: 'm' }],
    ['durum', { status: 'open' }],
    ['Duruşma', { eventKind: 'hearing', scheduledAt: '2027-01-05T09:00:00Z' }],
    ['Duruşma hazırlığı görevi', { taskId: 't', scheduledAt: '2027-01-04T09:00:00Z' }],
  ];
  tables.case_timeline_events = events.map(([title, metadata]) => ({
    id: title, case_id: CASE, event_type: 'reminder', title, description: null, metadata, created_at: '2026-12-22',
  }));
  const line = (await (await timeline(new Request('http://x/'), params({ caseId: CASE }))).json()) as { items: Array<{ title: string }> };
  expect(line.items.map((item) => item.title)).toEqual(['açık not', 'mesaj', 'durum', 'Duruşma']);
  const calendar = (await (await hearings(new Request('http://x/'))).json()) as { items: Array<{ title: string }> };
  expect(calendar.items.map((item) => item.title)).toEqual(['Duruşma']);
});

it('dosya ayrıntısı büro özetini ve görevleri göndermez', async () => {
  tables.office_tasks = [{ id: 't', case_id: CASE, title: 'gizli görev', status: 'open' }];
  tables.ai_case_summaries = [{ id: 's', case_id: CASE, summary_text: 'gizli özet' }];
  const response = await caseDetail(new Request('http://x/'), params({ caseId: CASE }));
  expect(response.status).toBe(200);
  expect(await response.text()).not.toContain('gizli');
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
});

it('indirme başlığı Türkçe adı taşır', () => {
  expect(attachmentHeader('Şikâyet (1).udf')).toContain("filename*=UTF-8''%C5%9Eik%C3%A2yet%20%281%29.udf");
});
