import JSZip from 'jszip';
import { degrees, PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, rgb } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { extractPages, mergePdfs, organizePages, removePages, splitPdfForDownload } from '@/lib/arac-sihirbazi/engine/pages';
import { zipFiles } from '@/lib/arac-sihirbazi/engine/archive';
import { partFileName, planSplit } from '@/lib/arac-sihirbazi/engine/split-plan';
import type { PdfInspection } from '@/lib/arac-sihirbazi/engine/inspect';
import { messages } from '@/lib/arac-sihirbazi/messages';
import {
  emptyOrganize,
  isUnchanged,
  movePage,
  organizeFor,
  removePage,
  rotateAll,
  rotatePage,
  undo,
  UNDO_LIMIT,
} from '@/lib/arac-sihirbazi/tools/organize-state';
import { planFor, splitTool, type SplitToolOptions } from '@/lib/arac-sihirbazi/tools/pdf-bol';
import { organizeTool } from '@/lib/arac-sihirbazi/tools/sayfa-duzenle';
import { removeTool } from '@/lib/arac-sihirbazi/tools/sayfa-sil';
import type { ReadyFile } from '@/lib/arac-sihirbazi/tools/types';
import { gridTarget } from '@/lib/arac-sihirbazi/ui/page-canvas';
import { A4, A4_LANDSCAPE, ctx, LETTER, makeA4, makeLarge, makePdf, pageInfo, pageTexts } from './fixtures';

const ready = (pageCount: number, id = 'a'): ReadyFile[] => [
  { id, name: 'a.pdf', size: 1, info: { pageCount } as PdfInspection, file: new File([], 'a.pdf') },
];

describe('PDF Böl: zip çıktısı', () => {
  it('50 sayfa "her 10 sayfada" -> bolum-01…05.pdf içeren zip, sayfalar doğru', async () => {
    const progress: number[] = [];
    const result = await splitPdfForDownload(await makeLarge(), { mode: 'everyN', n: 10 }, ctx((p) => progress.push(p)));
    expect(result).toMatchObject({ kind: 'zip', parts: 5, pageCount: 50 });
    const zip = await JSZip.loadAsync(result.bytes, { checkCRC32: true });
    expect(Object.keys(zip.files)).toEqual(['bolum-01.pdf', 'bolum-02.pdf', 'bolum-03.pdf', 'bolum-04.pdf', 'bolum-05.pdf']);
    const third = await pageTexts(await zip.files['bolum-03.pdf'].async('uint8array'));
    expect([third.length, third[0], third[9]]).toEqual([10, 'Sayfa 21', 'Sayfa 30']);
    expect(progress.at(-1)).toBe(100);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
  });

  it('tek parça çıkarsa zip değil doğrudan PDF', async () => {
    const result = await splitPdfForDownload(await makeA4(5), { mode: 'ranges', ranges: '2-3' }, ctx());
    expect(result).toMatchObject({ kind: 'pdf', parts: 1, pageCount: 2 });
    expect(await pageTexts(result.bytes)).toEqual(['Sayfa 2', 'Sayfa 3']);
  });

  it('dosya numarası toplam sayıya göre sıfırla doldurulur', () => {
    expect(partFileName(0, 5)).toBe('bolum-01.pdf');
    expect(partFileName(8, 250)).toBe('bolum-009.pdf');
  });

  it('çakışan aralıkların toplamı sayfa sınırını aşamaz', () => {
    expect(planSplit(10, { mode: 'ranges', ranges: '1-5, 3-8' }).map((group) => group.length)).toEqual([5, 6]);
    expect(() => planSplit(600, { mode: 'ranges', ranges: '1-, 1-' })).toThrow(/TOO_MANY_PAGES/);
  });

  it('bölme ve zip sırasında iptal ABORTED döner', async () => {
    const splitting = ctx((p) => {
      if (p > 20) splitting.controller.abort();
    });
    await expect(splitPdfForDownload(await makeLarge(), { mode: 'single' }, splitting)).rejects.toMatchObject({ code: 'ABORTED' });
    const zipping = ctx((p) => {
      if (p > 0) zipping.controller.abort();
    });
    const entries = Array.from({ length: 40 }, (_, index) => ({ name: `${index}.pdf`, bytes: new Uint8Array(50_000) }));
    await expect(zipFiles(entries, zipping)).rejects.toMatchObject({ code: 'ABORTED' });
  });
});

