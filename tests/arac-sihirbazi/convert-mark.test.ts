import { readFile } from 'node:fs/promises';
import path from 'node:path';
import fontkit from '@pdf-lib/fontkit';
import { createCanvas, loadImage, type Canvas } from '@napi-rs/canvas';
import JSZip from 'jszip';
import { degrees, PDFArray, PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { findUnsupportedCharacters, isSupportedCodePoint } from '@/lib/arac-sihirbazi/engine/charset';
import { provideFonts, UNICODE_BOLD_FONT_PATH, UNICODE_FONT_PATH } from '@/lib/arac-sihirbazi/engine/fonts';
import { applyMatrix, canvasYToPdfY, clampToPage, pdfYToCanvasY, POINTS_PER_MM, previewScale, visibleSize, visibleToRaw } from '@/lib/arac-sihirbazi/engine/geometry';
import { layoutImagePage, type ImagePageOptions } from '@/lib/arac-sihirbazi/engine/image-layout';
import { sniffImage } from '@/lib/arac-sihirbazi/engine/image-type';
import { imagesToPdf, inspectImage } from '@/lib/arac-sihirbazi/engine/images';
import type { PdfInspection } from '@/lib/arac-sihirbazi/engine/inspect';
import { provideRaster, type RasterCanvas, type RasterHost } from '@/lib/arac-sihirbazi/engine/raster';
import { LARGE_OUTPUT_BYTES, planRaster, rasterFileName } from '@/lib/arac-sihirbazi/engine/raster-plan';
import { renderPages } from '@/lib/arac-sihirbazi/engine/render';
import { applyMaskFilter } from '@/lib/arac-sihirbazi/engine/soft-mask';
import { addPageNumbers, addSignatureImage, addTexts, addWatermark, type PageNumberOptions, type WatermarkOptions } from '@/lib/arac-sihirbazi/engine/stamp';
import { cleanStampText, NUMBER_POSITIONS, pageNumberText, placeWatermark, TEXT_ASCENT, TEXT_DESCENT } from '@/lib/arac-sihirbazi/engine/stamp-layout';
import { describeError } from '@/lib/arac-sihirbazi/hooks/errors';
import { watermarkTool } from '@/lib/arac-sihirbazi/tools/filigran';
import { signatureFor, signatureTool } from '@/lib/arac-sihirbazi/tools/imza-ekle';
import { formatToday, textTool } from '@/lib/arac-sihirbazi/tools/metin-ekle';
import { pdfToImageTool, type PdfToImageOptions } from '@/lib/arac-sihirbazi/tools/pdf-gorsel';
import { pageNumbersTool } from '@/lib/arac-sihirbazi/tools/sayfa-numarasi';
import type { ReadyFile } from '@/lib/arac-sihirbazi/tools/types';
import { A4, A4_LANDSCAPE, ctx, LETTER, makeA4, makePdf, pageTexts, TURKISH, useNodePdfJs } from './fixtures';

const PUBLIC = path.resolve(__dirname, '../../public');
const live = new Set<RasterCanvas>();
let peak = 0;
let opened = 0;

/** Node'da tuval: @napi-rs/canvas (pdfjs-dist'in kendi bağımlılığı). Açık tuval sayısını da izler. */
const nodeRaster: RasterHost = {
  createCanvas(width, height) {
    const canvas = createCanvas(width, height) as unknown as RasterCanvas;
    // Bu kütüphane 0 genişliği varsayılan boyuta çevirir; bırakma, atamanın kendisinden izlenir.
    let side = width;
    Object.defineProperty(canvas, 'width', {
      get: () => side,
      set: (value: number) => {
        side = value;
        if (value === 0) live.delete(canvas);
      },
    });
    live.add(canvas);
    opened++;
    peak = Math.max(peak, live.size);
    return canvas;
  },
  encode: async (canvas, format, quality = 0.92) => {
    const native = canvas as unknown as Canvas;
    return new Uint8Array(format === 'png' ? await native.encode('png') : await native.encode('jpeg', quality * 100));
  },
  decode: async (bytes, type) => {
    // @napi-rs/canvas yarım JPEG'de Node sürecini düşürür; tarayıcı ise hata döner. Burada taklit edilir.
    if (type === 'jpg' && !(bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9)) throw new Error('broken');
    const image = await loadImage(Buffer.from(bytes));
    return { width: image.width, height: image.height, source: image, close: () => {} };
  },
  documentOptions: () => ({}),
};

beforeAll(() => {
  useNodePdfJs();
  provideFonts(async (file) => new Uint8Array(await readFile(path.join(PUBLIC, file))));
  provideRaster(() => nodeRaster);
});

/** Metin parçalarının EKRANDA GÖRÜNEN sayfadaki yeri: sol üst orijin, punto; açı 0 = düz okunur. */
async function visibleTexts(bytes: Uint8Array) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: 1 });
    const { items } = await page.getTextContent();
    pages.push({
      width: viewport.width,
      height: viewport.height,
      items: items.flatMap((item) => {
        if (!('str' in item) || !item.str.trim()) return [];
        const [a, b, , , e, f] = pdfjs.Util.transform(viewport.transform, item.transform) as number[];
        return [{ text: item.str, x: e, baseline: f, width: item.width, angle: Math.round((Math.atan2(-b, a) * 180) / Math.PI) + 0 }];
      }),
    });
  }
  await doc.destroy();
  return pages;
}

