import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { degrees, PDFDocument, PDFName, PDFRawStream, PDFString, rgb, StandardFonts } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import { decodeStream } from '@/lib/arac-sihirbazi/engine/content-stream';
import { editPdf, readPageLines } from '@/lib/arac-sihirbazi/engine/editor';
import { ellipsePath, smoothInk, thinPoints, type EditorItem, type LineEdit } from '@/lib/arac-sihirbazi/engine/editor-model';
import { FONT_FAMILIES, fontPath, matchFamily } from '@/lib/arac-sihirbazi/engine/font-families';
import { embedUnicodeFont } from '@/lib/arac-sihirbazi/engine/fonts';
import { renderEach } from '@/lib/arac-sihirbazi/engine/render';
import { commit, dropEmptyTexts, editCount, editedPages, editorFor, initialEditor, itemBounds, keepInside, moveItem, redo, resizeItem, setLine, toPageEdits, undo, type EditorOptions, type PlacedItem } from '@/lib/arac-sihirbazi/tools/editor-state';
import { editorIssue } from '@/lib/arac-sihirbazi/tools/pdf-duzenle';
import { A4, ctx, FONT_PATH, makePdf, makeTurkish, pageTexts } from './fixtures';
import { pixelReader, png, useNodeEngine } from './node-raster';

beforeAll(useNodeEngine);

const linesOf = async (bytes: Uint8Array, page = 1) => (await readPageLines(bytes, { page }, ctx())).lines;

/** Satırı metninden bulup değişikliğini hazırlar. */
async function change(bytes: Uint8Array, find: string, text: (current: string) => string, page = 1): Promise<LineEdit> {
  const line = (await linesOf(bytes, page)).find((entry) => entry.text.includes(find));
  if (!line) throw new Error(`satır yok: ${find}`);
  return { id: line.id, original: line.text, text: text(line.text) };
}

const apply = (bytes: Uint8Array, lines: LineEdit[], items: EditorItem[] = [], images: Uint8Array[] = [], page = 1) => editPdf([bytes, ...images], { pages: [{ page, lines, items }] }, ctx());

async function pixels(bytes: Uint8Array, page = 1) {
  let result: Uint8Array | null = null;
  await renderEach(bytes, { dpi: 72, format: 'png', pages: [page] }, ctx(), (rendered) => {
    result = rendered.bytes;
  });
  return pixelReader(result as unknown as Uint8Array);
}

/** Dosyadaki bütün akışların açılmış hali: silinen bilgi hiçbir köşede kalmamalı. */
async function everything(bytes: Uint8Array): Promise<string> {
  const doc = await PDFDocument.load(bytes);
  return doc.context
    .enumerateIndirectObjects()
    .map(([, object]) => {
      if (!(object instanceof PDFRawStream)) return object.toString();
      try {
        return Buffer.from(decodeStream(object)).toString('latin1');
      } catch {
        return '';
      }
    })
    .join('\n');
}

async function standard(paint: (doc: PDFDocument) => Promise<void> | void) {
  const doc = await PDFDocument.create();
  await paint(doc);
  return doc.save();
}

describe('var olan yazıyı okuma', () => {
  it('satırları görünen konumu, boyutu ve rengiyle verir', async () => {
    const bytes = await makePdf({ pages: 1, lines: () => ['Birinci satır', 'İkinci satır'] });
    const [first, second] = await linesOf(bytes);
    expect(first).toMatchObject({ text: 'Birinci satır', family: 'sans', bold: false, color: '#000000', angle: 0, scanned: false });
    expect(first.left).toBeCloseTo(48, 0);
    expect(first.fontSize).toBeCloseTo(14, 1);
    expect(second.top - first.top).toBeCloseTo(24, 1);
  });

  it('döndürülmüş sayfada konumlar ekranda görünen yere göredir', async () => {
    for (const rotate of [90, 180, 270]) {
      const [line] = await linesOf(await makePdf({ pages: 1, rotate, lines: () => ['Döndürülmüş'] }));
      const [width, height] = rotate === 180 ? A4 : [A4[1], A4[0]];
      expect(line.left, `${rotate}`).toBeGreaterThanOrEqual(0);
      expect(line.left + line.width).toBeLessThanOrEqual(width);
      expect(line.top + line.height).toBeLessThanOrEqual(height);
      expect(Math.abs(line.angle)).toBe(rotate === 180 ? 180 : 90);
    }
  });

  it('yazısı olmayan sayfa boş liste verir; olmayan sayfa hata verir', async () => {
    const bytes = await standard((doc) => void doc.addPage(A4));
    expect(await readPageLines(bytes, { page: 1 }, ctx())).toEqual({ lines: [], locked: false });
    await expect(readPageLines(bytes, { page: 2 }, ctx())).rejects.toMatchObject({ code: 'INVALID_RANGE' });
  });
});

