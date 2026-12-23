import {
  PDFArray,
  PDFDict,
  PDFName,
  PDFOperator,
  PDFOperatorNames,
  popGraphicsState,
  pushGraphicsState,
  setGraphicsState,
  type PDFDocument,
  type PDFHexString,
  type PDFPage,
  type PDFRef,
} from 'pdf-lib';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { removeUnusedObjects } from './cleanup';
import { formatNumber } from './content-stream';
import { describeLines, readPageText, TextEditor } from './edit-text';
import {
  arrowParts,
  EDITOR_ASCENT,
  EDITOR_LINE_HEIGHT,
  ellipsePath,
  FOSFOR_OPACITY,
  smoothInk,
  type EditorItem,
  type PageEdit,
  type PageLine,
  type Point,
  type Rect,
  type Segment,
} from './editor-model';
import { FlowFonts, type TextStyle } from './flow';
import { visibleSize, type Size } from './geometry';
import { prepareImage } from './images';
import { assertInputLimits } from './limits';
import { assertPdfSignature, loadPdf, savePdf } from './load';
import { extractPages } from './pages';
import { readRuns } from './page-text';
import { getPdfJs, mapPdfJsError } from './pdfjs';
import { getRaster } from './raster';
import { renderEach } from './render';
import { createCheckpoint, percentOf, toEngineError } from './runtime';
import { applyStamp, imageOperators, pageFrame, parseColor, uniqueName, type Resources } from './stamp';
import { PdfEngineError, type EngineContext, type PdfOutput } from './types';

// PDF düzenleyici: çizim, yazı, görsel, şekil, örtü, karartma ve var olan yazıyı silme/değiştirme.

const REDACT_DPI = 200;
const MAX_IMAGE_SIDE = 3000;
const MAX_ITEMS = 5000;

async function openWithPdfJs<T>(input: Uint8Array, work: (doc: PDFDocumentProxy, pdfjs: Awaited<ReturnType<typeof getPdfJs>>) => Promise<T>): Promise<T> {
  const pdfjs = await getPdfJs();
  let options: Record<string, unknown> = {};
  try {
    options = getRaster().documentOptions(() => {});
  } catch {
    // Metin okumak için tuval gerekmez.
  }
  // pdf.js verilen belleğin sahipliğini alır; kopya verilir.
  const task = pdfjs.getDocument({ data: new Uint8Array(input), isEvalSupported: false, fontExtraProperties: true, ...options });
  try {
    const doc = await task.promise.catch((error: unknown) => {
      throw mapPdfJsError(error);
    });
    return await work(doc, pdfjs);
  } catch (error) {
    throw toEngineError(error);
  } finally {
    await task.destroy();
  }
}

export interface PageLines {
  lines: PageLine[];
  /** Yazılar okunamadı ya da güvenle değiştirilemiyor. */
  locked: boolean;
}

/** Sayfadaki yazı satırları: düzenleyicide tıklanabilir kutular. */
export async function readPageLines(input: Uint8Array, { page }: { page: number }, ctx: EngineContext): Promise<PageLines> {
  assertInputLimits([input]);
  assertPdfSignature(input);
  if (ctx.signal.aborted) throw new PdfEngineError('ABORTED');
  const doc = await loadPdf(input);
  if (!Number.isInteger(page) || page < 1 || page > doc.getPageCount()) throw new PdfEngineError('INVALID_RANGE', { reason: 'outOfBounds' });
  return openWithPdfJs(input, async (proxy, pdfjs) => {
    try {
      const node = doc.getPage(page - 1);
      return { lines: describeLines(await readPageText(pdfjs, await proxy.getPage(page), node), node), locked: false };
    } catch (error) {
      if (error instanceof PdfEngineError && error.code === 'TEXT_NOT_EDITABLE') return { lines: [], locked: true };
      throw error;
    }
  });
}