/** Dikey, yatay, 90/180/270 döndürülmüş ve kaydırılmış CropBox'lı sayfalar. */
async function makeMixed() {
  const doc = await PDFDocument.create();
  doc.addPage(A4);
  doc.addPage(A4_LANDSCAPE);
  for (const angle of [90, 180, 270]) doc.addPage(A4).setRotation(degrees(angle));
  const cropped = doc.addPage(A4);
  cropped.setCropBox(50, 100, 400, 500);
  cropped.setRotation(degrees(90));
  return doc.save();
}

function png(width: number, height: number, paint: (context: ReturnType<Canvas['getContext']>) => void) {
  const canvas = createCanvas(width, height);
  paint(canvas.getContext('2d'));
  return new Uint8Array(canvas.toBuffer('image/png'));
}

const ready = (overrides: Partial<PdfInspection> = {}, id = 'a'): ReadyFile[] => [
  {
    id,
    name: 'a.pdf',
    size: 1,
    info: { pageCount: 2, pageSizes: [{ width: 595, height: 842, rotation: 0 }, { width: 595, height: 842, rotation: 90 }], ...overrides } as PdfInspection,
    file: new File([], 'a.pdf'),
  },
];

describe('koordinat dönüşümü', () => {
  it('pdfY = pageHeight - (canvasY / scale) - boxHeight ve tersi', () => {
    const scale = previewScale(300, 600);
    expect(scale).toBe(0.5);
    expect(canvasYToPdfY(100, scale, 800, 12)).toBe(800 - 200 - 12);
    expect(canvasYToPdfY(0, scale, 800, 12)).toBe(788);
    expect(pdfYToCanvasY(canvasYToPdfY(137, scale, 800, 12), scale, 800, 12)).toBeCloseTo(137, 9);
  });

  it('görünen → ham çevirisi, pdf.js görünümünün tam tersidir (dört yön, kaymış kutu)', async () => {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    for (const rotation of [0, 90, 180, 270]) {
      const source = await PDFDocument.create();
      const added = source.addPage(A4);
      added.setMediaBox(30, -20, 400, 700);
      added.setRotation(degrees(rotation));
      const doc = await pdfjs.getDocument({ data: await source.save(), isEvalSupported: false }).promise;
      const viewport = (await doc.getPage(1)).getViewport({ scale: 1 });
      const frame = { x: 30, y: -20, width: 400, height: 700, rotation };
      const size = visibleSize(frame);
      expect([viewport.width, viewport.height]).toEqual([size.width, size.height]);
      const raw = applyMatrix(visibleToRaw(frame), 25, 60);
      const [x, y] = viewport.convertToViewportPoint(raw.x, raw.y) as [number, number];
      expect(x).toBeCloseTo(25, 6);
      expect(y).toBeCloseTo(size.height - 60, 6);
      await doc.destroy();
    }
  });

  it('kutu sayfa içinde tutulur; sığmayan sol üste yaslanır', () => {
    expect(clampToPage({ left: 580, top: -5 }, { width: 100, height: 20 }, { width: 600, height: 800 })).toEqual({ left: 500, top: 0 });
    expect(clampToPage({ left: 40, top: 40 }, { width: 700, height: 20 }, { width: 600, height: 800 })).toEqual({ left: 0, top: 40 });
  });
});

