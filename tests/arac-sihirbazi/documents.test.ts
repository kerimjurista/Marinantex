import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DOCUMENT_BUCKET,
  DocumentError,
  documentFileName,
  loadDocument,
  MAX_DOCUMENT_BYTES,
  parseDocumentSource,
  saveBlocker,
  saveDocument,
  suggestDocumentName,
} from '@/lib/arac-sihirbazi/hooks/documents';
import { describeError } from '@/lib/arac-sihirbazi/hooks/errors';
import { messages } from '@/lib/arac-sihirbazi/messages';
import { nobleraiBlocker, offerNobleraiFile, takeNobleraiFile } from '@/lib/arac-sihirbazi/noblerai-handoff';

const CASE = '11111111-1111-4111-8111-111111111111';
const DOC = '22222222-2222-4222-8222-222222222222';
const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'application/pdf' });
const input = { caseId: CASE, fileName: 'a (birleştirilmiş).pdf', blob, mimeType: 'application/pdf' };
const ticket = { documentId: DOC, path: `${CASE}/${DOC}`, token: 'jeton', mimeType: 'application/pdf' };
const row = { id: DOC, fileName: 'a.pdf', mimeType: 'application/pdf' };

type Reply = Response | Error;
const reply = (body: unknown, status = 200) => Response.json(body, { status });

/** Sunucu yanıtlarını sırayla verir; yapılan istekleri "prepare", "finish", "list", "download" olarak kaydeder. */
function server(...replies: Reply[]) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push(init?.method === 'POST' ? (JSON.parse(String(init.body)) as { action: string }).action : url.includes('/download') ? 'download' : 'list');
    const next = replies.shift();
    if (!next) throw new Error('beklenmeyen istek');
    if (next instanceof Error) throw next;
    return next;
  });
  return calls;
}

const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error('hata bekleniyordu');
    },
    (error: unknown) => error as DocumentError,
  );

afterEach(() => vi.unstubAllGlobals());

describe('belgelere kaydetme', () => {
  it('yer ayırır, yükler, tamamlar; tek kayıt açar', async () => {
    const calls = server(reply(ticket), reply({ document: { id: DOC } }));
    const upload = vi.fn(async () => true);
    expect(await saveDocument(input, upload)).toBe(DOC);
    expect(calls).toEqual(['prepare', 'finish']);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload).toHaveBeenCalledWith(ticket.path, 'jeton', expect.any(Blob));
  });

  it('sunucunun gerekçesini taşır ve dosyanın indirilebileceğini söyler', async () => {
    server(reply({ error: 'Büronun belge depolama sınırına ulaşıldı.' }, 413));
    const error = await failure(saveDocument(input, async () => true));
    expect(error).toMatchObject({ code: 'DOC_SAVE_FAILED', reason: 'Büronun belge depolama sınırına ulaşıldı.', pending: null });
    expect(describeError(error)).toBe('Kaydedilemedi, dosyayı indirip sonra ekleyebilirsiniz.');
  });

  it('yükleme başarısızsa kaydı tamamlamaya çalışmaz', async () => {
    const calls = server(reply(ticket));
    expect(await failure(saveDocument(input, async () => false))).toMatchObject({ code: 'DOC_SAVE_FAILED', pending: null });
    expect(calls).toEqual(['prepare']);
  });

  it('son adımda bağlantı koparsa yeniden deneme ikinci kayıt açmaz', async () => {
    server(reply(ticket), new TypeError('ağ'));
    const upload = vi.fn(async () => true);
    const error = await failure(saveDocument(input, upload));
    expect(error.pending).toEqual({ caseId: CASE, fileName: input.fileName, documentId: DOC });

    const retry = server(reply({ document: { id: DOC } }));
    expect(await saveDocument({ ...input, pending: error.pending }, upload)).toBe(DOC);
    expect(retry).toEqual(['finish']);
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it('kayıt aslında tamamlanmışsa (yanıt kaybolmuş) başarı sayılır', async () => {
    const pending = { caseId: CASE, fileName: input.fileName, documentId: DOC };
    const calls = server(reply({ error: 'Bekleyen yükleme bulunamadı.' }, 409), reply({ items: [row] }));
    expect(await saveDocument({ ...input, pending }, async () => true)).toBe(DOC);
    expect(calls).toEqual(['finish', 'list']);
  });

  it('tamamlanamayan ya da başka dosyaya/ada ait yükleme baştan başlar', async () => {
    const pending = { caseId: CASE, fileName: input.fileName, documentId: DOC };
    server(reply({ error: 'Eşleşmiyor.' }, 409), reply({ items: [] }));
    expect(await failure(saveDocument({ ...input, pending }, async () => true))).toMatchObject({ reason: 'Eşleşmiyor.', pending: null });

    const calls = server(reply(ticket), reply({ document: { id: DOC } }));
    await saveDocument({ ...input, fileName: 'baska.pdf', pending }, async () => true);
    expect(calls).toEqual(['prepare', 'finish']);
  });

  it('uygulamanın tek istekli yükleme ucuyla da kaydeder; ucun açıkladığı reddi yinelemez', async () => {
    const bodies: unknown[] = [];
    const answer = (...replies: Response[]) =>
      vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
        bodies.push(init.body);
        return replies.shift()!;
      });
    answer(new Response(null, { status: 500 }), reply({ document: { id: DOC } }));
    expect(await saveDocument(input, async () => true)).toBe(DOC);
    const form = bodies[1] as FormData;
    expect(form.get('caseId')).toBe(CASE);
    expect((form.get('file') as File).name).toBe(input.fileName);
    answer(new Response(null, { status: 500 }), reply({ error: 'Desteklenmeyen dosya formatı.' }, 400));
    expect((await failure(saveDocument(input, async () => true))).reason).toBe('Desteklenmeyen dosya formatı.');
    bodies.length = 0;
    answer(reply({ error: 'Depolama ayarı eksik.' }, 503));
    expect((await failure(saveDocument(input, async () => true))).reason).toBe('Depolama ayarı eksik.');
    expect(bodies).toHaveLength(1);
  });

  it('belge adı: önerilen ad Türkçe kalır, uzantı bir kez eklenir', () => {
    expect(suggestDocumentName('Kira sözleşmesi.pdf', messages.options.merge.outputName)).toBe('Kira sözleşmesi (birleştirilmiş)');
    expect(suggestDocumentName('.pdf', 'bölüm')).toBe('bölüm');
    expect(documentFileName(' dilekçe/ek.PDF ', 'pdf')).toBe('dilekçe ek.pdf');
    expect(documentFileName('dilekçe v1.2', 'pdf')).toBe('dilekçe v1.2.pdf');
    expect(documentFileName('x'.repeat(400), 'pdf').length).toBeLessThanOrEqual(260);
  });

  it('kaydedilemeyen tür ve boyut önceden bildirilir', () => {
    expect(saveBlocker({ extension: 'pdf', size: MAX_DOCUMENT_BYTES })).toBeNull();
    expect(saveBlocker({ extension: 'pdf', size: MAX_DOCUMENT_BYTES + 1 })).toBe('size');
    for (const extension of ['docx', 'xlsx', 'udf']) expect(saveBlocker({ extension, size: 1 })).toBeNull();
    expect(saveBlocker({ extension: 'zip', size: 1 })).toBe('type');
    expect(saveBlocker({ extension: 'txt', size: 1 })).toBe('type');
  });

  it('depolama alanı adı ve boyut sınırı mevcut yükleme koduyla aynı', async () => {
    const file = path.resolve(__dirname, '../../lib/dashboard/document-storage.ts');
    if (!existsSync(file)) return;
    const source = await readFile(file, 'utf8');
    expect(source).toContain(`DOCUMENT_BUCKET = '${DOCUMENT_BUCKET}'`);
    expect(source).toContain('MAX_FILE = 20 * MiB');
  });
});

