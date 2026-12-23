import { createHash } from 'node:crypto';
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFString } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { md5, rc4 } from '@/lib/arac-sihirbazi/engine/crypto';
import { inspect } from '@/lib/arac-sihirbazi/engine/inspect';
import { readMetadata, writeMetadata } from '@/lib/arac-sihirbazi/engine/metadata';
import { unlockPdf } from '@/lib/arac-sihirbazi/engine/unlock';
import { createWorkerHandler, type WorkerResponse } from '@/lib/arac-sihirbazi/worker/protocol';
import { encryptPdf, type EncryptOptions, type Scheme } from './encrypt-fixture';
import { ctx, makeA4, makeEncrypted, makePdf, pageTexts, TURKISH, useNodePdfJs } from './fixtures';

beforeAll(() => useNodePdfJs());

const SCHEMES: Scheme[] = ['rc4-40', 'rc4-128', 'aes-128', 'aes-256-r5', 'aes-256'];
const PASSWORDS = { user: 'acilis-1923', owner: 'yetki-1923' };
const META = { title: 'Dilekçe — ŞĞİ', author: 'Av. (Ayşe) \\ Öztürk' };

async function source() {
  const pdf = await makePdf({ pages: 3, lines: (page) => [`${TURKISH} ${page}`] });
  return (await writeMetadata(pdf, { fields: META }, ctx())).bytes;
}
const locked = async (options: Partial<EncryptOptions> = {}) => encryptPdf(await source(), { scheme: 'aes-256', ...PASSWORDS, ...options });

async function openWithPdfJs(bytes: Uint8Array, password: string) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), password, isEvalSupported: false });
  try {
    const doc = await task.promise;
    const content = await (await doc.getPage(1)).getTextContent();
    return { pages: doc.numPages, text: content.items.map((item) => ('str' in item ? item.str : '')).join(''), info: (await doc.getMetadata()).info as { Title?: string } };
  } finally {
    await task.destroy();
  }
}

describe('temel işlemler', () => {
  it('MD5 ve RC4 bilinen değerlerle aynı', () => {
    for (const text of ['', 'a', 'abc', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'ş'.repeat(100)]) {
      const bytes = new TextEncoder().encode(text);
      expect(Buffer.from(md5(bytes)).toString('hex')).toBe(createHash('md5').update(bytes).digest('hex'));
    }
    const encode = (text: string) => new TextEncoder().encode(text);
    expect(Buffer.from(rc4(encode('Key'), encode('Plaintext'))).toString('hex')).toBe('bbf316e8d940af0ad3');
  });
});

