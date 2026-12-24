import { inflateSync } from 'node:zlib';
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFString } from 'pdf-lib';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { inspect } from '@/lib/arac-sihirbazi/engine/inspect';
import { lockPdf } from '@/lib/arac-sihirbazi/engine/lock';
import { readMetadata, writeMetadata } from '@/lib/arac-sihirbazi/engine/metadata';
import { unlockPdf } from '@/lib/arac-sihirbazi/engine/unlock';
import { nobleraiBlocker } from '@/lib/arac-sihirbazi/noblerai-handoff';
import { lockTool } from '@/lib/arac-sihirbazi/tools/parola-ekle';
import type { EngineClient, ReadyFile } from '@/lib/arac-sihirbazi/tools/types';
import { createWorkerHandler, type WorkerResponse } from '@/lib/arac-sihirbazi/worker/protocol';
import { ctx, makeA4, makeEncrypted, makePdf, pageTexts, TURKISH, useNodePdfJs } from './fixtures';

beforeAll(() => useNodePdfJs());

const PASSWORD = 'Dava-1923 dosyası';
const META = { title: 'Dilekçe — ŞĞİ', author: 'Av. (Ayşe) \\ Öztürk' };
const N = (value: string) => PDFName.of(value);
const latin1 = (bytes: Uint8Array) => Buffer.from(bytes).toString('latin1');

async function source(pages = 3) {
  const pdf = await makePdf({ pages, lines: (page) => [`${TURKISH} ${page}`] });
  return (await writeMetadata(pdf, { fields: META }, ctx())).bytes;
}

/** Bağımsız okuyucu: bizim şifre çözme kodumuzu kullanmaz. */
async function openWithPdfJs(bytes: Uint8Array, password?: string) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), password, isEvalSupported: false });
  try {
    const doc = await task.promise;
    const texts: string[] = [];
    for (let page = 1; page <= doc.numPages; page++) {
      const content = await (await doc.getPage(page)).getTextContent();
      texts.push(content.items.map((item) => ('str' in item ? item.str : '')).join(''));
    }
    return { texts, title: ((await doc.getMetadata()).info as { Title?: string }).Title, permissions: await doc.getPermissions() };
  } finally {
    await task.destroy();
  }
}