/** Tek sayfayı ayırır; önizleme büyük belgede de her değişiklikte yalnızca bu küçük dosyayla çalışır. */
export function isolatePage(input: Uint8Array, { page }: { page: number }, ctx: EngineContext): Promise<PdfOutput> {
  return extractPages(input, { pages: [page] }, ctx);
}

// --- Çizim komutları --------------------------------------------------------------------------

const op = (name: PDFOperatorNames, ...values: number[]) => PDFOperator.of(name, values.map(formatNumber));

function strokeColor(color: string): PDFOperator {
  const { red, green, blue } = parseColor(color);
  return op(PDFOperatorNames.StrokingColorRgb, red, green, blue);
}
function fillColor(color: string): PDFOperator {
  const { red, green, blue } = parseColor(color);
  return op(PDFOperatorNames.NonStrokingColorRgb, red, green, blue);
}

function pathOperators({ from, segments }: { from: Point; segments: readonly Segment[] }, height: number): PDFOperator[] {
  return [
    op(PDFOperatorNames.MoveTo, from[0], height - from[1]),
    ...segments.map(({ c1, c2, to }) =>
      c1 && c2
        ? op(PDFOperatorNames.AppendBezierCurve, c1[0], height - c1[1], c2[0], height - c2[1], to[0], height - to[1])
        : op(PDFOperatorNames.LineTo, to[0], height - to[1]),
    ),
  ];
}

const boxOperator = ({ left, top, width, height }: Rect, page: Size) => op(PDFOperatorNames.AppendRectangle, left, page.height - top - height, width, height);

function numbersOf(item: EditorItem): number[] {
  if ('points' in item) return [item.width, ...item.points.flat()];
  if ('text' in item) return [item.left, item.top, item.fontSize];
  if ('from' in item) return [...item.from, ...item.to, item.stroke];
  return [item.left, item.top, item.width, item.height];
}

function assertItem(item: EditorItem): void {
  const numbers = numbersOf(item);
  if (numbers.length < 3 || !numbers.every(Number.isFinite)) throw new PdfEngineError('INVALID_OPTIONS', { reason: 'item' });
}

interface Drawing {
  fonts: FlowFonts;
  images: readonly { name: PDFName; ref: PDFRef }[];
  resources: Required<Resources>;
  marker: { name: PDFName; ref: PDFRef };
}

