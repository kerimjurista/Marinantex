import { createCanvas, loadImage, type Canvas } from '@napi-rs/canvas';
import { degrees, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFString, rgb } from 'pdf-lib';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { levelOrder } from '@/lib/arac-sihirbazi/engine/compress-levels';
import { inspect, type PdfInspection } from '@/lib/arac-sihirbazi/engine/inspect';
import { clearMetadata, readMetadata, writeMetadata } from '@/lib/arac-sihirbazi/engine/metadata';
import { provideOcr, type OcrResult } from '@/lib/arac-sihirbazi/engine/ocr';
import { compressPdf } from '@/lib/arac-sihirbazi/engine/optimize';
import { provideRaster, type RasterCanvas, type RasterHost } from '@/lib/arac-sihirbazi/engine/raster';
import { extractText } from '@/lib/arac-sihirbazi/engine/text';
import { PdfEngineError } from '@/lib/arac-sihirbazi/engine/types';
import { describeError } from '@/lib/arac-sihirbazi/hooks/errors';
import { sizeChange } from '@/lib/arac-sihirbazi/hooks/size-change';
import { changedFields, metadataTool } from '@/lib/arac-sihirbazi/tools/belge-bilgileri';
import { extractTextTool, toTextFile } from '@/lib/arac-sihirbazi/tools/metin-cikar';
import { unlockTool } from '@/lib/arac-sihirbazi/tools/parola-kaldir';
import { compressTool } from '@/lib/arac-sihirbazi/tools/sikistir';
import type { EngineClient, ReadyFile } from '@/lib/arac-sihirbazi/tools/types';
import { A4, ctx, makeA4, makePdf, makeScanned, pageInfo, pageTexts, TURKISH, useNodePdfJs } from './fixtures';

const nodeRaster: RasterHost = {
  createCanvas: (width, height) => createCanvas(width, height) as unknown as RasterCanvas,
  encode: async (canvas, format, quality = 0.92) => {
    const native = canvas as unknown as Canvas;
    return new Uint8Array(format === 'png' ? await native.encode('png') : await native.encode('jpeg', quality * 100));
  },
  decode: () => Promise.reject(new Error('kullanılmıyor')),
  documentOptions: () => ({}),
};

beforeAll(() => {
  useNodePdfJs();
  provideRaster(() => nodeRaster);
});

const N = (value: string) => PDFName.of(value);
const file = (info: Partial<PdfInspection>): ReadyFile => ({
  id: 'a',
  name: 'a.pdf',
  size: 1000,
  file: new File([], 'a.pdf'),
  info: { pageCount: 3, encrypted: false, hasSignature: false, hasTextLayer: true, pageSizes: [], pdfVersion: '1.7', fileSize: 1000, metadata: {}, ...info },
});

/** Dosyada DURAN her şey (hiçbir yerden kullanılmayan nesneler dahil): dizgiler ve çözülmüş akışlar. */
async function everything(bytes: Uint8Array): Promise<string> {
  const { decodePDFRawStream } = await import('pdf-lib');
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const parts: string[] = [];
  const visit = (object: unknown) => {
    if (object instanceof PDFString || object instanceof PDFHexString) parts.push(object.decodeText());
    else if (object instanceof PDFDict) object.values().forEach(visit);
    else if (object instanceof PDFRawStream) {
      visit(object.dict);
      parts.push(Buffer.from(decodePDFRawStream(object).decode()).toString('utf8'));
    }
  };
  for (const [, object] of doc.context.enumerateIndirectObjects()) visit(object);
  return parts.join('\n');
}

/** Info + XMP + sayfa düzeyi XMP + eski sürümden kalan, artık kullanılmayan bilgi taşıyan belge. */
async function withHiddenMetadata() {
  const doc = await PDFDocument.load(await makePdf({ pages: 2, lines: () => [TURKISH] }), { updateMetadata: false });
  doc.setTitle('GIZLI-baslik');
  doc.setAuthor('GIZLI-yazar');
  const xmp = (text: string) => doc.context.register(doc.context.stream(`<x:xmpmeta>${text}</x:xmpmeta>`, { Type: 'Metadata', Subtype: 'XML' }));
  doc.catalog.set(N('Metadata'), xmp('GIZLI-xmp'));
  doc.getPage(0).node.set(N('Metadata'), xmp('GIZLI-sayfa-xmp'));
  doc.getPage(1).node.set(N('PieceInfo'), doc.context.obj({ Program: { Private: PDFString.of('GIZLI-ozel') } }));
  doc.context.register(doc.context.obj({ Author: PDFString.of('GIZLI-eski-yazar') }));
  return doc.save({ useObjectStreams: false });
}