// Her açılış, standardın gereği yüzlerce özet hesabıdır; yavaş makinede 5 saniye yetmeyebilir.
describe('parola ekle', { timeout: 30_000 }, () => {
  it('başka bir okuyucuda yalnızca doğru parolayla açılır; yazı ve bilgiler aynen durur, kısıtlama yoktur', async () => {
    const output = await lockPdf(await source(), { password: PASSWORD }, ctx());
    expect(output.pageCount).toBe(3);
    const opened = await openWithPdfJs(output.bytes, PASSWORD);
    expect(opened).toMatchObject({ texts: [1, 2, 3].map((page) => `${TURKISH} ${page}`), title: META.title });
    // PermissionFlag: yazdırma 4, değiştirme 8, kopyalama 16.
    if (opened.permissions) expect(Array.from(opened.permissions)).toEqual(expect.arrayContaining([4, 8, 16]));
    for (const wrong of [undefined, '', 'yanlis', PASSWORD.toUpperCase(), `${PASSWORD} `]) {
      await expect(openWithPdfJs(output.bytes, wrong), String(wrong)).rejects.toMatchObject({ name: 'PasswordException' });
    }
    expect(await inspect(output.bytes)).toMatchObject({ encrypted: true, pageCount: null });
  });

  it('dosyada açık yazı, başlık ya da parola kalmaz; her çıktı farklı anahtarla şifrelenir', async () => {
    const doc = await PDFDocument.load(await source(), { updateMetadata: false });
    doc.catalog.set(N('Lang'), PDFString.of('acik-dil-bilgisi'));
    doc.catalog.set(N('Metadata'), doc.context.register(doc.context.stream('<x>acik-ust-veri</x>', { Type: 'Metadata', Subtype: 'XML', Not: PDFString.of('acik-not') })));
    doc.setSubject('acik-konu');
    const input = await doc.save({ useObjectStreams: false });
    expect(latin1(input)).toContain('acik-not');
    const [first, second] = [await lockPdf(input, { password: 'gizli-parola' }, ctx()), await lockPdf(input, { password: 'gizli-parola' }, ctx())];
    for (const secret of ['acik-', 'gizli-parola', PDFHexString.fromText('acik-konu').toString().slice(1, -1)]) expect(latin1(first.bytes)).not.toContain(secret);
    expect(latin1(first.bytes)).toMatch(/^%PDF-1\.7/);
    expect(latin1(first.bytes)).toContain('/AESV3');
    expect(Buffer.from(first.bytes).equals(Buffer.from(second.bytes))).toBe(false);
  });

  it('içindekiler tablosundaki her satır doğru nesneyi gösterir', async () => {
    const { bytes } = await lockPdf(await source(30), { password: PASSWORD }, ctx());
    const file = latin1(bytes);
    const start = Number(/startxref\n(\d+)\n%%EOF$/.exec(file)?.[1]);
    const dict = file.slice(start, file.indexOf('stream\n', start));
    const list = (key: string) => new RegExp(`/${key} \\[ ([\\d ]+) \\]`).exec(dict)![1].split(' ').map(Number);
    const rows = inflateSync(bytes.subarray(start + dict.length + 7, file.indexOf('\nendstream', start)));
    const [widths, index] = [list('W'), list('Index')];
    const seen = new Map<number, number[]>();
    let at = 0;
    for (let i = 0; i < index.length; i += 2) {
      for (let n = index[i]; n < index[i] + index[i + 1]; n++) {
        expect(seen.has(n), String(n)).toBe(false);
        seen.set(n, widths.map((width) => rows.readUIntBE((at += width) - width, width)));
      }
    }
    expect(at).toBe(rows.length);
    expect(Math.max(...seen.keys()) + 1).toBe(Number(/\/Size (\d+)/.exec(dict)?.[1]));
    for (const [number, [type, place]] of seen) {
      if (type === 1) expect(file.startsWith(`${number} 0 obj\n`, place), String(number)).toBe(true);
      if (type === 2) expect(seen.get(place)?.[0], String(number)).toBe(1);
    }
  });

  it('Parola Kaldır ile aynı parola belgeyi eski haline getirir', async () => {
    const doc = await PDFDocument.load(await source(), { updateMetadata: false });
    doc.catalog.set(N('Deneme'), doc.context.obj([{ Ad: PDFString.of('ic (ice) \\\\ deger'), Bos: PDFHexString.of('') }]));
    doc.catalog.set(N('Akis'), doc.context.register(doc.context.stream('', { Bilgi: PDFString.of('akis bilgisi') })));
    const input = await doc.save();
    const copy = new Uint8Array(input);
    const locked = await lockPdf(input, { password: PASSWORD }, ctx());
    expect(input).toEqual(copy);
    const opened = await unlockPdf(locked.bytes, { password: PASSWORD }, ctx());
    expect(await pageTexts(opened.bytes)).toEqual([1, 2, 3].map((page) => `${TURKISH} ${page}`));
    expect(await readMetadata(opened.bytes)).toMatchObject(META);
    const after = await PDFDocument.load(opened.bytes);
    const item = (after.catalog.lookup(N('Deneme')) as PDFArray).lookup(0) as PDFDict;
    expect((item.lookup(N('Ad')) as PDFHexString).decodeText()).toBe('ic (ice) \\ deger');
    expect((item.lookup(N('Bos')) as PDFHexString).asBytes()).toHaveLength(0);
    const stream = after.catalog.lookup(N('Akis')) as PDFRawStream;
    expect(stream.contents).toHaveLength(0);
    expect((stream.dict.lookup(N('Bilgi')) as PDFHexString).decodeText()).toBe('akis bilgisi');
  });

  it('Türkçe harfli, tek harfli ve en uzun parola çalışır', async () => {
    const input = await makeA4(1);
    for (const password of ['müvekkilŞifresi-ığİ', '1', 'a'.repeat(127)]) {
      const { bytes } = await lockPdf(input, { password }, ctx());
      expect((await openWithPdfJs(bytes, password)).texts, password).toHaveLength(1);
      // Apple Önizleme aynı parolayı parçalı harflerle gönderir; iki yazım da açar.
      expect((await openWithPdfJs(bytes, password.normalize('NFD'))).texts, password).toHaveLength(1);
      expect((await unlockPdf(bytes, { password }, ctx())).pageCount).toBe(1);
    }
  });

  it('çok nesneli belge birden çok nesne akışına bölünür; dosya belirgin büyümez', async () => {
    const input = await source(150);
    const { bytes } = await lockPdf(input, { password: PASSWORD }, ctx());
    const { texts } = await openWithPdfJs(bytes, PASSWORD);
    expect(texts).toHaveLength(150);
    expect(texts[149]).toBe(`${TURKISH} 150`);
    expect(bytes.length).toBeLessThan(input.length * 1.25 + 4000);
  });

  it('PDF 2.0 sürümü düşürülmez; şifrelemeyi atlatan akış süzgeci kaldırılır', async () => {
    const doc = await PDFDocument.load(await makeA4(1));
    doc.catalog.set(N('Akis'), doc.context.register(PDFRawStream.of(doc.context.obj({ Filter: 'Crypt', DecodeParms: { Name: 'Identity' } }), Buffer.from('acik-kalmasin'))));
    const input = Buffer.from(await doc.save({ useObjectStreams: false }));
    input.write('%PDF-2.0', 0, 'latin1');
    const { bytes } = await lockPdf(new Uint8Array(input), { password: PASSWORD }, ctx());
    expect(latin1(bytes)).toMatch(/^%PDF-2\.0/);
    expect(latin1(bytes)).not.toContain('acik-kalmasin');
    const after = await PDFDocument.load((await unlockPdf(bytes, { password: PASSWORD }, ctx())).bytes);
    expect(latin1((after.catalog.lookup(N('Akis')) as PDFRawStream).contents)).toBe('acik-kalmasin');
  });

  it('boş ya da çok uzun parolayı, zaten parolalı ve bozuk belgeyi reddeder', async () => {
    const input = await makeA4(1);
    await expect(lockPdf(input, { password: '' }, ctx())).rejects.toMatchObject({ code: 'INVALID_OPTIONS' });
    await expect(lockPdf(input, { password: 'ş'.repeat(64) }, ctx())).rejects.toMatchObject({ code: 'INVALID_OPTIONS', details: { reason: 'passwordLong' } });
    await expect(lockPdf(await makeEncrypted(), { password: 'x' }, ctx())).rejects.toMatchObject({ code: 'ENCRYPTED' });
    await expect(lockPdf(new TextEncoder().encode('merhaba'), { password: 'x' }, ctx())).rejects.toMatchObject({ code: 'NOT_A_PDF' });
  });

  it('parola istek nesnesinden silinir, yanıta ve hataya girmez; iptal edilebilir; ilerleme geri gitmez', async () => {
    const input = await source();
    const options = { password: PASSWORD };
    const seen: number[] = [];
    await lockPdf(input, options, { signal: new AbortController().signal, onProgress: (percent) => seen.push(percent) });
    expect(options.password).toBe('');
    expect(seen.at(-1)).toBe(100);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));

    const posted: WorkerResponse[] = [];
    createWorkerHandler((message) => posted.push(message)).onMessage({ id: 1, op: 'lockPdf', payload: { input: new TextEncoder().encode('x') }, options: { password: 'gizli-deneme' } });
    await expect.poll(() => posted.some((message) => message.kind === 'error')).toBe(true);
    expect(JSON.stringify(posted)).not.toContain('gizli-deneme');

    const run = ctx();
    run.controller.abort();
    await expect(lockPdf(input, { password: PASSWORD }, run)).rejects.toMatchObject({ code: 'ABORTED' });
  });
});