async function itemOperators(item: EditorItem, page: Size, drawing: Drawing): Promise<PDFOperator[]> {
  const { height } = page;
  switch (item.kind) {
    case 'kalem':
    case 'fosfor': {
      const marker = item.kind === 'fosfor';
      if (marker) drawing.resources.states.set(drawing.marker.name, drawing.marker.ref);
      return [
        ...(marker ? [setGraphicsState(drawing.marker.name)] : []),
        strokeColor(item.color),
        op(PDFOperatorNames.SetLineWidth, item.width),
        op(PDFOperatorNames.SetLineCapStyle, 1),
        op(PDFOperatorNames.SetLineJoinStyle, 1),
        ...pathOperators(smoothInk(item.points), height),
        op(PDFOperatorNames.StrokePath),
      ];
    }
    case 'cizgi':
    case 'ok': {
      const arrow = item.kind === 'ok' ? arrowParts(item.from, item.to, item.stroke) : null;
      return [
        strokeColor(item.color),
        op(PDFOperatorNames.SetLineWidth, item.stroke),
        op(PDFOperatorNames.SetLineCapStyle, 1),
        ...pathOperators({ from: item.from, segments: [{ to: arrow?.end ?? item.to }] }, height),
        op(PDFOperatorNames.StrokePath),
        ...(arrow
          ? [fillColor(item.color), ...pathOperators({ from: arrow.head[0], segments: arrow.head.slice(1).map((to) => ({ to })) }, height), op(PDFOperatorNames.ClosePath), op(PDFOperatorNames.FillNonZero)]
          : []),
      ];
    }
    case 'dikdortgen':
      return [strokeColor(item.color), op(PDFOperatorNames.SetLineWidth, item.stroke), boxOperator(item, page), op(PDFOperatorNames.StrokePath)];
    case 'elips':
      return [strokeColor(item.color), op(PDFOperatorNames.SetLineWidth, item.stroke), ...pathOperators(ellipsePath(item), height), op(PDFOperatorNames.ClosePath), op(PDFOperatorNames.StrokePath)];
    case 'ortu':
    case 'karart':
      return [fillColor(item.color), boxOperator(item, page), op(PDFOperatorNames.FillNonZero)];
    case 'gorsel': {
      const image = drawing.images[item.image];
      if (!image) throw new PdfEngineError('INVALID_OPTIONS', { reason: 'image' });
      drawing.resources.images.set(image.name, image.ref);
      return imageOperators(image.name, { x: item.left, y: height - item.top - item.height, width: item.width, height: item.height });
    }
    case 'yazi': {
      const style: TextStyle = { family: item.family, bold: item.bold, italic: item.italic, size: item.fontSize, color: item.color, underline: false, strike: false, highlight: null, raise: null };
      const operators: PDFOperator[] = [fillColor(item.color)];
      const lines = item.text.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n');
      for (let i = 0; i < lines.length; i++) {
        await drawing.fonts.prepareText(lines[i], style);
        let left = item.left;
        const baseline = height - item.top - (i * EDITOR_LINE_HEIGHT + EDITOR_ASCENT) * item.fontSize;
        for (const part of drawing.fonts.split(lines[i], style)) {
          const { font, name } = drawing.fonts.get(part.style);
          drawing.resources.fonts.set(name, font.ref);
          operators.push(
            op(PDFOperatorNames.BeginText),
            PDFOperator.of(PDFOperatorNames.SetFontAndSize, [name, formatNumber(item.fontSize)]),
            op(PDFOperatorNames.SetTextMatrix, 1, 0, 0, 1, left, baseline),
            PDFOperator.of(PDFOperatorNames.ShowText, [font.encodeText(part.text) as PDFHexString]),
            op(PDFOperatorNames.EndText),
          );
          left += font.widthOfTextAtSize(part.text, item.fontSize);
        }
      }
      return operators;
    }
  }
}

// --- Karartma ---------------------------------------------------------------------------------

/** Karartılan sayfadaki form alanlarının değeri belgede kalmasın. */
function clearFields(page: PDFPage): void {
  const annots = page.node.lookup(PDFName.of('Annots'));
  if (annots instanceof PDFArray) {
    for (let i = 0; i < annots.size(); i++) {
      let field = annots.lookup(i);
      for (let depth = 0; field instanceof PDFDict && depth < 20; depth++) {
        for (const key of ['V', 'DV', 'RV', 'AP', 'Contents', 'RC', 'TU', 'Opt']) field.delete(PDFName.of(key));
        field = field.lookup(PDFName.of('Parent'));
      }
    }
  }
}

