import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { NO_BORDERS, type Block, type FlowSection, type Inline, type Paragraph, type Table, type TableRow, type TextStyle } from './flow';
import type { FlowDocument, FlowImage } from './flow-document';
import { activeLimits, assertInputLimits, assertPageLimit } from './limits';
import { assertPdfSignature } from './load';
import { openOcr, type OcrSession } from './ocr';
import { ocrSegments, readPageContent, segmentText, topOf, type PageContent, type Segment } from './page-content';
import type { Box, Rule } from './page-graphics';
import type { Grid } from './page-grid';
import { buildParagraphs, toRows, type Bounds, type Built, type Row } from './page-paragraphs';
import { getPdfJs, mapPdfJsError } from './pdfjs';
import { getRaster, releaseCanvas, type RasterHost } from './raster';
import { rasterizePage } from './render';
import { createCheckpoint, percentOf } from './runtime';
import { ocrDpi, OCR_SURE_CONFIDENCE } from './text';
import { PdfEngineError, type EngineContext } from './types';

// PDF → ortak belge. Sayfa içeriği okunur (page-content.ts), tekrarlanan üst/alt bilgi ayrılır, satırlar
// paragraflara, çizgiler tablolara çevrilir. Word ve UDF yazıcıları ile Excel bunun ürününü kullanır.

const IMAGE_DPI = 200;
const MAX_IMAGE_PIXELS = 4_000_000;
/** Bundan küçük görsel PNG kalır: logo ve imza kenarları temiz çıkar. */
const PNG_PIXELS = 400_000;

export interface ReadPdfOptions {
  /** 1 tabanlı sayfalar; boşsa tüm sayfalar. */
  pages?: number[];
  /** Metin katmanı olmayan sayfalar OCR ile okunur. */
  ocr?: boolean;
}

export interface PageImage {
  box: Box;
  image: number;
}
export interface ReadPage extends Omit<PageContent, 'images'> {
  number: number;
  images: PageImage[];
}

export interface ReadPdfResult {
  pages: ReadPage[];
  images: FlowImage[];
  ocrPages: number[];
  unsurePages: number[];
  /** Yazısı olmayan, görsel olarak alınan ya da boş sayfalar. */
  emptyPages: number[];
}

async function renderRegion(page: PDFPageProxy, raster: RasterHost, box: Box, signal: AbortSignal): Promise<Uint8Array> {
  const width = box.right - box.left;
  const height = box.bottom - box.top;
  const pixels = Math.min(MAX_IMAGE_PIXELS, activeLimits().maxCanvasPixels);
  const scale = Math.min(IMAGE_DPI / 72, Math.sqrt(pixels / (width * height)));
  const canvas = raster.createCanvas(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  try {
    const viewport = page.getViewport({ scale, offsetX: -box.left * scale, offsetY: -box.top * scale });
    const task = page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport });
    const onAbort = () => task.cancel();
    signal.addEventListener('abort', onAbort, { once: true });
    try {
      await task.promise;
    } finally {
      signal.removeEventListener('abort', onAbort);
    }
    return canvas.width * canvas.height > PNG_PIXELS ? await raster.encode(canvas, 'jpg', 0.85) : await raster.encode(canvas, 'png');
  } finally {
    releaseCanvas(canvas);
  }
}