describe('sıkıştır', () => {
  it('Hafif: metin aranabilir kalır, görünüm değişmez, belge bilgileri ve artık nesneler gider, dosya küçülür', async () => {
    const input = await withHiddenMetadata();
    const output = await compressPdf(input, { level: 'hafif' }, ctx());
    expect(await pageTexts(output.bytes)).toEqual([TURKISH, TURKISH]);
    expect(await pageInfo(output.bytes)).toEqual(await pageInfo(input));
    expect(await everything(output.bytes)).not.toContain('GIZLI');
    expect(output.bytes.length).toBeLessThan(input.length);
  });

  it('Hafif: sıkıştırılmamış akış kayıpsız sıkıştırılır', async () => {
    const doc = await PDFDocument.create({ updateMetadata: false });
    const content = '0 0 0 rg 10 10 50 50 re f\n'.repeat(2000);
    doc.addPage(A4).node.set(N('Contents'), doc.context.register(doc.context.stream(content)));
    const input = await doc.save();
    const output = await compressPdf(input, { level: 'hafif' }, ctx());
    expect(output.bytes.length).toBeLessThan(input.length / 10);
    expect(await everything(output.bytes)).toContain(content);
  });

  it('Orta ve Agresif: sayfa ölçüsü ve yönü korunur, metin katmanı gider, Agresif daha küçüktür', async () => {
    const doc = await PDFDocument.load(await makePdf({ pages: 3, lines: () => Array(20).fill(TURKISH) }));
    doc.getPage(1).setRotation(degrees(90));
    doc.getPage(2).setCropBox(50, 100, 300, 400);
    // Sol üstte kırmızı kutu: çıktıda da görünen sayfanın sol üstünde olmalı.
    doc.getPage(0).drawRectangle({ x: 0, y: A4[1] - 60, width: 60, height: 60, color: rgb(1, 0, 0) });
    const input = await doc.save();
    const medium = await compressPdf(input, { level: 'orta' }, ctx());
    const strong = await compressPdf(input, { level: 'agresif' }, ctx());
    for (const { bytes } of [medium, strong]) {
      const pages = await pageInfo(bytes);
      expect(pages.map(({ width, height, rotation }) => [Math.round(width), Math.round(height), rotation])).toEqual([[595, 842, 0], [842, 595, 0], [300, 400, 0]]);
      await expect(extractText(bytes, {}, ctx())).rejects.toMatchObject({ code: 'NO_TEXT_LAYER' });
      expect((await inspect(bytes)).hasTextLayer).toBe(false);
    }
    expect(strong.bytes.length).toBeLessThan(medium.bytes.length);

    const output = await PDFDocument.load(medium.bytes);
    const images = output.context.enumerateIndirectObjects().flatMap(([, object]) => (object instanceof PDFRawStream && object.dict.get(N('Subtype')) === N('Image') ? [object] : []));
    const image = await loadImage(Buffer.from(images[0].contents));
    expect([image.width, image.height]).toEqual([1241, 1754]);
    const canvas = createCanvas(image.width, image.height);
    canvas.getContext('2d').drawImage(image, 0, 0);
    const pixel = (x: number, y: number) => [...canvas.getContext('2d').getImageData(x, y, 1, 1).data.slice(0, 3)];
    expect(pixel(40, 40)[0]).toBeGreaterThan(200);
    expect(pixel(40, 40)[1]).toBeLessThan(60);
    expect(Math.min(...pixel(1200, 40))).toBeGreaterThan(240);
  });

  it('geçersiz seviye reddedilir, iptal çalışır', async () => {
    await expect(compressPdf(await makeA4(1), { level: 'toString' as never }, ctx())).rejects.toMatchObject({ code: 'INVALID_OPTIONS' });
    for (const level of ['hafif', 'orta'] as const) {
      const run = ctx(() => run.controller.abort());
      await expect(compressPdf(await makeA4(20), { level }, run)).rejects.toMatchObject({ code: 'ABORTED' });
    }
  });

  it('Orta ve Agresif onaysız başlamaz; öneri belgeye göre sıralanır', () => {
    const [text, scan] = [[file({})], [file({ hasTextLayer: false })]];
    const { initialOptions, validate } = compressTool;
    expect(validate(initialOptions, text)).toBeNull();
    for (const level of ['orta', 'agresif'] as const) {
      expect(validate({ level, textLossAccepted: false }, text)).toContain('onaylayın');
      expect(validate({ level, textLossAccepted: true }, text)).toBeNull();
    }
    expect(validate(initialOptions, scan)).toContain('onaylayın');
    expect(levelOrder(true)[0]).toBe('hafif');
    expect(levelOrder(false)).toEqual(['orta', 'agresif', 'hafif']);
  });

  it('boyut karşılaştırması: büyüyen ve aynı kalan dosya "küçülmedi" sayılır', () => {
    expect(sizeChange(1000, 580)).toEqual({ smaller: true, percent: '42' });
    expect(sizeChange(1000, 1034)).toEqual({ smaller: false, percent: '3,4' });
    expect(sizeChange(1000, 1000)).toEqual({ smaller: false, percent: null });
    expect(sizeChange(1_000_000, 999_999)).toEqual({ smaller: true, percent: '0,1' });
  });
});