describe('parola kaldır', () => {
  for (const scheme of SCHEMES) {
    for (const objectStreams of [false, true]) {
      it(`${scheme}${objectStreams ? ' + nesne akışı' : ''}: doğru parolayla açılır, metin ve bilgiler korunur`, async () => {
        const input = await locked({ scheme, objectStreams });
        // Örnek dosya gerçekten şifreli ve standarda uygun: bağımsız okuyucu parolayla açıyor.
        expect(await openWithPdfJs(input, PASSWORDS.user)).toMatchObject({ pages: 3, text: `${TURKISH} 1`, info: { Title: META.title } });
        expect(await inspect(input)).toMatchObject({ encrypted: true, pageCount: null });

        for (const password of Object.values(PASSWORDS)) {
          const output = await unlockPdf(input, { password }, ctx());
          expect(output.pageCount).toBe(3);
          expect(await inspect(output.bytes)).toMatchObject({ encrypted: false, pageCount: 3, hasTextLayer: true });
          expect(await pageTexts(output.bytes)).toEqual([1, 2, 3].map((page) => `${TURKISH} ${page}`));
          expect(await readMetadata(output.bytes)).toMatchObject(META);
          expect(Buffer.from(output.bytes).includes('/Encrypt')).toBe(false);
        }
      });
    }

    it(`${scheme}: yanlış parola WRONG_PASSWORD`, async () => {
      const input = await locked({ scheme });
      for (const password of ['yanlis', 'Acilis-1923', 'acilis-1923 ']) {
        await expect(unlockPdf(input, { password }, ctx())).rejects.toMatchObject({ code: 'WRONG_PASSWORD', details: undefined });
      }
    });

    it(`${scheme}: yalnızca kısıtlı belgede (açılış parolası yok) yetki parolası gerekir`, async () => {
      const input = await locked({ scheme, user: '' });
      await expect(unlockPdf(input, { password: 'yanlis' }, ctx())).rejects.toMatchObject({ code: 'WRONG_PASSWORD', details: { restrictedOnly: true } });
      expect((await unlockPdf(input, { password: PASSWORDS.owner }, ctx())).pageCount).toBe(3);
    });
  }

  it('Türkçe harfli parola: AES-256\'da UTF-8, eski belgede programın kullandığı kodlama', async () => {
    const user = 'müvekkilŞifresi-ığ';
    const windows1254 = (value: string) => Uint8Array.from(value, (char) => ({ Ş: 0xde, ı: 0xfd, ğ: 0xf0 })[char] ?? char.charCodeAt(0));
    for (const options of [{ scheme: 'aes-256' }, { scheme: 'aes-128', encoding: windows1254 }, { scheme: 'rc4-128', encoding: 'utf8' }] as const) {
      expect((await unlockPdf(await locked({ user, ...options }), { password: user }, ctx())).pageCount).toBe(3);
    }
  });

  it('şifrelenmemiş bilgi akışı (EncryptMetadata false) bozulmaz', async () => {
    const doc = await PDFDocument.load(await source(), { updateMetadata: false });
    const xmp = '<x:xmpmeta>açık bilgi</x:xmpmeta>';
    doc.catalog.set(PDFName.of('Metadata'), doc.context.register(doc.context.stream(Buffer.from(xmp), { Type: 'Metadata', Subtype: 'XML' })));
    for (const scheme of ['aes-128', 'aes-256'] as const) {
      const input = await encryptPdf(await doc.save(), { scheme, ...PASSWORDS, encryptMetadata: false });
      const output = await PDFDocument.load((await unlockPdf(input, { password: PASSWORDS.user }, ctx())).bytes);
      const stream = output.catalog.lookup(PDFName.of('Metadata')) as PDFRawStream;
      expect(Buffer.from(stream.contents).toString()).toBe(xmp);
    }
  });

  it('iç içe dizgiler de çözülür', async () => {
    const doc = await PDFDocument.load(await makeA4(1));
    doc.catalog.set(PDFName.of('Deneme'), doc.context.obj([{ Ad: PDFString.of('ic (ice) deger'), Bos: PDFHexString.of('') }]));
    const input = await encryptPdf(await doc.save(), { scheme: 'aes-128', ...PASSWORDS });
    const output = await PDFDocument.load((await unlockPdf(input, { password: PASSWORDS.owner }, ctx())).bytes);
    const item = (output.catalog.lookup(PDFName.of('Deneme')) as PDFArray).lookup(0) as PDFDict;
    expect((item.lookup(PDFName.of('Ad')) as PDFHexString).decodeText()).toBe('ic (ice) deger');
    expect((item.lookup(PDFName.of('Bos')) as PDFHexString).asBytes()).toHaveLength(0);
  });

  it('parolasız, sertifikalı ve bozuk şifreli belgede net hata', async () => {
    await expect(unlockPdf(await makeA4(1), { password: 'x' }, ctx())).rejects.toMatchObject({ code: 'INVALID_OPTIONS' });
    await expect(unlockPdf(await locked(), { password: '' }, ctx())).rejects.toMatchObject({ code: 'INVALID_OPTIONS' });
    await expect(unlockPdf(await makeEncrypted(), { password: 'x' }, ctx())).rejects.toMatchObject({ code: 'WRONG_PASSWORD' });
    const certificate = Buffer.from(await locked()).toString('latin1').replace('/Filter /Standard /V 5', '/Filter /Adobe.PS /V 5');
    await expect(unlockPdf(new Uint8Array(Buffer.from(certificate, 'latin1')), { password: 'x' }, ctx())).rejects.toMatchObject({ code: 'UNSUPPORTED_ENCRYPTION' });
  });

  it('parola istek nesnesinden silinir, hataya ve yanıta girmez; girdi değişmez; iptal edilebilir', async () => {
    const input = await locked();
    const copy = new Uint8Array(input);
    const options = { password: PASSWORDS.user };
    await unlockPdf(input, options, ctx());
    expect(options.password).toBe('');
    expect(input).toEqual(copy);

    const posted: WorkerResponse[] = [];
    const handler = createWorkerHandler((message) => posted.push(message));
    handler.onMessage({ id: 1, op: 'unlockPdf', payload: { input }, options: { password: 'gizli-deneme' } });
    await expect.poll(() => posted.some((message) => message.kind === 'error')).toBe(true);
    expect(JSON.stringify(posted)).not.toContain('gizli-deneme');

    const run = ctx();
    run.controller.abort();
    await expect(unlockPdf(input, { password: PASSWORDS.user }, run)).rejects.toMatchObject({ code: 'ABORTED' });
  });
});