describe('var olan yazıyı silme ve değiştirme', () => {
  it('satırı siler: ne metinde ne dosyanın içinde kalır, öteki satırlar durur', async () => {
    const bytes = await standard(async (doc) => {
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const page = doc.addPage(A4);
      page.drawText('Kalan satir', { x: 50, y: 700, size: 12, font });
      page.drawText('GIZLI-4711', { x: 50, y: 660, size: 12, font });
    });
    const hex = Buffer.from('GIZLI-4711').toString('hex').toUpperCase();
    expect(await everything(bytes)).toContain(hex);
    const output = await apply(bytes, [await change(bytes, 'GIZLI', () => '')]);
    expect((await pageTexts(output.bytes))[0]).toContain('Kalan satir');
    expect((await pageTexts(output.bytes))[0]).not.toContain('4711');
    const inside = await everything(output.bytes);
    expect(inside).not.toContain(hex);
    expect(inside).not.toContain('GIZLI');
  });

  it('sözcüğü Türkçe harflerle değiştirir; satırın geri kalanı yerinde durur', async () => {
    const bytes = await makeTurkish();
    const output = await apply(bytes, [await change(bytes, 'Müvekkil', (text) => text.replace('duruşma', 'keşif'))]);
    const lines = await linesOf(output.bytes);
    expect(lines.map((line) => line.text)).toContain('Müvekkil dilekçesi, keşif tarihi');
    expect(lines.find((line) => line.text.includes('keşif'))?.left).toBeCloseTo(48, 0);
  });

  it('belgenin yazı tipinde olmayan harfler benzer yazı tipiyle yazılır', async () => {
    const bytes = await standard(async (doc) => {
      doc.addPage(A4).drawText('Tutar: 100 TL odendi', { x: 50, y: 700, size: 12, font: await doc.embedFont(StandardFonts.TimesRoman) });
    });
    const output = await apply(bytes, [await change(bytes, 'Tutar', () => 'Tutar: ₺250 ödendi, şimdi İĞ')]);
    expect((await linesOf(output.bytes)).map((line) => line.text)).toEqual(['Tutar: ₺250 ödendi, şimdi İĞ']);
  });

  it('sağa ve ortaya hizalı satır değişince hizası bozulmaz', async () => {
    const bytes = await standard(async (doc) => {
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const page = doc.addPage(A4);
      const right = (text: string, y: number) => page.drawText(text, { x: 500 - font.widthOfTextAtSize(text, 12), y, size: 12, font });
      ['1.250,00', '12.500,00', '7,50'].forEach((text, index) => right(text, 700 - index * 20));
      page.drawText('BASLIK', { x: (A4[0] - font.widthOfTextAtSize('BASLIK', 12)) / 2, y: 780, size: 12, font });
    });
    const output = await apply(bytes, [await change(bytes, '7,50', () => '987.654,00'), await change(bytes, 'BASLIK', () => 'SIB')]);
    const lines = await linesOf(output.bytes);
    const amount = lines.find((line) => line.text === '987.654,00');
    const title = lines.find((line) => line.text === 'SIB');
    expect((amount?.left ?? 0) + (amount?.width ?? 0)).toBeCloseTo(500, 0);
    expect((title?.left ?? 0) + (title?.width ?? 0) / 2).toBeCloseTo(A4[0] / 2, 0);
  });

  it('aynı içeriği paylaşan sayfalardan yalnızca düzenlenen değişir', async () => {
    const bytes = await standard(async (doc) => {
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const source = await PDFDocument.create();
      source.addPage(A4).drawText('Ortak antet', { x: 50, y: 700, size: 12, font: await source.embedFont(StandardFonts.Helvetica) });
      const [form] = await doc.embedPdf(await source.save(), [0]);
      for (const text of ['Bir', 'Iki']) {
        const page = doc.addPage(A4);
        page.drawPage(form);
        page.drawText(text, { x: 50, y: 600, size: 12, font });
      }
    });
    const output = await apply(bytes, [await change(bytes, 'Ortak', () => 'Yeni antet')]);
    expect((await linesOf(output.bytes, 1)).map((line) => line.text).sort()).toEqual(['Bir', 'Yeni antet']);
    expect((await linesOf(output.bytes, 2)).map((line) => line.text)).toEqual(['Ortak antet', 'Iki']);
  });

  it('dokunulmayan yerler piksel piksel aynı kalır', async () => {
    const bytes = await makePdf({ pages: 1, lines: () => ['Üst satır aynı', 'Ortadaki değişecek', 'Alt satır aynı'] });
    const edit = await change(bytes, 'Ortadaki', (text) => text.replace('değişecek', 'değişti'));
    const target = (await linesOf(bytes)).find((line) => line.id === edit.id);
    const before = await pixels(bytes);
    const after = await pixels((await apply(bytes, [edit])).bytes);
    let changed = 0;
    for (let y = 40; y < 160; y++) {
      for (let x = 40; x < 260; x++) {
        const same = before.at(x, y).join() === after.at(x, y).join();
        if (!same) {
          changed++;
          expect(y).toBeGreaterThanOrEqual((target?.top ?? 0) - 1);
          expect(y).toBeLessThanOrEqual((target?.top ?? 0) + (target?.height ?? 0) + 1);
        }
      }
    }
    expect(changed).toBeGreaterThan(0);
  });

  it('döndürülmüş sayfada da değiştirir', async () => {
    for (const rotate of [90, 180, 270]) {
      const bytes = await makePdf({ pages: 1, rotate, lines: () => ['Yatay sayfa yazısı'] });
      const output = await apply(bytes, [await change(bytes, 'Yatay', (text) => text.replace('Yatay', 'Dönük'))]);
      expect((await linesOf(output.bytes)).map((line) => line.text), `${rotate}`).toEqual(['Dönük sayfa yazısı']);
      expect((await PDFDocument.load(output.bytes)).getPage(0).getRotation().angle).toBe(rotate);
    }
  });

  it('taranmış sayfada OCR yazısı silinir, satır örtülür ve yeni yazı görünür', async () => {
    const scan = png(596, 842, (context) => {
      context.fillStyle = '#eeeecc';
      context.fillRect(0, 0, 596, 842);
      context.fillStyle = '#000000';
      context.fillRect(50, 100, 120, 12);
    });
    const bytes = await standard(async (doc) => {
      const page = doc.addPage(A4);
      page.drawImage(await doc.embedPng(scan), { x: 0, y: 0, width: A4[0], height: A4[1] });
      const font = await embedUnicodeFont(doc, await readFile(FONT_PATH));
      // Tr 3: görünmez yazı.
      page.pushOperators((await import('pdf-lib')).setTextRenderingMode(3));
      page.drawText('Eski taranmış yazı', { x: 50, y: A4[1] - 111, size: 13, font });
    });
    const [line] = await linesOf(bytes);
    expect(line.scanned).toBe(true);
    const output = await apply(bytes, [{ id: line.id, original: line.text, text: '', cover: '#eeeecc' }]);
    expect((await pageTexts(output.bytes))[0].trim()).toBe('');
    const [red, green, blue] = (await pixels(output.bytes)).at(100, 106);
    expect(Math.abs(red - 0xee) + Math.abs(green - 0xee) + Math.abs(blue - 0xcc)).toBeLessThan(12);
    const changed = await apply(bytes, [{ id: line.id, original: line.text, text: 'Yeni yazı', cover: '#eeeecc' }]);
    expect((await linesOf(changed.bytes))[0]).toMatchObject({ text: 'Yeni yazı', scanned: false });
  });

  it('belge bu arada değiştiyse yanlış satıra dokunmaz', async () => {
    const bytes = await makeTurkish();
    await expect(apply(bytes, [{ id: 0, original: 'başka metin', text: 'x' }])).rejects.toMatchObject({ code: 'TEXT_NOT_EDITABLE' });
    await expect(apply(bytes, [{ id: 99, original: 'yok', text: 'x' }])).rejects.toMatchObject({ code: 'TEXT_NOT_EDITABLE' });
  });

  it('girdi baytlarını değiştirmez', async () => {
    const bytes = await makeTurkish();
    const copy = new Uint8Array(bytes);
    await apply(bytes, [await change(bytes, 'Müvekkil', () => '')]);
    expect(bytes).toEqual(copy);
  });
});