/** Sayfayı, üstündeki siyah kutularla birlikte görüntüye çevirir: altındaki yazı ve görseller dosyada kalmaz. */
async function flattenPages(input: Uint8Array, pages: readonly number[], ctx: EngineContext, from: number, to: number): Promise<PDFDocument> {
  const doc = await loadPdf(input);
  // Yapı ağacı ve yer imleri sayfadaki metnin kopyasını taşıyabilir.
  for (const key of ['StructTreeRoot', 'MarkInfo']) doc.catalog.delete(PDFName.of(key));
  await renderEach(input, { dpi: REDACT_DPI, format: 'jpg', quality: 0.9, pages: [...pages] }, { signal: ctx.signal, onProgress: (percent) => ctx.onProgress(Math.round(percentOf(percent, 100, from, to))) }, async (rendered) => {
    const page = doc.getPage(rendered.page - 1);
    clearFields(page);
    const image = await doc.embedJpg(rendered.bytes);
    await image.embed();
    const { node } = page;
    for (const key of ['Annots', 'Contents', 'Resources', 'Thumb', 'Metadata', 'PieceInfo', 'B', 'AA', 'StructParents', 'CropBox', 'BleedBox', 'TrimBox', 'ArtBox', 'UserUnit', 'Group']) node.delete(PDFName.of(key));
    // Görüntü zaten dik çizildi; sayfa görünen ölçüsünü alır.
    node.set(PDFName.of('MediaBox'), doc.context.obj([0, 0, rendered.width, rendered.height]));
    node.set(PDFName.of('CropBox'), doc.context.obj([0, 0, rendered.width, rendered.height]));
    node.set(PDFName.of('Rotate'), doc.context.obj(0));
    const name = PDFName.of('LexSayfa');
    node.set(PDFName.of('Resources'), doc.context.obj({ XObject: { LexSayfa: image.ref } }));
    node.set(PDFName.of('Contents'), doc.context.register(doc.context.contentStream(imageOperators(name, { x: 0, y: 0, width: rendered.width, height: rendered.height }))));
  });
  return doc;
}

// --- İşlem ------------------------------------------------------------------------------------

const countChars = (texts: readonly string[], counts = new Map<string, number>(), step = 1) => {
  for (const char of texts.join('').normalize('NFKC')) if (!/\s/.test(char)) counts.set(char, (counts.get(char) ?? 0) + step);
  return counts;
};

/** Sayfadaki yazıları siler/değiştirir ve sonucu yeniden okuyarak doğrular. */
async function editTexts(input: Uint8Array, edits: readonly PageEdit[], checkpoint: (percent: number) => Promise<void>): Promise<Uint8Array> {
  const doc = await loadPdf(input);
  const fonts = new FlowFonts(doc, `LexD${Date.now().toString(36)}`);
  const expected = new Map<number, Map<string, number>>();
  await openWithPdfJs(input, async (proxy, pdfjs) => {
    for (let i = 0; i < edits.length; i++) {
      const { page, lines } = edits[i];
      const target = doc.getPage(page - 1);
      const text = await readPageText(pdfjs, await proxy.getPage(page), target);
      const editor = new TextEditor(doc, target, text, fonts);
      const known = new Set(describeLines(text, target).map((line) => line.id));
      for (const line of lines) {
        if (!known.has(line.id)) throw new PdfEngineError('TEXT_NOT_EDITABLE', { reason: 'line' });
        await editor.apply(line);
      }
      const result = editor.finish(lines.map((line) => line.original));
      const counts = countChars(text.runs.flatMap((run) => run.glyphs.map((glyph) => glyph.text)));
      countChars(result.removed, counts, -1);
      expected.set(page, countChars(result.added, counts));
      if (result.operators.length > 0) {
        target.node.normalize();
        for (const [name, ref] of result.fonts) target.node.setFontDictionary(name, ref);
        target.node.addContentStream(doc.context.register(doc.context.flateStream(`q\n${result.operators.join('\n')}\nQ`)));
      }
      await checkpoint(percentOf(i + 1, edits.length, 5, 30));
    }
  });
  // Silinen yazının eski içeriği dosyada artık kalmasın.
  removeUnusedObjects(doc);
  const bytes = await savePdf(doc);
  // Çıkması gereken harfler çıktı mı, kalanların hepsi yerinde mi? Değilse dosya kullanıcıya verilmez.
  await openWithPdfJs(bytes, async (proxy, pdfjs) => {
    for (const [page, counts] of expected) {
      const { runs } = await readRuns(pdfjs, await proxy.getPage(page));
      const actual = countChars(runs.flatMap((run) => run.glyphs.map((glyph) => glyph.text)));
      for (const char of new Set([...actual.keys(), ...counts.keys()])) {
        if ((actual.get(char) ?? 0) !== (counts.get(char) ?? 0)) throw new PdfEngineError('TEXT_NOT_EDITABLE', { reason: 'verify', page });
      }
    }
  });
  return bytes;
}