describe('yazı tipi', () => {
  it('satır ölçüleri ve karakter listesi iki TTF dosyasıyla aynı', async () => {
    for (const file of [UNICODE_FONT_PATH, UNICODE_BOLD_FONT_PATH]) {
      const font = fontkit.create(await readFile(path.join(PUBLIC, file))) as unknown as { ascent: number; descent: number; unitsPerEm: number; characterSet: number[] };
      expect(font.ascent / font.unitsPerEm).toBeCloseTo(TEXT_ASCENT, 9);
      expect(-font.descent / font.unitsPerEm).toBeCloseTo(TEXT_DESCENT, 9);
      const supported = new Set(font.characterSet);
      for (let code = 0x20; code < 0xe000; code++) expect(isSupportedCodePoint(code), code.toString(16)).toBe(supported.has(code));
    }
  });

  it('desteklenmeyen karakter bulunur; ayrık yazılmış Türkçe harf birleştirilir', () => {
    expect(findUnsupportedCharacters(TURKISH)).toEqual([]);
    expect(findUnsupportedCharacters('100 ₺ 😀 ₺')).toEqual(['₺', '😀']);
    expect(cleanStampText('s\u0327ug\u0306\r\nI\u0307\tx\u200b')).toBe('şuğ\nİ    x');
  });
});

describe('filigran', () => {
  const base: WatermarkOptions = {
    content: { kind: 'metin', text: TURKISH, fontSize: 24, bold: false, color: '#ff0000' },
    opacity: 0.3,
    angle: 0,
    position: 'orta',
    layer: 'ust',
    pages: null,
  };

  it('Türkçe metin bozulmadan ve ortada; girdi değişmez', async () => {
    const input = await makeMixed();
    const copy = input.slice();
    const pages = await visibleTexts((await addWatermark([input], base, ctx())).bytes);
    expect(input).toEqual(copy);
    expect(pages).toHaveLength(6);
    for (const { width, height, items } of pages) {
      expect(items.map((item) => item.text).join('')).toBe(TURKISH);
      expect(items[0].angle).toBe(0);
      expect(items[0].x + items[0].width / 2).toBeCloseTo(width / 2, 0);
      expect(Math.abs(items[0].baseline - height / 2)).toBeLessThan(24);
    }
  });

  it('açı ve çapraz konum her sayfada görünen yöne göre', async () => {
    const turned = await visibleTexts((await addWatermark([await makeMixed()], { ...base, angle: 45 }, ctx())).bytes);
    expect(turned.map(({ items }) => items[0].angle)).toEqual([45, 45, 45, 45, 45, 45]);
    const diagonal = await visibleTexts((await addWatermark([await makeMixed()], { ...base, position: 'capraz' }, ctx())).bytes);
    for (const { width, height, items } of diagonal) expect(items[0].angle).toBe(Math.round((Math.atan2(height, width) * 180) / Math.PI));
  });

  it('taşan filigran küçültülür, dokuz konumda da sayfanın içinde kalır', () => {
    const page = { width: 595, height: 842 };
    for (const position of ['ust-sol', 'orta', 'alt-sag', 'capraz'] as const) {
      const place = placeWatermark(page, { width: 2000, height: 80 }, { position, angle: 30 });
      expect(place.scale).toBeLessThan(1);
      const angle = (place.angle * Math.PI) / 180;
      const halfWidth = (place.width * Math.cos(angle) + place.height * Math.sin(angle)) / 2;
      expect(place.centerX - halfWidth).toBeGreaterThanOrEqual(0);
      expect(place.centerX + halfWidth).toBeLessThanOrEqual(page.width);
    }
    const corner = placeWatermark(page, { width: 100, height: 20 }, { position: 'ust-sag', angle: 0 });
    expect([corner.centerX, corner.centerY]).toEqual([595 - 24 - 50, 842 - 24 - 10]);
  });

  it('alt katman içeriğin önüne, üst katman arkasına eklenir; opaklık yazılır; aralık dışı sayfa boş kalır', async () => {
    const firstOps = async (layer: 'ust' | 'alt') => {
      const doc = await PDFDocument.load((await addWatermark([await makeA4(3)], { ...base, layer, pages: [2] }, ctx())).bytes);
      const contents = doc.getPage(1).node.Contents() as PDFArray;
      const texts = await Promise.all(
        Array.from({ length: contents.size() }, async (_, i) => {
          const stream = contents.lookup(i) as unknown as { getContents(): Uint8Array; dict: PDFDict };
          const { decodePDFRawStream } = await import('pdf-lib');
          return new TextDecoder('latin1').decode(decodePDFRawStream(stream as never).decode());
        }),
      );
      return { index: texts.findIndex((text) => text.includes('LexYazi')), count: texts.length, doc };
    };
    const under = await firstOps('alt');
    const over = await firstOps('ust');
    expect(under.index).toBe(0);
    expect(over.index).toBe(over.count - 1);
    const states = over.doc.getPage(1).node.Resources()?.lookup(PDFName.of('ExtGState'), PDFDict);
    expect(states?.toString()).toBeTruthy();
    const state = states?.lookup(states.keys()[0], PDFDict);
    expect(state?.get(PDFName.of('ca'))?.toString()).toBe('0.3');
    expect((await pageTexts((await addWatermark([await makeA4(3)], { ...base, pages: [2] }, ctx())).bytes)).map((text) => text.includes('İstanbul'))).toEqual([false, true, false]);
  });

  it('iki kez damgalanan belgede ilk damga bozulmaz', async () => {
    const once = await addWatermark([await makeA4(1)], { ...base, content: { ...base.content, text: 'ĞÜŞ birinci' } as WatermarkOptions['content'] }, ctx());
    const twice = await addWatermark([once.bytes], { ...base, position: 'ust-orta', content: { ...base.content, text: 'ikinci çöz' } as WatermarkOptions['content'] }, ctx());
    const [text] = await pageTexts(twice.bytes);
    expect(text).toContain('ĞÜŞ birinci');
    expect(text).toContain('ikinci çöz');
  });

  it('geçersiz seçenek ve basılamayan karakter reddedilir; iptal ABORTED', async () => {
    const input = await makeA4(1);
    await expect(addWatermark([input], { ...base, opacity: 0 }, ctx())).rejects.toMatchObject({ code: 'INVALID_OPTIONS' });
    await expect(addWatermark([input], { ...base, content: { ...base.content, text: '5 ₺' } as WatermarkOptions['content'] }, ctx())).rejects.toMatchObject({ code: 'INVALID_OPTIONS', details: { reason: 'glyph' } });
    await expect(addWatermark([input], { ...base, pages: [2] }, ctx())).rejects.toMatchObject({ code: 'INVALID_RANGE' });
    const context = ctx();
    context.controller.abort();
    await expect(addWatermark([input], base, context)).rejects.toMatchObject({ code: 'ABORTED' });
  });
});