describe('sayfaya ekleme', () => {
  const blank = () => standard((doc) => void doc.addPage(A4));
  const near = (actual: number[], expected: number[]) => expect(Math.max(...actual.map((value, index) => Math.abs(value - expected[index]))), `${actual} ≠ ${expected}`).toBeLessThan(24);

  it('kalem, şekil, ok ve örtü doğru yerde, doğru renkte çizilir', async () => {
    const output = await apply(await blank(), [], [
      { kind: 'kalem', points: [[50, 50], [100, 50], [150, 50]], color: '#ff0000', width: 6 },
      { kind: 'dikdortgen', left: 50, top: 100, width: 100, height: 50, color: '#0000ff', stroke: 4 },
      { kind: 'elips', left: 50, top: 200, width: 100, height: 50, color: '#008000', stroke: 4 },
      { kind: 'cizgi', from: [50, 300], to: [150, 300], color: '#ff00ff', stroke: 4 },
      { kind: 'ok', from: [50, 340], to: [150, 340], color: '#000000', stroke: 3 },
      { kind: 'ortu', left: 200, top: 100, width: 60, height: 40, color: '#f3f4f6' },
    ]);
    const view = await pixels(output.bytes);
    near(view.at(100, 50), [255, 0, 0]);
    near(view.at(50, 125), [0, 0, 255]);
    near(view.at(100, 125), [255, 255, 255]);
    near(view.at(100, 200), [0, 128, 0]);
    near(view.at(100, 300), [255, 0, 255]);
    near(view.at(143, 340), [0, 0, 0]);
    near(view.at(230, 120), [243, 244, 246]);
  });

  it('fosforlu kalem yazıyı örtmez: siyah siyah kalır, kâğıt renklenir', async () => {
    const bytes = await standard((doc) => doc.addPage(A4).drawRectangle({ x: 50, y: A4[1] - 110, width: 20, height: 20, color: rgb(0, 0, 0) }));
    const view = await pixels((await apply(bytes, [], [{ kind: 'fosfor', points: [[40, 100], [200, 100]], color: '#ffff00', width: 16 }])).bytes);
    near(view.at(60, 100), [0, 0, 0]);
    const paper = view.at(150, 100);
    expect(paper[2]).toBeLessThan(180);
    expect(paper[0]).toBeGreaterThan(240);
  });

  it('yazı seçilen konumda, seçilebilir metin olarak eklenir; ₺ ve Türkçe harf basılır', async () => {
    for (const family of FONT_FAMILIES) {
      const output = await apply(await blank(), [], [{ kind: 'yazi', left: 100, top: 200, text: 'Ödeme ₺1.250 İĞŞ\nikinci satır', fontSize: 14, family, bold: true, italic: true, color: '#1d4ed8' }]);
      const lines = await linesOf(output.bytes);
      expect(lines.map((line) => line.text), family).toEqual(['Ödeme ₺1.250 İĞŞ', 'ikinci satır']);
      expect(lines[0].left).toBeCloseTo(100, 0);
      expect(lines[0].top).toBeGreaterThan(195);
      expect(lines[1].top - lines[0].top).toBeCloseTo(14 * 1.2, 1);
      expect(lines[0]).toMatchObject({ color: '#1d4ed8', family, bold: true, italic: true });
    }
  });

  it('görsel verilen kutuya oturur; döndürülmüş sayfada da görünen yere gider', async () => {
    const image = png(40, 20, (context) => {
      context.fillStyle = '#ff8800';
      context.fillRect(0, 0, 40, 20);
    });
    for (const rotate of [0, 90, 180, 270]) {
      const bytes = await standard((doc) => doc.addPage(A4).setRotation(degrees(rotate)));
      const view = await pixels((await apply(bytes, [], [{ kind: 'gorsel', image: 0, left: 100, top: 60, width: 80, height: 40 }], [image])).bytes);
      near(view.at(140, 80), [255, 136, 0]);
      near(view.at(140, 110), [255, 255, 255]);
      near(view.at(90, 80), [255, 255, 255]);
    }
  });

  it('eksik görsel, bozuk sayı ve boş istek açık hatayla durur', async () => {
    const bytes = await blank();
    await expect(apply(bytes, [], [{ kind: 'gorsel', image: 0, left: 0, top: 0, width: 5, height: 5 }])).rejects.toMatchObject({ code: 'INVALID_OPTIONS' });
    await expect(apply(bytes, [], [{ kind: 'cizgi', from: [0, Number.NaN], to: [1, 1], color: '#000000', stroke: 1 }])).rejects.toMatchObject({ code: 'INVALID_OPTIONS' });
    await expect(apply(bytes, [])).rejects.toMatchObject({ code: 'INVALID_OPTIONS' });
    await expect(apply(bytes, [], [{ kind: 'ortu', left: 0, top: 0, width: 5, height: 5, color: '#ffffff' }], [], 2)).rejects.toMatchObject({ code: 'INVALID_RANGE' });
  });

  it('iptal edilebilir', async () => {
    const context = ctx();
    context.controller.abort();
    await expect(editPdf([await blank()], { pages: [{ page: 1, lines: [], items: [{ kind: 'ortu', left: 0, top: 0, width: 5, height: 5, color: '#ffffff' }] }] }, context)).rejects.toMatchObject({ code: 'ABORTED' });
  });
});