describe('PDF Böl: seçenekler', () => {
  const options = (patch: Partial<SplitToolOptions>): SplitToolOptions => ({ ...splitTool.initialOptions, ...patch });

  it('200 ve üzeri parça onay ister; ayar değişince onay düşer', () => {
    expect(splitTool.validate(options({ mode: 'single' }), ready(199))).toBeNull();
    expect(splitTool.validate(options({ mode: 'single' }), ready(200))).toBe(messages.options.split.manyPartsNeeded);
    expect(splitTool.validate(options({ mode: 'single', confirmedParts: 200 }), ready(200))).toBeNull();
    expect(splitTool.validate(options({ mode: 'single', confirmedParts: 200 }), ready(300))).toBe(messages.options.split.manyPartsNeeded);
  });

  it('geçersiz sayı, geçersiz aralık ve bölmeyen ayar engellenir', () => {
    for (const every of ['', '0', '-3', '2,5', 'on']) {
      expect(splitTool.validate(options({ mode: 'everyN', every }), ready(50)), every).toBe(messages.options.split.everyInvalid);
    }
    expect(splitTool.validate(options({ mode: 'everyN', every: '50' }), ready(50))).toBe(messages.options.split.notSplit);
    expect(splitTool.validate(options({ ranges: '9-3' }), ready(50))).toBe(messages.errors.INVALID_RANGE.reversed);
    expect(planFor(options({ mode: 'everyN', every: '10' }), ready(50)).groups).toHaveLength(5);
  });
});

describe('Birleştir: A4’e ölçekle', () => {
  it('kapalıyken boyutlar korunur; açıkken her sayfa kendi yönünde A4 olur ve metin metin kalır', async () => {
    const inputs = [await makeA4(1), await makePdf({ pages: 1, size: LETTER }), await makePdf({ pages: 1, size: [1200, 800] })];
    const plain = await pageInfo((await mergePdfs(inputs, {}, ctx())).bytes);
    expect(plain.map((p) => Math.round(p.width))).toEqual([595, 612, 1200]);
    const scaled = await mergePdfs(inputs, { scaleToA4: true }, ctx());
    const sizes = await pageInfo(scaled.bytes);
    expect(sizes.map((p) => [Math.round(p.width), Math.round(p.height)])).toEqual([
      [595, 842],
      [595, 842],
      [842, 595],
    ]);
    expect(await pageTexts(scaled.bytes)).toEqual(['Sayfa 1', 'Sayfa 1', 'Sayfa 1']);
  });

  it('oran korunur, sayfa ortalanır; kırpma kutusu, dönüş ve notlar birlikte taşınır', async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([400, 400]);
    page.drawRectangle({ x: 100, y: 100, width: 200, height: 200, color: rgb(1, 0, 0) });
    page.setCropBox(100, 100, 200, 200);
    page.setRotation(degrees(90));
    const link = doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [100, 100, 200, 200], Border: [0, 0, 0] });
    page.node.set(PDFName.of('Annots'), doc.context.obj([doc.context.register(link)]));
    const merged = await mergePdfs([await doc.save(), await makeA4(1)], { scaleToA4: true }, ctx());
    const out = await PDFDocument.load(merged.bytes);
    const first = out.getPage(0);
    expect(first.getRotation().angle).toBe(90);
    expect(first.getMediaBox()).toMatchObject({ x: 0, y: 0, width: A4[0], height: A4[1] });
    expect(first.getCropBox()).toMatchObject({ x: 0, y: 0, width: A4[0], height: A4[1] });
    // 200 pt'lik kare 595,28 pt'ye büyür ve dikeyde ortalanır; bağlantı karenin sol alt çeyreğidir.
    const rect = (first.node.Annots() as PDFArray).lookup(0, PDFDict).lookup(PDFName.of('Rect'), PDFArray);
    const values = [0, 1, 2, 3].map((i) => rect.lookup(i, PDFNumber).asNumber());
    const bottom = (A4[1] - A4[0]) / 2;
    [0, bottom, A4[0] / 2, bottom + A4[0] / 2].forEach((expected, i) => expect(values[i]).toBeCloseTo(expected, 1));
  });

  it('içeriği olmayan boş sayfa da A4 olur', async () => {
    const doc = await PDFDocument.create();
    doc.addPage(LETTER);
    const merged = await mergePdfs([await doc.save(), await makePdf({ pages: 1, size: A4_LANDSCAPE })], { scaleToA4: true }, ctx());
    expect((await pageInfo(merged.bytes)).map((p) => Math.round(p.width))).toEqual([595, 842]);
  });
});