describe('belgeyi sihirbazda açma', () => {
  const source = { caseId: CASE, documentId: DOC };

  it('adresteki belge bağlantısını doğrular', () => {
    const parse = (query: string) => parseDocumentSource(new URLSearchParams(query));
    expect(parse('')).toBeNull();
    expect(parse(`dosya=${CASE}&belge=${DOC}`)).toEqual(source);
    expect(parse(`belge=${DOC}`)).toBe('invalid');
    expect(parse(`dosya=${CASE}&belge=../../x`)).toBe('invalid');
  });

  it('belgeyi kendi adıyla getirir', async () => {
    const calls = server(reply({ items: [row] }), new Response(blob));
    const file = await loadDocument(source);
    expect([file.name, file.type, file.size]).toEqual(['a.pdf', 'application/pdf', 3]);
    expect(calls).toEqual(['list', 'download']);
  });

  it('yok, yetki yok, alınamıyor ve ağ hatası ayrı kodlardır; hepsinin mesajı vardır', async () => {
    const cases: [string, Reply[]][] = [
      ['DOC_NOT_FOUND', [reply({ items: [] })]],
      ['DOC_FORBIDDEN', [reply({ error: 'x' }, 403)]],
      ['DOC_UNAVAILABLE', [reply({ items: [row] }), new Response('x', { status: 503 })]],
      ['DOC_NETWORK', [new TypeError('ağ')]],
    ];
    for (const [code, replies] of cases) {
      server(...replies);
      const error = await failure(loadDocument(source));
      expect(error.code).toBe(code);
      expect(describeError(error)).not.toBe(messages.errors.fallback);
    }
    expect(describeError({ code: 'DOC_BAD_LINK' })).not.toBe(messages.errors.fallback);
  });
});

describe('Noblerai aktarımı', () => {
  const file = new File([blob], 'a.pdf');

  it('ekran iki kez kurulsa da dosya kaybolmaz, sonra unutulur', () => {
    vi.useFakeTimers();
    try {
      offerNobleraiFile(file);
      expect(takeNobleraiFile()).toBe(file);
      vi.advanceTimersByTime(9_000);
      expect(takeNobleraiFile()).toBe(file);
      vi.advanceTimersByTime(1_000);
      expect(takeNobleraiFile()).toBeUndefined();

      offerNobleraiFile(file);
      vi.advanceTimersByTime(60_000);
      expect(takeNobleraiFile()).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it('Noblerai sınırları önceden bildirilir', () => {
    expect(nobleraiBlocker({ extension: 'pdf', size: 10, pageCount: 60 })).toBeNull();
    expect(nobleraiBlocker({ extension: 'pdf', size: 10, pageCount: 61 })).toBe('pages');
    expect(nobleraiBlocker({ extension: 'txt', size: 10, pageCount: 500 })).toBeNull();
    expect(nobleraiBlocker({ extension: 'pdf', size: 11 * 1024 * 1024, pageCount: 1 })).toBe('size');
    expect(nobleraiBlocker({ extension: 'zip', size: 10, pageCount: null })).toBe('type');
  });
});