describe('karartma', () => {
  it('altındaki yazı dosyadan gerçekten silinir; öteki sayfa seçilebilir kalır', async () => {
    const bytes = await standard(async (doc) => {
      const font = await doc.embedFont(StandardFonts.Helvetica);
      const page = doc.addPage(A4);
      page.drawText('TC 12345678901', { x: 50, y: 700, size: 14, font });
      const field = doc.getForm().createTextField('kimlik');
      field.setText('FORMGIZLI');
      field.addToPage(page, { x: 50, y: 500, width: 200, height: 20 });
      page.node.addAnnot(doc.context.register(doc.context.obj({ Type: 'Annot', Subtype: 'Text', Rect: [10, 10, 30, 30], Contents: PDFString.of('NOTGIZLI') })));
      doc.addPage(A4).drawText('Ikinci sayfa', { x: 50, y: 700, size: 14, font });
    });
    const top = A4[1] - 716;
    const output = await apply(bytes, [], [{ kind: 'karart', left: 40, top, width: 200, height: 24, color: '#000000' }]);
    const [first, second] = await pageTexts(output.bytes);
    expect(first.trim()).toBe('');
    expect(second).toContain('Ikinci sayfa');
    const inside = await everything(output.bytes);
    for (const secret of ['12345678901', Buffer.from('12345678901').toString('hex').toUpperCase(), 'FORMGIZLI', 'NOTGIZLI', Buffer.from('FORMGIZLI').toString('hex').toUpperCase()]) expect(inside).not.toContain(secret);
    const page = (await PDFDocument.load(output.bytes)).getPage(0);
    expect(page.getWidth()).toBeCloseTo(A4[0], 0);
    expect(page.node.get(PDFName.of('Annots'))).toBeUndefined();
    const view = await pixels(output.bytes);
    expect(view.at(100, top + 12)).toEqual([0, 0, 0]);
    expect(view.at(300, top + 60)[0]).toBeGreaterThan(245);
  });

  it('döndürülmüş sayfa karartılınca dik ve aynı boyutta kalır', async () => {
    const bytes = await makePdf({ pages: 1, rotate: 90, lines: () => ['Yatay'] });
    const output = await apply(bytes, [], [{ kind: 'karart', left: 20, top: 30, width: 50, height: 40, color: '#000000' }]);
    const page = (await PDFDocument.load(output.bytes)).getPage(0);
    expect(page.getRotation().angle).toBe(0);
    expect([Math.round(page.getWidth()), Math.round(page.getHeight())]).toEqual([842, 595]);
    expect((await pixels(output.bytes)).at(45, 50)).toEqual([0, 0, 0]);
  });
});