/** inputs: [pdf, görsel, görsel, …] */
export async function editPdf(inputs: Uint8Array[], options: { pages: PageEdit[] }, ctx: EngineContext): Promise<PdfOutput> {
  assertInputLimits(inputs);
  const [input, ...imageBytes] = inputs;
  const edits = options.pages.filter((page) => page.items.length > 0 || page.lines.length > 0);
  if (!input || edits.length === 0) throw new PdfEngineError('INVALID_OPTIONS', { reason: 'empty' });
  if (edits.reduce((sum, page) => sum + page.items.length, 0) > MAX_ITEMS) throw new PdfEngineError('INVALID_OPTIONS', { reason: 'item' });
  for (const page of edits) page.items.forEach(assertItem);
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  let doc = await loadPdf(input);
  const pageCount = doc.getPageCount();
  if (edits.some(({ page }) => !Number.isInteger(page) || page < 1 || page > pageCount)) throw new PdfEngineError('INVALID_RANGE', { reason: 'outOfBounds' });

  let bytes = input;
  const textPages = edits.filter((page) => page.lines.length > 0);
  if (textPages.length > 0) {
    bytes = await editTexts(input, textPages, checkpoint);
    await checkpoint(35);
    doc = await loadPdf(bytes);
  }
  const drawn = edits.filter((page) => page.items.length > 0);
  if (drawn.length === 0) {
    await checkpoint(100);
    return { bytes, pageCount };
  }

  const fonts = new FlowFonts(doc, `LexD${Date.now().toString(36)}`);
  const images: { name: PDFName; ref: PDFRef }[] = [];
  for (let i = 0; i < imageBytes.length; i++) {
    const prepared = await prepareImage(imageBytes[i], { format: 'auto', maxSide: MAX_IMAGE_SIDE });
    const image = prepared.format === 'png' ? await doc.embedPng(prepared.bytes) : await doc.embedJpg(prepared.bytes);
    await image.embed();
    images.push({ name: uniqueName('LexGorsel'), ref: image.ref });
    await checkpoint(percentOf(i + 1, imageBytes.length, 35, 50));
  }
  const marker = { name: uniqueName('LexFosfor'), ref: doc.context.register(doc.context.obj({ Type: 'ExtGState', BM: 'Multiply', CA: FOSFOR_OPACITY, ca: FOSFOR_OPACITY })) };
  for (let i = 0; i < drawn.length; i++) {
    const { page, items } = drawn[i];
    const resources: Required<Resources> = { fonts: new Map(), images: new Map(), states: new Map() };
    const size = visibleSize(pageFrame(doc.getPage(page - 1)));
    const operators: PDFOperator[] = [];
    // Karartma kutuları en üstte kalır.
    for (const item of [...items.filter((entry) => entry.kind !== 'karart'), ...items.filter((entry) => entry.kind === 'karart')]) {
      operators.push(pushGraphicsState(), ...(await itemOperators(item, size, { fonts, images, resources, marker })), popGraphicsState());
    }
    await applyStamp(doc, { pages: [page], layer: 'ust', resources, paint: () => operators }, checkpoint, percentOf(i, drawn.length, 50, 65), percentOf(i + 1, drawn.length, 50, 65));
  }
  bytes = await savePdf(doc);
  await checkpoint(75);

  const redacted = drawn.filter(({ items }) => items.some((item) => item.kind === 'karart')).map(({ page }) => page);
  if (redacted.length > 0) {
    const flat = await flattenPages(bytes, redacted, ctx, 75, 95);
    removeUnusedObjects(flat);
    bytes = await savePdf(flat);
  }
  await checkpoint(100);
  return { bytes, pageCount };
}