/** Sayfaları okur. Görseller istenmiyorsa (Excel) çizim yapılmaz. */
export async function readPdfPages(input: Uint8Array, options: ReadPdfOptions & { images: boolean }, notes: Set<string>, ctx: EngineContext): Promise<ReadPdfResult> {
  assertInputLimits([input]);
  assertPdfSignature(input);
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const pdfjs = await getPdfJs();
  const raster = options.images || options.ocr ? getRaster() : null;
  let incomplete = false;
  // pdf.js verilen buffer'ın sahipliğini alır; her zaman kopya verilir.
  const task = pdfjs.getDocument({
    data: new Uint8Array(input),
    isEvalSupported: false,
    fontExtraProperties: true,
    ...raster?.documentOptions(() => {
      incomplete = true;
    }),
  });
  let session: OcrSession | null = null;
  const onAbort = () => {
    void task.destroy();
    void session?.close();
  };
  ctx.signal.addEventListener('abort', onAbort, { once: true });
  // OCR motoru iptalde kapatılınca yanıtı hiç gelmez; bekleyen iş bu söz ile düşer.
  const aborted = new Promise<never>((_, reject) => ctx.signal.addEventListener('abort', () => reject(new PdfEngineError('ABORTED')), { once: true }));
  aborted.catch(() => {});
  const result: ReadPdfResult = { pages: [], images: [], ocrPages: [], unsurePages: [], emptyPages: [] };
  try {
    const doc: PDFDocumentProxy = await task.promise.catch((error: unknown) => {
      throw mapPdfJsError(error);
    });
    assertPageLimit(doc.numPages);
    const targets = options.pages?.length ? [...new Set(options.pages)].sort((a, b) => a - b) : Array.from({ length: doc.numPages }, (_, index) => index + 1);
    if (targets.some((page) => !Number.isInteger(page) || page < 1 || page > doc.numPages)) throw new PdfEngineError('INVALID_RANGE', { reason: 'outOfBounds' });
    let progress = 0;
    for (const [index, number] of targets.entries()) {
      const page = await doc.getPage(number);
      const { images: boxes, ...content } = await readPageContent(pdfjs, page);
      const read: ReadPage = { ...content, number, images: [] };
      let found = boxes;
      if (read.segments.length === 0 && options.ocr && raster) {
        session ??= await Promise.race([openOcr(ctx.signal, () => ctx.onProgress(progress)), aborted]);
        const dpi = ocrDpi(page);
        const picture = await rasterizePage(page, raster, { dpi, format: 'png' }, ctx.signal);
        if (incomplete) throw new PdfEngineError('RESOURCE_UNAVAILABLE');
        const recognized = await Promise.race([session.recognize(picture, true), aborted]);
        read.segments = ocrSegments(recognized.lines ?? [], 72 / dpi);
        if (read.segments.length > 0) {
          // Taranmış sayfada görsel, sayfanın kendisidir; yazısı okununca ayrıca alınmaz.
          found = [];
          read.drawings = false;
          result.ocrPages.push(number);
          if (recognized.confidence < OCR_SURE_CONFIDENCE) result.unsurePages.push(number);
        }
      }
      if (read.segments.length === 0) result.emptyPages.push(number);
      if (read.rotated) notes.add('pdfRotated');
      if (read.drawings) notes.add('pdfDrawings');
      if (read.background) notes.add('pdfBackground');
      if (options.images && raster) {
        for (const box of found) {
          const bytes = await renderRegion(page, raster, box, ctx.signal);
          if (incomplete) throw new PdfEngineError('RESOURCE_UNAVAILABLE');
          result.images.push({ key: `pdf-${result.images.length}`, load: async () => bytes, crop: null });
          read.images.push({ box, image: result.images.length - 1 });
        }
      }
      result.pages.push(read);
      page.cleanup();
      progress = Math.round(percentOf(index + 1, targets.length, 0, 80));
      await checkpoint(progress);
    }
    if (result.emptyPages.length === targets.length) throw new PdfEngineError('NO_TEXT_LAYER', options.ocr ? { ocr: true } : undefined);
    return result;
  } catch (error) {
    if (ctx.signal.aborted) throw new PdfEngineError('ABORTED');
    if (error instanceof PdfEngineError) throw error;
    throw mapPdfJsError(error);
  } finally {
    ctx.signal.removeEventListener('abort', onAbort);
    await (session as OcrSession | null)?.close();
    await task.destroy();
  }
}

// --- Üst ve alt bilgi -------------------------------------------------------------------------

const rowText = (row: Row) => row.segments.map(segmentText).join('\t').replace(/ +/g, ' ').trim();
const near = (a: number, b: number, limit: number) => Math.abs(a - b) <= limit;

interface Entry {
  read: ReadPage;
  rows: Row[];
  /** Çıktıdaki sayfa sırası (1 tabanlı); belgenin bir kısmı alınınca sayfa numarasından farklıdır. */
  order: number;
}

interface Furniture {
  rows: Row[];
  /** Bu bilgilerin bulunduğu ilk sayfa (0 tabanlı sıra). */
  from: number;
  images: PageImage[];
  rule: Rule | null;
}