describe('düzenleyici durumu', () => {
  const item = (id: number, page = 1): PlacedItem => ({ id, page, kind: 'ortu', left: 10, top: 10, width: 50, height: 20, color: '#ffffff' });
  const doc = (...items: PlacedItem[]) => ({ items, lines: {} });

  it('geri al ve yinele; arka arkaya küçük değişiklik tek adımdır', () => {
    let state: EditorOptions = commit(initialEditor, doc(item(1)));
    state = commit(state, doc({ ...item(1), left: 11 }), 'ok-1', 1000);
    state = commit(state, doc({ ...item(1), left: 12 }), 'ok-1', 1500);
    state = commit(state, doc({ ...item(1), left: 13 }), 'ok-1', 9000);
    expect(state.past).toHaveLength(3);
    state = undo(state);
    expect(state.present.items[0]).toMatchObject({ left: 12 });
    state = undo(state);
    expect(state.present.items[0]).toMatchObject({ left: 10 });
    state = redo(state);
    expect(state.present.items[0]).toMatchObject({ left: 12 });
    expect(commit(state, doc()).future).toEqual([]);
    expect(undo(initialEditor)).toBe(initialEditor);
    expect(redo(initialEditor)).toBe(initialEditor);
  });

  it('ilk haline dönen satır değişiklik sayılmaz', () => {
    let state = setLine(doc(), 2, { id: 4, original: 'Eski', text: 'Yeni' });
    expect([editCount(state), editedPages(state)]).toEqual([1, 1]);
    state = setLine(state, 2, { id: 4, original: 'Eski', text: 'Eski ' });
    expect(editCount(state)).toBe(0);
  });

  it('boş yazı kutusu sayılmaz ve geri alma geçmişinde iz bırakmaz', () => {
    const before = commit(initialEditor, doc(item(1)));
    const empty: PlacedItem = { id: 2, page: 1, kind: 'yazi', left: 0, top: 0, text: ' ', fontSize: 12, family: 'serif', bold: false, italic: false, color: '#000000' };
    const opened = commit(before, { ...before.present, items: [...before.present.items, empty] });
    expect(editCount(opened.present)).toBe(1);
    const closed = dropEmptyTexts(opened);
    expect(closed.present).toBe(before.present);
    expect(closed.past).toHaveLength(1);
    expect(dropEmptyTexts(before)).toBe(before);
  });

  it('başka dosya seçilince eski değişiklikler uygulanmaz', () => {
    const state = commit({ ...initialEditor, fileId: 'a' }, doc(item(1)));
    const file = (id: string) => [{ id } as never];
    expect(editorFor(state, file('a'))).toBe(state);
    expect(editorFor(state, file('b')).present.items).toEqual([]);
  });

  it('yalnızca kullanılan görseller gönderilir ve sırası düzeltilir', () => {
    const files = ['a.png', 'b.png'].map((name) => ({ file: new File([], name), width: 1, height: 1 }));
    const image = (id: number, index: number): PlacedItem => ({ id, page: 3, kind: 'gorsel', image: index, left: 0, top: 0, width: 5, height: 5 });
    const { pages, images } = toPageEdits({ ...initialEditor, images: files, present: { items: [image(1, 1), image(2, 1)], lines: { 1: [{ id: 0, original: 'a', text: 'b' }], 2: [] } } });
    expect(images.map((file) => file.name)).toEqual(['b.png']);
    expect(pages.map((page) => page.page)).toEqual([1, 3]);
    expect(pages[1].items).toEqual([
      { kind: 'gorsel', image: 0, left: 0, top: 0, width: 5, height: 5 },
      { kind: 'gorsel', image: 0, left: 0, top: 0, width: 5, height: 5 },
    ]);
  });

  it('taşıma sayfada kalır; görsel oranını, yazı biçimini korur', () => {
    expect(keepInside({ left: 10, top: 10, width: 50, height: 20 }, -100, 900, { width: 200, height: 300 })).toEqual({ dx: -10, dy: 270 });
    const image = resizeItem({ kind: 'gorsel', image: 0, left: 0, top: 0, width: 100, height: 50 }, { left: 0, top: 0, width: 100, height: 50 }, 100, 0);
    expect(image).toMatchObject({ width: 200, height: 100 });
    const text = { kind: 'yazi', left: 0, top: 0, text: 'ab\nc', fontSize: 10, family: 'sans', bold: false, italic: false, color: '#000000' } as const;
    const bounds = itemBounds(text, (value) => value.length);
    expect(bounds).toEqual({ left: 0, top: 0, width: 20, height: 24 });
    expect(resizeItem(text, bounds, 20, 0).fontSize).toBe(20);
    expect(moveItem({ kind: 'cizgi', from: [0, 0], to: [5, 5], color: '#000000', stroke: 1 }, 2, 3)).toMatchObject({ from: [2, 3], to: [7, 8] });
  });

  it('başlatmayı ancak gerçek bir sorun engeller', () => {
    const text = (value: string): EditorOptions => ({ ...initialEditor, present: { items: [{ id: 1, page: 2, kind: 'yazi', left: 0, top: 0, text: value, fontSize: 12, family: 'serif', bold: false, italic: false, color: '#000000' }], lines: {} } });
    expect(editorIssue(initialEditor)).toBe('Başlamak için sayfada bir değişiklik yapın.');
    expect(editorIssue(text('₺100 ödendi\t✓'))).toContain('✓');
    expect(editorIssue(text('₺100 ödendi'))).toBeNull();
    const line = (original: string, value: string): EditorOptions => ({ ...initialEditor, present: { items: [], lines: { 1: [{ id: 0, original, text: value }] } } });
    expect(editorIssue(line('电源 adet', '电源 tane'))).toBeNull();
    expect(editorIssue(line('adet', '电源'))).toContain('Sayfa 1');
  });
});