describe('parola ekle: arayüz tarafı', () => {
  type Field = { props: { onInput: (value: string) => void } };
  const Options = lockTool.Options as (props: object) => { props: { children: Field[] } };
  const files = [] as ReadyFile[];
  function type(first: string, second: string) {
    let options = lockTool.initialOptions;
    const fields = () => Options({ options, onChange: (next: typeof options) => (options = next), files, issueId: 'x', issue: null }).props.children;
    fields()[0].props.onInput(first);
    fields()[1].props.onInput(second);
    return options;
  }

  it('iki parola aynı olmadan başlamaz', () => {
    const issue = (first: string, second: string) => lockTool.validate(type(first, second), files);
    expect(issue('', '')).toBe('Bir parola yazın.');
    expect(issue('abc', '')).toBe('Parolayı bir kez daha yazın.');
    expect(issue('abc', 'abC')).toBe('İki parola aynı değil.');
    expect(issue('ş'.repeat(64), 'ş'.repeat(64))).toContain('çok uzun');
    expect(issue('abc', 'abc')).toBeNull();
  });

  it('parola duruma yazılmaz, bir kez kullanılınca ve forget ile silinir; çıktı Noblerai’ye gönderilemez', async () => {
    const options = type('cok-gizli', 'cok-gizli');
    expect(options).toEqual({ edits: 2 });
    const call = vi.fn(async (...args: unknown[]) => (void args, { bytes: new Uint8Array(1), pageCount: 1 }));
    const output = await lockTool.run({ files, inputs: [new Uint8Array(1)], options, client: { call } as unknown as EngineClient, call: {} });
    expect(call.mock.calls[0]).toEqual(['lockPdf', new Uint8Array(1), { password: 'cok-gizli' }, {}]);
    expect(JSON.stringify(output)).not.toContain('cok-gizli');
    expect(nobleraiBlocker({ extension: output.extension, size: 1, pageCount: 1, locked: output.locked })).toBe('locked');
    expect(lockTool.validate(options, files)).toBe('Bir parola yazın.');
    type('baska', 'baska');
    lockTool.forget?.();
    expect(lockTool.validate(options, files)).toBe('Bir parola yazın.');
  });
});