/** Sayfa numarasını alana çevirir; numara tutmuyorsa null (satır gövdede kalır). */
function withFields(samples: readonly { row: Row; page: number }[], total: number): Row | null {
  const texts = samples.map(({ row }) => rowText(row));
  if (texts.every((text) => text === texts[0])) {
    // Her sayfada aynı kalan metin; içindeki sayı (dosya no, telefon) olduğu gibi kalır.
    return samples[0].row;
  }
  const numbers = texts.map((text) => [...text.matchAll(/\d+/g)].map((match) => Number(match[0])));
  const count = numbers[0].length;
  if (!numbers.every((list) => list.length === count)) return null;
  const changing = numbers[0].flatMap((_, index) => (numbers.every((list) => list[index] === numbers[0][index]) ? [] : [index]));
  if (changing.length !== 1 || !samples.every(({ page }, index) => numbers[index][changing[0]] === page)) return null;
  const totalAt = numbers[0].findIndex((value, index) => index > changing[0] && value === total);
  let seen = -1;
  const { row } = samples[0];
  const segments = row.segments.map((segment) => ({
      ...segment,
      pieces: segment.pieces.flatMap((piece) =>
        piece.text.split(/(\d+)/).flatMap((text) => {
          if (!text) return [];
          if (!/^\d+$/.test(text)) return [{ ...piece, text }];
          seen++;
          return [seen === changing[0] ? { ...piece, text, field: 'page' as const } : seen === totalAt ? { ...piece, text, field: 'pages' as const } : { ...piece, text }];
        }),
      ),
    }));
  return { ...row, segments, sources: segments };
}

/** Sayfaların tepesinde (ya da altında) aynı yerde yinelenen satırları bulur ve sayfalardan çıkarır. */
function takeFurniture(pages: Entry[], edge: 'top' | 'bottom', total: number): Furniture {
  const result: Furniture = { rows: [], from: 0, images: [], rule: null };
  if (pages.length < 2) return result;
  const original = pages.map((page) => page.rows);
  for (const page of pages) page.rows = [...page.rows];
  const needed = Math.max(2, Math.ceil(pages.length * 0.6));
  const zone = (read: ReadPage, y: number) => (edge === 'top' ? y < read.height * 0.18 : y > read.height * 0.85);
  const mask = (row: Row) => rowText(row).replace(/\d+/g, '#');
  const inGrid = (read: ReadPage, row: Row) => read.grids.some((grid) => row.baseline > grid.box.top && row.baseline < grid.box.bottom);
  for (let depth = 0; depth < 8; depth++) {
    // Önce ikinci sayfaya bakılır: ilk sayfanın antedi çoğu zaman farklıdır.
    let match: { page: number; row: Row; index: number }[] = [];
    for (const sample of [1, 0]) {
      const source = pages[sample];
      const row = edge === 'top' ? source.rows[0] : source.rows[source.rows.length - 1];
      if (!row || !zone(source.read, row.baseline) || inGrid(source.read, row)) continue;
      const key = mask(row);
      const found = pages.flatMap(({ read, rows }, page) => {
        const index = edge === 'top' ? 0 : rows.length - 1;
        const other = rows[index];
        return other && mask(other) === key && near(other.baseline, row.baseline, 4) && near(other.left, row.left, 40) && read.width === source.read.width ? [{ page, row: other, index }] : [];
      });
      if (found.length >= needed && found.length > match.length) match = found;
    }
    if (match.length === 0) break;
    const row = withFields(match.map((item) => ({ row: item.row, page: pages[item.page].order })), total);
    if (!row) break;
    if (edge === 'top') result.rows.push(row);
    else result.rows.unshift(row);
    result.from = Math.max(result.from, match[0].page);
    for (const item of match) pages[item.page].rows.splice(item.index, 1);
  }
  // Bilgi gövdeye yapışıksa ya da sayfada başka yazı bırakmıyorsa üst/alt bilgi değil, aynı biçimli sayfadır.
  const attached = pages.filter(({ read, rows }, index) => {
    if (rows.length === original[index].length) return false;
    if (rows.length === 0) return read.images.length === 0;
    const all = original[index];
    const [a, b] = edge === 'top' ? [all[all.length - rows.length - 1], rows[0]] : [rows[rows.length - 1], all[rows.length]];
    const inner = edge === 'top' ? [rows[0], rows[1]] : [rows[rows.length - 2], rows[rows.length - 1]];
    const step = inner[0] && inner[1] ? inner[1].baseline - inner[0].baseline : b.size * 1.5;
    return b.baseline - a.baseline < Math.max(step, b.size) * 1.15 && !inGrid(read, edge === 'top' ? b : a);
  }).length;
  if (result.rows.length > 0 && attached > pages.length / 2) {
    pages.forEach((page, index) => {
      page.rows = original[index];
    });
    return { rows: [], from: 0, images: [], rule: null };
  }
  // Aynı yerde yinelenen logo ve ayırma çizgisi.
  const [, second] = pages;
  for (const image of [...second.read.images]) {
    if (!zone(second.read, edge === 'top' ? image.box.bottom : image.box.top)) continue;
    const same = pages.filter(({ read }) => read.images.some((other) => near(other.box.left, image.box.left, 2) && near(other.box.top, image.box.top, 2) && near(other.box.right, image.box.right, 2) && near(other.box.bottom, image.box.bottom, 2)));
    if (same.length < needed) continue;
    result.images.push(image);
    for (const { read } of same) read.images = read.images.filter((other) => !(near(other.box.left, image.box.left, 2) && near(other.box.top, image.box.top, 2)));
  }
  if (result.rows.length > 0) {
    const rule = second.read.rules.find((item) => zone(second.read, item.at) && item.to - item.from > second.read.width * 0.3);
    const isSame = (item: Rule) => rule !== undefined && near(item.at, rule.at, 3) && near(item.from, rule.from, 4);
    if (rule && pages.filter(({ read }) => read.rules.some(isSame)).length >= needed) {
      result.rule = rule;
      for (const { read } of pages) read.rules = read.rules.filter((item) => !isSame(item));
    }
  }
  return result;
}