describe('sayfa numarası', () => {
  const base: PageNumberOptions = { position: 'alt-orta', start: 1, format: 'sade', skipFirst: false, marginMm: 10, fontSize: 11 };

  it('biçimler, başlangıç ve ilk sayfayı atlama', () => {
    const text = (page: number, extra: Partial<PageNumberOptions>) => pageNumberText(page, 20, { ...base, ...extra });
    expect([text(5, {}), text(5, { format: 'toplam' }), text(5, { format: 'tireli' }), text(5, { format: 'sayfa' })]).toEqual(['5', '5/20', '- 5 -', 'Sayfa 5']);
    expect([text(1, { skipFirst: true }), text(2, { skipFirst: true }), text(20, { skipFirst: true, format: 'toplam' })]).toEqual([null, '1', '19/19']);
    expect(text(20, { start: 7, format: 'toplam' })).toBe('26/26');
  });

  it('yatay, dikey, döndürülmüş ve kırpılmış karışık belgede altı konum da doğru kenarda ve düz', async () => {
    const input = await makeMixed();
    const margin = 10 * POINTS_PER_MM;
    for (const position of NUMBER_POSITIONS) {
      const pages = await visibleTexts((await addPageNumbers(input, { ...base, position }, ctx())).bytes);
      pages.forEach(({ width, height, items }, index) => {
        const [item] = items;
        const where = `${position}, sayfa ${index + 1}`;
        expect(item.text, where).toBe(String(index + 1));
        expect(item.angle, where).toBe(0);
        const x = position.endsWith('sol') ? margin : position.endsWith('sag') ? width - margin - item.width : (width - item.width) / 2;
        const baseline = position.startsWith('ust') ? margin + TEXT_ASCENT * 11 : height - margin - TEXT_DESCENT * 11;
        expect(item.x, where).toBeCloseTo(x, 1);
        expect(item.baseline, where).toBeCloseTo(baseline, 1);
      });
    }
  });
});