describe('Sayfa Sil', () => {
  it('tüm sayfalar seçiliyken kilitli, biri kalınca açık', () => {
    expect(removeTool.validate({ pages: '1-' }, ready(3))).toBe(messages.options.remove.allSelected);
    expect(removeTool.validate({ pages: '1-2' }, ready(3))).toBeNull();
    expect(removeTool.validate({ pages: '1' }, ready(1))).toBe(messages.options.remove.allSelected);
  });
});

describe('Sayfa Düzenle: durum', () => {
  const start = () => organizeFor(emptyOrganize, ready(4));
  const order = (state: ReturnType<typeof start>) => state.items.map((item) => item.page);

  it('taşı, döndür, sil ve geri al', () => {
    let state = movePage(start(), 4, 0);
    expect(order(state)).toEqual([4, 1, 2, 3]);
    state = rotatePage(rotatePage(state, 1), 1);
    expect(state.items[1]).toEqual({ page: 1, rotate: 180 });
    state = removePage(state, 2);
    expect(order(state)).toEqual([4, 1, 3]);
    state = rotateAll(state);
    expect(state.items.map((item) => item.rotate)).toEqual([90, 270, 90]);
    for (let i = 0; i < 5; i++) state = undo(state);
    expect(isUnchanged(state, 4)).toBe(true);
    expect(undo(state)).toBe(state);
  });

  it('en az son 10 adım geri alınır; geçmiş sınırlıdır', () => {
    let state = start();
    for (let i = 0; i < 12; i++) state = movePage(state, state.items[0].page, 3);
    for (let i = 0; i < 12; i++) state = undo(state);
    expect(order(state)).toEqual([1, 2, 3, 4]);
    for (let i = 0; i < UNDO_LIMIT + 20; i++) state = rotateAll(state);
    expect(state.past).toHaveLength(UNDO_LIMIT);
  });

  it('etkisiz işlem geçmişe yazılmaz; başka dosyanın düzeni uygulanmaz', () => {
    const state = start();
    expect(movePage(state, 1, 0)).toBe(state);
    expect(removePage(state, 99)).toBe(state);
    const changed = removePage(state, 1);
    expect(organizeFor(changed, ready(4))).toBe(changed);
    expect(order(organizeFor(changed, ready(2, 'b')))).toEqual([1, 2]);
  });

  it('değişiklik yoksa ya da sayfa kalmadıysa işlem başlamaz', () => {
    expect(organizeTool.validate(emptyOrganize, ready(1))).toBe(messages.options.organize.unchanged);
    expect(organizeTool.validate(removePage(organizeFor(emptyOrganize, ready(1)), 1), ready(1))).toBe(messages.options.organize.empty);
    expect(organizeTool.validate(rotateAll(organizeFor(emptyOrganize, ready(1))), ready(1))).toBeNull();
  });
});

describe('uzun belgede iptal', () => {
  it('çıkar, sil ve düzenle kopyalama sırasında durur', async () => {
    const source = await makeLarge();
    const pages = Array.from({ length: 40 }, (_, index) => index + 1);
    const stopping = () => {
      const c = ctx((p) => {
        if (p > 10) c.controller.abort();
      });
      return c;
    };
    await expect(extractPages(source, { pages }, stopping())).rejects.toMatchObject({ code: 'ABORTED' });
    await expect(removePages(source, { pages: [1] }, stopping())).rejects.toMatchObject({ code: 'ABORTED' });
    await expect(organizePages(source, { steps: pages.map((page) => ({ page })) }, stopping())).rejects.toMatchObject({ code: 'ABORTED' });
  });
});

describe('ızgarada klavye', () => {
  it('oklar, Home ve End; kenarda yerinde kalır, başka tuşa karışmaz', () => {
    expect(gridTarget('ArrowRight', 0, 10, 4)).toBe(1);
    expect(gridTarget('ArrowDown', 1, 10, 4)).toBe(5);
    expect(gridTarget('ArrowDown', 8, 10, 4)).toBe(8);
    expect(gridTarget('ArrowUp', 2, 10, 4)).toBe(2);
    expect(gridTarget('End', 2, 10, 4)).toBe(9);
    expect(gridTarget('a', 2, 10, 4)).toBeNull();
  });
});