// --- Bloklar ----------------------------------------------------------------------------------

const PLAIN: TextStyle = { family: 'serif', bold: false, italic: false, size: 12, color: '#000000', underline: false, strike: false, highlight: null, raise: null };
const emptyParagraph = (mark: TextStyle = PLAIN): Paragraph => ({
  kind: 'paragraph', inlines: [], align: 'left', left: 0, right: 0, firstLine: 0, before: 0, after: 0, line: { rule: 'auto', value: 1 }, tabs: [], pageBreakBefore: false, keepNext: false, shade: null, borders: null, mark,
});
const TINY: TextStyle = { ...PLAIN, size: 1 };

const centerOf = (segment: Segment) => ({ x: (segment.left + segment.right) / 2, y: segment.baseline - segment.size * 0.3 });
const holds = (box: Box, { x, y }: { x: number; y: number }) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;

function gridTable(grid: Grid, segments: readonly Segment[], page: ReadPage, bounds: Bounds): Table {
  const inside = grid.cells.map((cell) => segments.filter((segment) => holds(cell.box, centerOf(segment))));
  const gaps = grid.cells.flatMap((cell, index) => inside[index].map((segment) => Math.min(segment.left - cell.box.left, cell.box.right - segment.right))).filter((gap) => gap > 0);
  const padding = Math.max(1, Math.min(6, gaps.length > 0 ? Math.min(...gaps) : 4));
  const columns = grid.xs.length - 1;
  const rows: TableRow[] = grid.ys.slice(1).map((bottom, index) => ({ cells: [], skip: 0, height: Math.max(0, bottom - grid.ys[index] - 0.5), header: false, keepTogether: false }));
  grid.cells.forEach((cell, index) => {
    const own = toRows(inside[index]);
    const inner = { left: cell.box.left + padding, right: cell.box.right - padding };
    const pictures = page.images.filter(({ box }) => holds(cell.box, { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 }));
    const built = buildParagraphs(own, inner, { cell: true });
    const above = own.length > 0 ? own[0].top - cell.box.top : 0;
    const below = own.length > 0 ? cell.box.bottom - own[own.length - 1].bottom : 0;
    const vertical = above > 3 && near(above, below, Math.max(3, above * 0.25)) ? 'center' : above > below + 8 ? 'bottom' : 'top';
    const paragraphs = built.map((item) => item.paragraph);
    // Tek satırlık, dolu hücre: satır aralığı satırın yüksekliğinden bilinemez.
    if (own.length === 1) paragraphs[0].line = { rule: 'auto', value: 1 };
    for (const { box, image } of pictures) {
      const scale = Math.min(1, (inner.right - inner.left) / (box.right - box.left));
      paragraphs.push({ ...emptyParagraph(TINY), align: near((box.left + box.right) / 2, (cell.box.left + cell.box.right) / 2, 4) ? 'center' : 'left', inlines: [{ kind: 'image', image, width: (box.right - box.left) * scale, height: (box.bottom - box.top) * scale, style: TINY }] });
    }
    page.images = page.images.filter((item) => !pictures.includes(item));
    const shade = page.fills.find((fill) => fill.color !== '#ffffff' && fill.left <= cell.box.left + 3 && fill.right >= cell.box.right - 3 && fill.top <= cell.box.top + 3 && fill.bottom >= cell.box.bottom - 3)?.color ?? null;
    const content = { span: cell.colSpan, borders: cell.borders, shade, vertical, padding: { top: 0, right: padding, bottom: 0, left: padding } } as const;
    for (let row = cell.row; row < cell.row + cell.rowSpan; row++) {
      const first = row === cell.row;
      rows[row].cells.push({ ...content, blocks: first && paragraphs.length > 0 ? paragraphs : [emptyParagraph(paragraphs[0]?.mark ?? { ...PLAIN, size: 8 })], merge: cell.rowSpan === 1 ? null : first ? 'start' : 'continue' });
      cellColumns.set(rows[row].cells[rows[row].cells.length - 1], cell.column);
    }
  });
  for (const row of rows) row.cells.sort((a, b) => (cellColumns.get(a) ?? 0) - (cellColumns.get(b) ?? 0));
  return { kind: 'table', widths: Array.from({ length: columns }, (_, index) => grid.xs[index + 1] - grid.xs[index]), fixed: false, rows, align: 'left', left: grid.box.left - bounds.left };
}
const cellColumns = new WeakMap<object, number>();