describe('belge bilgileri', () => {
  it('temizle: gizli kopyalar dahil hiçbir belge bilgisi dosyada kalmaz, sayfalar değişmez', async () => {
    const input = await withHiddenMetadata();
    expect(await everything(input)).toContain('GIZLI-eski-yazar');
    const output = await clearMetadata(input, {}, ctx());
    expect(await everything(output.bytes)).not.toContain('GIZLI');
    expect(await readMetadata(output.bytes)).toEqual({});
    expect(await pageTexts(output.bytes)).toEqual([TURKISH, TURKISH]);
  });

  it('düzenle: eski değer XMP\'de de kalmaz, dokunulmayan alan korunur, virgüller bozulmaz', async () => {
    const output = await writeMetadata(await withHiddenMetadata(), { fields: { title: 'Dava dilekçesi — ŞĞİ', keywords: 'kira, tahliye, ihtar' } }, ctx());
    expect(await readMetadata(output.bytes)).toMatchObject({ title: 'Dava dilekçesi — ŞĞİ', author: 'GIZLI-yazar', keywords: 'kira, tahliye, ihtar' });
    const text = await everything(output.bytes);
    expect(text).not.toContain('GIZLI-baslik');
    expect(text).not.toContain('GIZLI-xmp');
  });

  it('bilgi alanı olmayan belgeye yazılabilir; bozuk alan incelemeyi düşürmez', async () => {
    const plain = await PDFDocument.create({ updateMetadata: false });
    plain.addPage(A4);
    const bytes = await plain.save();
    expect((await inspect(bytes)).metadata).toEqual({});
    expect(await readMetadata((await writeMetadata(bytes, { fields: { author: 'Ayşe' } }, ctx())).bytes)).toEqual({ author: 'Ayşe' });
    plain.context.trailerInfo.Info = plain.context.obj({ Title: 5, Author: PDFString.of('Ali') });
    expect((await inspect(await plain.save())).metadata).toEqual({ author: 'Ali' });
  });

  it('form: yalnızca gerçek değişiklik gönderilir; boş bırakmak "", silmek null', () => {
    const current = { title: 'Eski', author: 'Ali' };
    const changes = (fields: Parameters<typeof changedFields>[0]['fields']) => changedFields({ fields, clearAll: false }, current);
    expect(changes({ title: '', author: null })).toEqual({ title: '', author: null });
    expect(changes({ title: 'Eski', subject: '' })).toEqual({});
    expect(changes({ subject: 'Yeni' })).toEqual({ subject: 'Yeni' });
    const files = [file({ metadata: current })];
    expect(metadataTool.validate({ fields: {}, clearAll: false }, files)).toContain('değişiklik');
    expect(metadataTool.validate({ fields: {}, clearAll: true }, files)).toBeNull();
  });
});