describe('metin ve imza yerleştirme', () => {
  it('önizlemede bırakılan metin çıktıda aynı noktada (her yönde, 0,05 puntodan az fark)', async () => {
    const item = { text: 'Dosya No: 2026/15\nĞüşİı', fontSize: 14, bold: true, color: '#1a2b3c', left: 123.5, top: 88.25 };
    const pages = await visibleTexts((await addTexts(await makeMixed(), { items: [{ ...item, page: null }] }, ctx())).bytes);
    for (const { items } of pages) {
      expect(items.map((part) => part.text)).toEqual(['Dosya No: 2026/15', 'Ğüşİı']);
      expect(items[0].x).toBeCloseTo(123.5, 1);
      expect(items[0].baseline).toBeCloseTo(88.25 + TEXT_ASCENT * 14, 1);
      expect(items[1].baseline - items[0].baseline).toBeCloseTo((TEXT_ASCENT + TEXT_DESCENT) * 14, 1);
      expect(items[0].angle).toBe(0);
    }
  });

  it('metin yalnızca kendi sayfasına, birden çok metin birlikte basılır', async () => {
    const common = { fontSize: 12, bold: false, color: '#000000', left: 50, top: 50 };
    const output = await addTexts(await makeA4(3), { items: [{ ...common, text: 'Bir', page: 1 }, { ...common, text: 'Üç', page: 3, bold: true }] }, ctx());
    const texts = await pageTexts(output.bytes);
    expect(texts.map((text) => [text.includes('Bir'), text.includes('Üç')])).toEqual([[true, false], [false, false], [false, true]]);
  });

  it('imza doğru yerde, oranı korunmuş, saydam (piksel ölçümü, döndürülmüş sayfa)', async () => {
    const image = png(200, 100, (context) => {
      context.fillStyle = '#0000ff';
      context.fillRect(0, 0, 100, 100);
    });
    const doc = await PDFDocument.create();
    doc.addPage(A4).setRotation(degrees(90));
    const signed = await addSignatureImage([await doc.save(), image], { page: 1, width: 200, left: 300, top: 150 }, ctx());
    const result = await renderPages(signed.bytes, { dpi: 72, format: 'png' }, ctx());
    const rendered = await loadImage(Buffer.from(result.bytes));
    const canvas = createCanvas(rendered.width, rendered.height);
    canvas.getContext('2d').drawImage(rendered, 0, 0);
    const at = (x: number, y: number) => [...canvas.getContext('2d').getImageData(x, y, 1, 1).data.slice(0, 3)];
    expect([rendered.width, rendered.height]).toEqual([842, 596]);
    expect(at(303, 153)).toEqual([0, 0, 255]);
    expect(at(396, 246)).toEqual([0, 0, 255]);
    expect(at(404, 200)).toEqual([255, 255, 255]);
    expect(at(297, 200)).toEqual([255, 255, 255]);
    expect(at(350, 254)).toEqual([255, 255, 255]);
  });
});