/** İki sütunlu sayfada okuma sırası: önce sol sütun, sonra sağ. null: sayfa tek sütun. */
export function splitColumns(segments: readonly Segment[], bounds: Bounds): { segments: Segment[]; bounds: Bounds }[] | null {
  const width = bounds.right - bounds.left;
  if (segments.length < 12) return null;
  let best: { x: number; crossing: number } | null = null;
  for (let x = bounds.left + width * 0.3; x <= bounds.left + width * 0.7; x += 3) {
    const crossing = segments.filter((segment) => segment.left < x - 3 && segment.right > x + 3).length;
    if (!best || crossing < best.crossing) best = { x, crossing };
  }
  if (!best || best.crossing > segments.length * 0.15) return null;
  const { x } = best;
  const left = segments.filter((segment) => segment.right <= x + 3);
  const right = segments.filter((segment) => segment.left >= x - 3);
  if (left.length < 5 || right.length < 5) return null;
  const edge = (side: readonly Segment[]): Bounds => ({ left: Math.min(...side.map((item) => item.left)), right: Math.max(...side.map((item) => item.right)) });
  const sides = [edge(left), edge(right)];
  const full = (side: readonly Segment[], { left: from, right: to }: Bounds) => {
    const rows = toRows(side);
    return rows.filter((row) => row.right - row.left > (to - from) * 0.75).length >= rows.length * 0.5;
  };
  // Etiket–değer listesi ya da çizgisiz tablo sütun değildir: sütunda satırlar sütunu doldurur.
  if (!full(left, sides[0]) || !full(right, sides[1])) return null;
  const crossing = segments.filter((segment) => !left.includes(segment) && !right.includes(segment)).sort((a, b) => a.baseline - b.baseline);
  const groups: { segments: Segment[]; bounds: Bounds }[] = [];
  let from = -Infinity;
  for (const stop of [...crossing.map((segment) => segment.baseline), Infinity]) {
    [left, right].forEach((side, index) => {
      const part = side.filter((segment) => segment.baseline > from && segment.baseline < stop);
      if (part.length > 0) groups.push({ segments: part, bounds: sides[index] });
    });
    const row = crossing.filter((segment) => segment.baseline === stop);
    if (row.length > 0) groups.push({ segments: row, bounds });
    from = stop;
  }
  return groups;
}

/** Gövdedeki öğe: sayfa geçişlerinde birleştirmek için ölçüleriyle. */
interface Item {
  block: Block;
  top: number;
  bottom: number;
  built: Built | null;
  /** Araya çizgi, tablo ya da görsel girdi; üstteki paragrafla boşluğu ayrıca hesaplanır. */
  apart?: boolean;
  /** Okuma sırası sayfadaki yerden farklı (sütunlu sayfa): aradaki boşluk hesaplanmaz. */
  loose?: boolean;
}