describe('metin çıkar', () => {
  const mixed = async () => {
    const doc = await PDFDocument.load(await makePdf({ pages: 1, lines: () => [TURKISH, 'ikinci satır'] }));
    const [scan] = await doc.copyPages(await PDFDocument.load(await makeScanned()), [0]);
    doc.addPage(scan);
    return doc.save();
  };
  function fakeOcr(recognize: () => Promise<OcrResult>) {
    const session = { recognize: vi.fn(recognize), close: vi.fn(async () => {}) };
    const open = vi.fn(async () => session);
    provideOcr(open);
    return { ...session, open };
  }

  it('.txt: UTF-8 BOM, CRLF, Türkçe karakterler bozulmaz', async () => {
    const { text } = await extractText(await mixed(), { pages: [1] }, ctx());
    const bytes = toTextFile(text);
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes)).toBe(`${TURKISH}\r\nikinci satır`);
  });

  it('metni olmayan sayfalar bildirilir; OCR istenmedikçe açılmaz', async () => {
    const ocr = fakeOcr(async () => ({ text: 'x', confidence: 90 }));
    expect(await extractText(await mixed(), {}, ctx())).toMatchObject({ emptyPages: [2], ocrPages: [], text: `${TURKISH}\nikinci satır` });
    await expect(extractText(await makeScanned(), {}, ctx())).rejects.toMatchObject({ code: 'NO_TEXT_LAYER', details: undefined });
    expect(ocr.open).not.toHaveBeenCalled();
  });

  it('OCR yalnızca metni olmayan sayfada çalışır, güveni düşük sayfa işaretlenir, motor kapatılır', async () => {
    const ocr = fakeOcr(async () => ({ text: 'Taranmış mu\u0308vekkil\n\n', confidence: 40 }));
    const result = await extractText(await mixed(), { ocr: true }, ctx());
    expect(result).toMatchObject({ emptyPages: [], ocrPages: [2], unsurePages: [2], pageTexts: [`${TURKISH}\nikinci satır`, 'Taranmış müvekkil'] });
    expect(ocr.recognize).toHaveBeenCalledTimes(1);
    expect(ocr.close).toHaveBeenCalled();
  });

  it('OCR da bulamazsa ayrı mesaj verilir ve yeniden OCR önerilmez; OCR sürerken iptal beklemez', async () => {
    fakeOcr(async () => ({ text: ' \n', confidence: 0 }));
    const error = await extractText(await makeScanned(), { ocr: true }, ctx()).catch((e: PdfEngineError) => e);
    expect(error).toMatchObject({ code: 'NO_TEXT_LAYER', details: { ocr: true } });
    expect(describeError(error as PdfEngineError)).toContain('OCR');
    expect(describeError({ code: 'NO_TEXT_LAYER' })).toBe('Bu belge taranmış görüntüden oluşuyor, içinde metin yok.');
    expect(extractTextTool.recovery?.apply({ pages: '1', ocr: false })).toEqual({ pages: '1', ocr: true });
    expect(extractTextTool.recovery?.apply({ pages: '1', ocr: true })).toBeNull();

    const run = ctx();
    const stuck = fakeOcr(() => {
      setTimeout(() => run.controller.abort(), 10);
      return new Promise(() => {});
    });
    await expect(extractText(await makeScanned(), { ocr: true }, run)).rejects.toMatchObject({ code: 'ABORTED' });
    expect(stuck.close).toHaveBeenCalled();
  });
});

describe('parola kaldır: arayüz tarafı', () => {
  type Field = { props: { onInput: (value: string) => void } };
  const files = [file({ encrypted: true, pageCount: null })];
  const Options = unlockTool.Options as (props: object) => { props: { children: Field[] } };
  function type(value: string) {
    let options = unlockTool.initialOptions;
    const tree = Options({ options, onChange: (next: typeof options) => (options = next), files, issueId: 'x', issue: null });
    tree.props.children[0].props.onInput(value);
    return options;
  }
  const run = (call: (...args: unknown[]) => Promise<unknown>, options = unlockTool.initialOptions) =>
    unlockTool.run({ files, inputs: [new Uint8Array(1)], options, client: { call } as unknown as EngineClient, call: {} });

  it('parola ayarlara (duruma) yazılmaz, bir kez kullanılınca ve forget ile silinir', async () => {
    const options = type('cok-gizli');
    expect(JSON.stringify(options)).not.toContain('cok-gizli');
    expect(unlockTool.validate(options, files)).toBeNull();
    const call = vi.fn(async () => ({ bytes: new Uint8Array(1), pageCount: 1 }));
    await run(call, options);
    expect(call.mock.calls[0]).toMatchObject(['unlockPdf', new Uint8Array(1), { password: 'cok-gizli' }, {}]);
    expect(unlockTool.validate(options, files)).toContain('parolasını');
    type('baska');
    unlockTool.forget?.();
    expect(unlockTool.validate(options, files)).toContain('parolasını');
  });

  it('üçüncü yanlış denemede "Şifreyi doğrulayın" uyarısı; parolasız dosyada başlamaz', async () => {
    const wrong = () => Promise.reject(new PdfEngineError('WRONG_PASSWORD'));
    const shown: string[] = [];
    for (let i = 0; i < 3; i++) shown.push(describeError(await run(wrong).catch((error: PdfEngineError) => error) as PdfEngineError));
    expect(shown[0]).toBe('Parola yanlış. Kontrol edip yeniden deneyin.');
    expect(shown[1]).toBe(shown[0]);
    expect(shown[2]).toContain('Şifreyi doğrulayın');
    expect(describeError({ code: 'WRONG_PASSWORD', details: { restrictedOnly: true, attempts: 5 } })).toContain('yetki parolası');
    expect(unlockTool.validate(unlockTool.initialOptions, [file({})])).toContain('parola yok');
  });
});