describe('görsel → PDF', () => {
  const options: ImagePageOptions = { pageSize: 'a4', orientation: 'otomatik', fit: 'sigdir', marginMm: 0 };

  it('tür ilk baytlardan anlaşılır; HEIC ayrı mesaj alır', () => {
    const head = (text: string, from = 0) => {
      const bytes = new Uint8Array(32);
      bytes.set(new TextEncoder().encode(text), from);
      return bytes;
    };
    expect(sniffImage(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, ...new Array(12).fill(0)))).toBe('jpg');
    expect(sniffImage(head('RIFF0000WEBPVP8 '))).toBe('webp');
    expect(sniffImage(head('ftypheic', 4))).toBe('heic');
    expect(sniffImage(head('ftypmsf1....hevc', 4))).toBe('heic');
    expect(sniffImage(head('ftypavif....mif1', 4))).toBeNull();
    expect(sniffImage(head('%PDF-1.7'))).toBeNull();
    expect(describeError({ code: 'UNSUPPORTED_IMAGE', details: { reason: 'heic' } })).toBe('HEIC desteği yok, lütfen JPG veya PNG olarak kaydedin.');
  });

  it('sayfa düzeni: sığdır, doldur, yön, kenar boşluğu, kendi boyutu', () => {
    const image = { width: 1000, height: 500 };
    const fit = layoutImagePage(image, options);
    expect(fit.page).toEqual({ width: 841.89, height: 595.28 });
    expect(fit.image.width).toBeCloseTo(841.89, 6);
    expect(fit.image.width / fit.image.height).toBeCloseTo(2, 9);
    const fill = layoutImagePage(image, { ...options, fit: 'doldur', orientation: 'dikey', marginMm: 10 });
    expect(fill.page).toEqual({ width: 595.28, height: 841.89 });
    expect(fill.image.height).toBeCloseTo(fill.area.height, 6);
    expect(fill.image.x + fill.image.width / 2).toBeCloseTo(595.28 / 2, 6);
    const own = layoutImagePage(image, { ...options, pageSize: 'gorsel', marginMm: 10 });
    expect(own.page.width).toBeCloseTo(750 + 20 * POINTS_PER_MM, 6);
    expect(layoutImagePage({ width: 40000, height: 100 }, { ...options, pageSize: 'gorsel' }).page.width).toBe(14400);
  });

  it('PNG, JPG ve WebP sırayla sayfa olur; bozuk ve tanınmayan dosya reddedilir', async () => {
    const paint = (color: string) => (context: ReturnType<Canvas['getContext']>) => {
      context.fillStyle = color;
      context.fillRect(0, 0, 60, 90);
    };
    const canvas = createCanvas(90, 60);
    paint('#00ff00')(canvas.getContext('2d'));
    const inputs = [png(60, 90, paint('#ff0000')), new Uint8Array(await canvas.encode('jpeg', 95)), new Uint8Array(await canvas.encode('webp', 95))];
    const output = await imagesToPdf(inputs, options, ctx());
    const doc = await PDFDocument.load(output.bytes);
    expect(doc.getPages().map((page) => page.getWidth() > page.getHeight())).toEqual([false, true, true]);
    await expect(imagesToPdf([new Uint8Array(64)], options, ctx())).rejects.toMatchObject({ code: 'UNSUPPORTED_IMAGE' });
    await expect(imagesToPdf([inputs[1].slice(0, 40)], options, ctx())).rejects.toMatchObject({ code: 'UNSUPPORTED_IMAGE', details: { reason: 'broken' } });
    expect(await inspectImage(png(40, 40, () => {}))).toEqual({ type: 'png', width: 40, height: 40, transparent: true });
    expect((await inspectImage(inputs[0])).transparent).toBe(false);
  });
});