function pageItems(read: ReadPage, rows: readonly Row[], bounds: Bounds, notes: Set<string>): Item[] {
  const segments = rows.flatMap((row) => row.sources);
  const items: Item[] = [];
  const taken = new Set<Segment>();
  for (const grid of read.grids) {
    const own = segments.filter((segment) => !taken.has(segment) && holds(grid.box, centerOf(segment)));
    own.forEach((segment) => taken.add(segment));
    items.push({ block: gridTable(grid, own, read, bounds), top: grid.box.top, bottom: grid.box.bottom, built: null });
  }
  for (const { box, image } of read.images) {
    const width = box.right - box.left;
    const room = bounds.right - bounds.left;
    const scale = Math.min(1, room / width);
    const centered = near((box.left + box.right) / 2, (bounds.left + bounds.right) / 2, 6);
    const flushRight = !centered && near(box.right, bounds.right, 6) && box.left - bounds.left > room * 0.3;
    const block: Paragraph = {
      ...emptyParagraph(TINY),
      align: centered ? 'center' : flushRight ? 'right' : 'left',
      left: centered || flushRight ? 0 : Math.max(0, Math.min(box.left - bounds.left, room - width * scale)),
      inlines: [{ kind: 'image', image, width: width * scale, height: (box.bottom - box.top) * scale, style: TINY }],
    };
    items.push({ block, top: box.top, bottom: box.bottom, built: null });
  }
  const free = segments.filter((segment) => !taken.has(segment));
  const columns = splitColumns(free, bounds);
  if (columns) {
    notes.add('pdfColumns');
    const top = items.filter((item) => item.top < Math.min(...free.map(topOf)));
    const rest = items.filter((item) => !top.includes(item));
    const texts = columns.flatMap((group) => buildParagraphs(toRows(group.segments), group.bounds).map((built): Item => ({ block: built.paragraph, top: built.top, bottom: built.bottom, built, loose: true })));
    return [...top, ...texts, ...rest.map((item) => ({ ...item, loose: true }))].sort((a, b) => (a.loose || b.loose ? 0 : a.top - b.top));
  }
  // Tablo, görsel ve ayırma çizgisi paragrafı böler.
  const stops = [...items.map((item) => item.top), ...read.rules.map((rule) => rule.at)].sort((a, b) => a - b);
  let group: Row[] = [];
  let at = 0;
  const flush = () => {
    if (group.length > 0) items.push(...buildParagraphs(group, bounds).map((built, index): Item => ({ block: built.paragraph, top: built.top, bottom: built.bottom, built, apart: index === 0 })));
    group = [];
  };
  for (const row of toRows(free)) {
    const middle = row.baseline - row.size * 0.3;
    if (at < stops.length && stops[at] < middle) flush();
    while (at < stops.length && stops[at] < middle) at++;
    group.push(row);
  }
  flush();
  items.sort((a, b) => a.top - b.top);
  // Ayırma çizgisi üstündeki paragrafın alt çizgisi olur.
  for (const rule of read.rules) {
    const border = { width: Math.max(0.5, Math.min(3, rule.width)), color: rule.color };
    const above = [...items].reverse().find((item) => item.bottom <= rule.at + 3);
    const wide = rule.to - rule.from > (bounds.right - bounds.left) * 0.8;
    if (above?.built && rule.at - above.bottom < 14 && wide && above.block.kind === 'paragraph' && !above.block.borders) above.block.borders = { ...NO_BORDERS, bottom: border };
    else {
      const line: Paragraph = { ...emptyParagraph(TINY), left: Math.max(0, rule.from - bounds.left), right: Math.max(0, bounds.right - rule.to), borders: { ...NO_BORDERS, bottom: border } };
      items.push({ block: line, top: rule.at - 1, bottom: rule.at + 1, built: null });
      items.sort((a, b) => a.top - b.top);
    }
  }
  // Metnin arkasındaki renkli şerit paragrafın dolgusu olur.
  for (const item of items) {
    if (!item.built || item.block.kind !== 'paragraph') continue;
    const fill = read.fills.find((box) => box.color !== '#ffffff' && box.bottom - box.top >= (item.bottom - item.top) * 0.9 && box.top <= item.top + 2 && box.bottom >= item.bottom - 2 && box.right - box.left > (bounds.right - bounds.left) * 0.5);
    if (fill) item.block.shade = fill.color;
  }
  return items;
}

/** Öğeler arasındaki boşluğu paragraf boşluğu olarak yazar. */
function spaceItems(items: readonly Item[], start: number): Block[] {
  const blocks: Block[] = [];
  let bottom = start;
  let previous: Item | null = null;
  for (const item of items) {
    const { block } = item;
    if (item.loose) {
      blocks.push(block);
      previous = item;
      continue;
    }
    const room = (item.built?.boxTop ?? item.top) - bottom;
    const gap = Math.max(0, room);
    // Tek satırın aralığı bilinmez, belgenin aralığı varsayılır; üstteki görsele sığmıyorsa daraltılır.
    if (room < 0 && item.built?.rows === 1 && !previous?.built && block.kind === 'paragraph') block.line = { rule: 'auto', value: Math.max(1, block.line.value + room / item.built.natural) };
    if (block.kind === 'paragraph') {
      // Ardışık paragrafların boşluğu satır aralığıyla birlikte hesaplandı.
      if (gap > 2 && (!previous?.built || !item.built || item.apart)) block.before = Math.min(500, gap);
      blocks.push(block);
    } else {
      const last = blocks[blocks.length - 1];
      if (last?.kind === 'paragraph') last.after = Math.max(last.after, gap);
      else if (previous || gap > 4) blocks.push({ ...emptyParagraph(TINY), before: Math.max(0, gap - 2) });
      blocks.push(block);
    }
    bottom = item.built?.boxBottom ?? item.bottom;
    previous = item;
  }
  return blocks;
}