describe('ortak model', () => {
  it('eğriler uçlardan geçer; yakın noktalar atılır, son nokta kalır', () => {
    const { from, segments } = smoothInk([[0, 0], [10, 5], [20, 0]]);
    expect([from, ...segments.map((segment) => segment.to)]).toEqual([[0, 0], [10, 5], [20, 0]]);
    expect(smoothInk([[3, 3]]).segments).toHaveLength(1);
    expect(thinPoints([[0, 0], [0.1, 0], [5, 0], [5.1, 0]])).toEqual([[0, 0], [5, 0], [5.1, 0]]);
    expect(ellipsePath({ left: 0, top: 0, width: 10, height: 20 }).segments[0].to).toEqual([5, 20]);
  });

  it('her yazı tipi dosyası ve lisansı depoda; belgedeki addan aile bulunur', async () => {
    for (const family of FONT_FAMILIES) {
      for (const bold of [false, true]) for (const italic of [false, true]) await expect(readFile(path.resolve(__dirname, '../../public', `.${fontPath({ family, bold, italic })}`))).resolves.toBeDefined();
    }
    for (const name of ['Liberation', 'Carlito', 'Caladea', 'Tinos']) expect(await readFile(path.resolve(__dirname, '../../public/fonts/arac-sihirbazi', `LICENSE-${name}.txt`), 'utf8')).toContain('SIL OPEN FONT LICENSE');
    expect(matchFamily('ABCDEF+TimesNewRomanPS-BoldMT')).toBe('serif');
    expect(matchFamily('Calibri-Light')).toBe('calibri');
    expect(matchFamily('CourierNewPSMT')).toBe('mono');
    expect(matchFamily('BilinmeyenYazi', 'serif')).toBe('serif');
  });
});