describe('PDF → görsel', () => {
  it('tek sayfa düz dosya, çok sayfa zip; en fazla 3 tuval açık ve hepsi bırakılır', async () => {
    const input = await makePdf({ pages: 7, size: LETTER });
    const single = await renderPages(input, { pages: [4], dpi: 150, format: 'png' }, ctx());
    expect(single).toMatchObject({ kind: 'png', pageCount: 1 });
    const image = await loadImage(Buffer.from(single.bytes));
    expect([image.width, image.height]).toEqual([1275, 1650]);

    live.clear();
    peak = 0;
    opened = 0;
    const progress: number[] = [];
    const many = await renderPages(input, { dpi: 72, format: 'jpg' }, ctx((p) => progress.push(p)));
    const zip = await JSZip.loadAsync(many.bytes);
    expect(many).toMatchObject({ kind: 'zip', pageCount: 7 });
    expect(Object.keys(zip.files)).toEqual([1, 2, 3, 4, 5, 6, 7].map((n) => `sayfa-0${n}.jpg`));
    expect(sniffImage(await zip.files['sayfa-07.jpg'].async('uint8array'))).toBe('jpg');
    expect([opened, live.size]).toEqual([7, 0]);
    expect(peak).toBe(3);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
  });

  it('iptal, aralık dışı sayfa ve desteklenmeyen tarayıcı', async () => {
    const input = await makeA4(6);
    const context = ctx((p) => p >= 10 && context.controller.abort());
    await expect(renderPages(input, { dpi: 72, format: 'png' }, context)).rejects.toMatchObject({ code: 'ABORTED' });
    await expect(renderPages(input, { pages: [9], dpi: 72, format: 'png' }, ctx())).rejects.toMatchObject({ code: 'INVALID_RANGE' });
    provideRaster(() => null);
    try {
      await expect(renderPages(input, { dpi: 72, format: 'png' }, ctx())).rejects.toMatchObject({ code: 'UNSUPPORTED_BROWSER' });
    } finally {
      provideRaster(() => nodeRaster);
    }
  });

  it('çizim için gereken dosya alınamazsa eksik sayfa yerine hata verir', async () => {
    provideRaster(() => ({
      ...nodeRaster,
      documentOptions: (onMissing) => {
        onMissing();
        return {};
      },
    }));
    try {
      await expect(renderPages(await makeA4(1), { dpi: 72, format: 'png' }, ctx())).rejects.toMatchObject({ code: 'RESOURCE_UNAVAILABLE' });
    } finally {
      provideRaster(() => nodeRaster);
    }
  });

  it('boyut tahmini işlemden önce uyarır; ayar değişince onay düşer; dev sayfa engellenir', () => {
    const page = { width: 595, height: 842, rotation: 0 };
    const files = (pageCount: number, size = page, hasTextLayer = true) => ready({ pageCount, hasTextLayer, pageSizes: Array.from({ length: pageCount }, () => size) });
    const options: PdfToImageOptions = { format: 'png', dpi: 300, pages: '', confirmedBytes: null };
    const plan = planRaster(files(400)[0].info, Array.from({ length: 400 }, (_, i) => i + 1), 300, 'png');
    expect(plan.estimatedBytes).toBeGreaterThan(LARGE_OUTPUT_BYTES);
    expect(pdfToImageTool.validate(options, files(400))).toContain('onaylayın');
    expect(pdfToImageTool.validate({ ...options, confirmedBytes: plan.estimatedBytes }, files(400))).toBeNull();
    expect(pdfToImageTool.validate({ ...options, format: 'jpg', pages: '1-399', confirmedBytes: plan.estimatedBytes }, files(400))).toContain('onaylayın');
    expect(pdfToImageTool.validate(options, files(100))).toBeNull();
    // Aynı sayfa sayısında taranmış belge çok daha büyük çıkar.
    expect(pdfToImageTool.validate(options, files(100, page, false))).toContain('onaylayın');
    expect(pdfToImageTool.validate(options, files(1, { width: 9000, height: 9000, rotation: 0 }))).toContain('çok büyük');
    expect(rasterFileName(7, 120, 'png')).toBe('sayfa-007.png');
  });

  it('parlaklık maskesi alfa kanalına çevrilir', () => {
    const data = new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255]);
    applyMaskFilter(data, 'luminosity', null);
    expect([data[3], data[7], data[11]]).toEqual([255, 0, 77]);
    const alpha = new Uint8ClampedArray([9, 9, 9, 40]);
    applyMaskFilter(alpha, 'alpha', Array.from({ length: 256 }, (_, i) => 255 - i));
    expect([...alpha]).toEqual([0, 0, 0, 215]);
  });
});

describe('araç doğrulamaları', () => {
  it('filigran, sayfa numarası, metin ve imza eksik ayarla başlamaz', () => {
    const files = ready();
    expect(watermarkTool.validate(watermarkTool.initialOptions, files)).toBeNull();
    expect(watermarkTool.validate({ ...watermarkTool.initialOptions, text: '  ' }, files)).toContain('metni yazın');
    expect(watermarkTool.validate({ ...watermarkTool.initialOptions, text: '5 ₺' }, files)).toContain('₺');
    expect(watermarkTool.validate({ ...watermarkTool.initialOptions, kind: 'gorsel' }, files)).toContain('PNG');
    expect(watermarkTool.validate({ ...watermarkTool.initialOptions, scope: 'aralik', pages: '9' }, files)).toContain('2 sayfa');
    expect(pageNumbersTool.validate({ ...pageNumbersTool.initialOptions, start: 'x' }, files)).toContain('Başlangıç');
    expect(pageNumbersTool.validate({ ...pageNumbersTool.initialOptions, skipFirst: true }, ready({ pageCount: 1 }))).toContain('tek sayfa');
    expect(textTool.validate(textTool.initialOptions, files)).toContain('metni yazın');
    expect(signatureTool.validate(signatureTool.initialOptions, files)).toContain('PNG');
    expect(formatToday(new Date(2026, 11, 2))).toBe('02.12.2026');
  });

  it('imza son sayfanın sağ altından başlar; başka dosyada yeniden kurulur', () => {
    const first = signatureFor(signatureTool.initialOptions, ready());
    expect(first).toMatchObject({ page: 2, width: 160, left: 842 - 160 - 56 });
    const moved = { ...first, left: 10, top: 10 };
    expect(signatureFor(moved, ready())).toBe(moved);
    expect(signatureFor(moved, ready({ pageCount: 1 }, 'b'))).toMatchObject({ page: 1, left: 595 - 160 - 56 });
  });
});