const lastText = (paragraph: Paragraph) => paragraph.inlines.map((inline) => (inline.kind === 'text' ? inline.text : ' ')).join('').trimEnd();

/** Önceki sayfanın son paragrafı bu sayfada sürüyorsa ikisini birleştirir. */
function continues(before: Item | undefined, after: Item | undefined): boolean {
  if (!before?.built || !after?.built || before.block.kind !== 'paragraph' || after.block.kind !== 'paragraph') return false;
  const a = before.block;
  const b = after.block;
  if (after.built.marked || a.align === 'center' || b.align === 'center' || a.align === 'right' || b.align === 'right') return false;
  if (!near(a.mark.size, b.mark.size, 0.6) || before.built.room > after.built.firstWord + a.mark.size * 0.5) return false;
  const start = b.left + b.firstLine;
  if (!near(start, a.left, 2) || (after.built.rows > 1 && b.firstLine !== 0)) return false;
  const next = lastText(b);
  return !/[.:;!?…]["”’)]?$/.test(lastText(a)) || /^\p{Ll}/u.test(next);
}

function sameTable(a: Block | undefined, b: Block | undefined): boolean {
  return a?.kind === 'table' && b?.kind === 'table' && a.widths.length === b.widths.length && a.widths.every((width, index) => near(width, b.widths[index], 2)) && near(a.left, b.left, 2);
}
const rowKey = (row: TableRow) => JSON.stringify(row.cells.map((cell) => cell.blocks.map((block) => (block.kind === 'paragraph' ? lastText(block) : ''))));

function furnitureBlocks(furniture: Furniture, bounds: Bounds, edge: 'top' | 'bottom'): Block[] {
  if (furniture.rows.length === 0 && furniture.images.length === 0) return [];
  const read = { grids: [], images: furniture.images, rules: [], fills: [] } as unknown as ReadPage;
  const items = pageItems(read, furniture.rows, bounds, new Set());
  const start = items[0]?.built?.boxTop ?? items[0]?.top ?? 0;
  const blocks = spaceItems(items, start);
  const target = edge === 'top' ? blocks[blocks.length - 1] : blocks[0];
  if (furniture.rule && target?.kind === 'paragraph') {
    const line = { width: Math.max(0.5, Math.min(3, furniture.rule.width)), color: furniture.rule.color };
    target.borders = { ...NO_BORDERS, [edge === 'top' ? 'bottom' : 'top']: line };
  }
  return blocks;
}

/** Aynı boyutta ardışık sayfalar bir bölümdür. */
function buildSection(pages: Entry[], total: number, notes: Set<string>): FlowSection {
  const { width, height } = pages[0].read;
  const header = takeFurniture(pages, 'top', total);
  const footer = takeFurniture(pages, 'bottom', total);

  // Kenar boşlukları tablo dışındaki satırlardan bulunur.
  const free = pages.flatMap(({ read, rows }) => rows.filter((row) => !read.grids.some((grid) => row.baseline > grid.box.top && row.baseline < grid.box.bottom && row.left >= grid.box.left - 2)));
  const grids = pages.flatMap(({ read }) => read.grids);
  const lefts = (free.length > 0 ? free.map((row) => row.left) : grids.map((grid) => grid.box.left)).concat(pages.flatMap(({ read }) => read.images.map(({ box }) => box.left)));
  const rights = (free.length > 0 ? free.map((row) => row.right) : grids.map((grid) => grid.box.right)).concat(grids.map((grid) => grid.box.right - 6));
  const clamp = (value: number, fallback: number) => (Number.isFinite(value) ? Math.max(14, Math.min(100, value)) : fallback);
  const left = clamp(Math.min(...lefts), 70);
  // Sağ kenara ulaşan satır yoksa (kısa belge) sol kenar boşluğu aynalanır.
  const right = Math.min(clamp(width - Math.max(...rights), left), Math.max(left, 14));
  const bounds = { left, right: width - right };
  const furnitureBottom = Math.max(0, ...header.rows.map((row) => row.bottom), ...header.images.map(({ box }) => box.bottom));
  const furnitureTop = Math.min(height, ...footer.rows.map((row) => row.top), ...footer.images.map(({ box }) => box.top));
  const perPage = pages.map(({ read, rows }) => pageItems(read, rows, bounds, notes));
  const tops = perPage.flatMap((items) => (items.length > 0 ? [Math.min(...items.map((item) => item.built?.boxTop ?? item.top))] : []));
  const bottoms = perPage.flatMap((items) => (items.length > 0 ? [Math.max(...items.map((item) => item.bottom))] : []));
  const top = Math.max(furnitureBottom + 2, Math.min(clamp(Math.min(...tops), 70), 100));
  const bottomEdge = Math.min(furnitureTop - 2, Math.max(height - 100, Math.min(height - 14, Math.max(...bottoms))));

  const blocks: Block[] = [];
  let previous: Item[] = [];
  perPage.forEach((items, index) => {
    if (items.length === 0) return;
    const before = previous[previous.length - 1];
    const [first] = items;
    const full = before !== undefined && before.bottom > bottomEdge - 42;
    const last = blocks[blocks.length - 1];
    const page = spaceItems(items, top);
    if (index > 0 && previous.length > 0) {
      const [head] = page;
      if (last?.kind === 'paragraph' && head.kind === 'paragraph' && first.block === head && continues(before, first)) {
        const text = lastText(last);
        const tail = last.inlines[last.inlines.length - 1];
        const next = head.inlines[0];
        if (tail?.kind === 'text' && /\p{Ll}{2}-$/u.test(text) && next?.kind === 'text' && /^\p{Ll}{2}/u.test(next.text)) tail.text = tail.text.replace(/-$/, '');
        else last.inlines.push({ kind: 'text', text: ' ', style: last.mark } satisfies Inline);
        last.inlines.push(...head.inlines);
        page.shift();
      } else if (full && last?.kind === 'table' && sameTable(last, first.block) && page.includes(first.block)) {
        // Sayfa sonunda bölünmüş tablo tek tablodur; yinelenen başlık satırı bir kez yazılır.
        const next = first.block as Table;
        const repeated = next.rows.length > 1 && rowKey(next.rows[0]) === rowKey(last.rows[0]) && rowKey(next.rows[0]).replace(/[^\p{L}]/gu, '').length > 0;
        if (repeated) last.rows[0].header = true;
        last.rows.push(...(repeated ? next.rows.slice(1) : next.rows));
        page.splice(0, page.indexOf(next) + 1);
      } else if (head.kind === 'paragraph') {
        if (full) head.before = Math.min(head.before, 24);
        else head.pageBreakBefore = true;
      } else page.unshift({ ...emptyParagraph(TINY), pageBreakBefore: !full });
    }
    blocks.push(...page);
    previous = items;
  });

  const headerBlocks = furnitureBlocks(header, bounds, 'top');
  const footerBlocks = furnitureBlocks(footer, bounds, 'bottom');
  // Sağa dayalı satır yoksa kenara küçük bir pay bırakılır: yazı tipi farkı satırı bölmesin.
  const aligned = (list: readonly Block[]): boolean => list.some((block) => (block.kind === 'table' ? true : block.align === 'justify' || block.align === 'right' || block.tabs.some((tab) => tab.align === 'right')));
  const ease = aligned(blocks) || aligned(headerBlocks) || aligned(footerBlocks) ? 0 : Math.min(4, right - 10);
  const headerTop = Math.min(...header.rows.map((row) => row.top), ...header.images.map(({ box }) => box.top), top);
  const footerBottom = Math.max(...footer.rows.map((row) => row.bottom), ...footer.images.map(({ box }) => box.bottom), 0);
  const hasFirst = header.from > 0 || footer.from > 0;
  return {
    page: { width, height },
    margins: {
      top,
      right: right - ease,
      // Yazı tipi farkından doğan birkaç puntoluk taşma yeni sayfa açmasın.
      bottom: Math.max(10, height - bottomEdge - 8),
      left,
      header: headerBlocks.length > 0 ? Math.max(10, headerTop) : Math.min(35, top),
      footer: Math.max(10, footerBottom > 0 ? height - footerBottom : 20),
    },
    header: headerBlocks,
    footer: footerBlocks,
    first: hasFirst ? { header: header.from > 0 ? [] : headerBlocks, footer: footer.from > 0 ? [] : footerBlocks } : null,
    blocks,
  };
}

/** PDF'i ortak belgeye çevirir. */
export function buildFlow({ pages, images }: ReadPdfResult, notes: Set<string>): FlowDocument {
  const total = pages.length;
  const groups: Entry[][] = [];
  for (const [index, read] of pages.entries()) {
    const entry: Entry = { read, rows: toRows(read.segments), order: index + 1 };
    const last = groups[groups.length - 1];
    if (last && near(last[0].read.width, read.width, 2) && near(last[0].read.height, read.height, 2)) last.push(entry);
    else groups.push([entry]);
  }
  return { sections: groups.map((group) => buildSection(group, total, notes)), images };
}
