import {
  beginText,
  concatTransformationMatrix,
  drawObject,
  endText,
  PDFArray,
  PDFName,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setFillingColor,
  setFontAndSize,
  setGraphicsState,
  setTextMatrix,
  showText,
  type PDFDocument,
  type PDFFont,
  type PDFOperator,
  type PDFPage,
  type PDFRef,
} from 'pdf-lib';
import { findUnsupportedCharacters } from './charset';
import { embedStampFont } from './fonts';
import { visibleSize, visibleToRaw, type Box, type PageFrame, type Size } from './geometry';
import { prepareImage } from './images';
import { assertInputLimits } from './limits';
import { loadPdf, normalizeRotation, savePdf } from './load';
import { createCheckpoint, percentOf } from './runtime';
import {
  cleanStampText,
  fitInside,
  LINE_HEIGHT,
  pageNumberText,
  placeFree,
  placePageNumber,
  placeWatermark,
  TEXT_DESCENT,
  textBoxSize,
  type FreePosition,
  type NumberingOptions,
  type NumberPosition,
  type WatermarkPosition,
} from './stamp-layout';
import { PdfEngineError, type EngineContext, type PdfOutput } from './types';

// İşaretleme: filigran, sayfa numarası, metin ve imza. Hepsi "görünen" düzlemde yerleştirilir;
// döndürülmüş ya da kırpılmış sayfadaki çeviri tek matristedir (geometry.ts → visibleToRaw).

function normalizedBox({ x, y, width, height }: Box): Box {
  return { x: Math.min(x, x + width), y: Math.min(y, y + height), width: Math.abs(width), height: Math.abs(height) };
}

/** Sayfanın görünen kutusu: pdf.js ile aynı kural (CropBox ∩ MediaBox; kesişim boşsa MediaBox). */
export function pageFrame(page: PDFPage): PageFrame {
  const media = normalizedBox(page.getMediaBox());
  const crop = normalizedBox(page.getCropBox());
  const x = Math.max(media.x, crop.x);
  const y = Math.max(media.y, crop.y);
  const width = Math.min(media.x + media.width, crop.x + crop.width) - x;
  const height = Math.min(media.y + media.height, crop.y + crop.height) - y;
  const angle = page.getRotation().angle;
  const rotation = angle % 90 === 0 ? normalizeRotation(angle) : 0;
  return width > 0 && height > 0 ? { x, y, width, height, rotation } : { ...media, rotation };
}

/**
 * Kaynak adı çalıştırma başına benzersizdir. pdf-lib'in addRandomSuffix'i sabit tohumludur: aynı belgeyi
 * ikinci kez damgalayınca aynı adı üretir ve ilk damganın yazı tipini ezerdi.
 */
export function uniqueName(prefix: string): PDFName {
  return PDFName.of(`${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`);
}

/** Çizimin sayfaya eklenecek kaynakları. */
export interface Resources {
  fonts?: Map<PDFName, PDFRef>;
  images?: Map<PDFName, PDFRef>;
  states?: Map<PDFName, PDFRef>;
}

interface StampJob {
  pages: readonly number[];
  layer: 'ust' | 'alt';
  resources: Resources;
  /** Görünen düzlemde çizim komutları. */
  paint: (size: Size, page: number) => PDFOperator[];
}

function checkPages(pages: readonly number[], pageCount: number): void {
  if (pages.length === 0) throw new PdfEngineError('INVALID_RANGE', { reason: 'empty' });
  for (const page of pages) {
    if (!Number.isInteger(page) || page < 1 || page > pageCount) throw new PdfEngineError('INVALID_RANGE', { reason: 'outOfBounds' });
  }
}

export async function applyStamp(doc: PDFDocument, job: StampJob, checkpoint: (percent: number) => Promise<void>, from: number, to: number): Promise<void> {
  checkPages(job.pages, doc.getPageCount());
  const pages = doc.getPages();
  for (let i = 0; i < job.pages.length; i++) {
    const page = pages[job.pages[i] - 1];
    const frame = pageFrame(page);
    const operators = job.paint(visibleSize(frame), job.pages[i]);
    if (operators.length > 0) {
      // İçerik dizisi başka bir sayfayla ortak olabilir; kopyalanmazsa damga iki kez basılır.
      const original = page.node.Contents();
      if (original instanceof PDFArray) page.node.set(PDFName.of('Contents'), doc.context.obj(original.asArray()));
      // normalize(): var olan içerik q…Q arasına alınır, kendi dönüşümü bizim çizime sızmaz.
      page.node.normalize();
      for (const [name, ref] of job.resources.fonts ?? []) page.node.setFontDictionary(name, ref);
      for (const [name, ref] of job.resources.images ?? []) page.node.setXObject(name, ref);
      for (const [name, ref] of job.resources.states ?? []) page.node.setExtGState(name, ref);
      const stream = doc.context.contentStream([
        pushGraphicsState(),
        concatTransformationMatrix(...visibleToRaw(frame)),
        ...operators,
        popGraphicsState(),
      ]);
      const ref = doc.context.register(stream);
      const contents = page.node.Contents();
      if (job.layer === 'alt' && contents instanceof PDFArray) contents.insert(0, ref);
      else page.node.addContentStream(ref);
    }
    await checkpoint(percentOf(i + 1, job.pages.length, from, to));
  }
}

async function finish(doc: PDFDocument, checkpoint: (percent: number) => Promise<void>): Promise<PdfOutput> {
  const bytes = await savePdf(doc);
  await checkpoint(100);
  return { bytes, pageCount: doc.getPageCount() };
}

/** "#rrggbb" → pdf-lib rengi. */
export function parseColor(value: string) {
  const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value);
  if (!match) throw new PdfEngineError('INVALID_OPTIONS', { reason: 'color' });
  const [red, green, blue] = match.slice(1).map((part) => Number.parseInt(part, 16) / 255);
  return rgb(red, green, blue);
}

function prepareText(text: string): string {
  const clean = cleanStampText(text);
  if (clean.trim().length === 0) throw new PdfEngineError('INVALID_OPTIONS', { reason: 'text' });
  if (findUnsupportedCharacters(clean).length > 0) throw new PdfEngineError('INVALID_OPTIONS', { reason: 'glyph' });
  return clean;
}

const measureWith = (font: PDFFont) => (line: string) => font.widthOfTextAtSize(line, 1);

/** Sol alt köşesi (x, y) olan kutuya satırları yazar. */
function textOperators(font: PDFFont, name: PDFName, lines: readonly string[], box: { x: number; y: number }, fontSize: number, color: string): PDFOperator[] {
  const operators = [setFillingColor(parseColor(color))];
  lines.forEach((line, index) => {
    if (line.length === 0) return;
    const baseline = box.y + ((lines.length - 1 - index) * LINE_HEIGHT + TEXT_DESCENT) * fontSize;
    operators.push(beginText(), setFontAndSize(name, fontSize), setTextMatrix(1, 0, 0, 1, box.x, baseline), showText(font.encodeText(line)), endText());
  });
  return operators;
}

export const imageOperators = (name: PDFName, box: Box): PDFOperator[] => [
  pushGraphicsState(),
  concatTransformationMatrix(box.width, 0, 0, box.height, box.x, box.y),
  drawObject(name),
  popGraphicsState(),
];

/** Damga görselleri bu kenardan büyükse küçültülür; baskıda 300 DPI'da ~17 cm'ye yeter. */
const STAMP_IMAGE_SIDE = 2000;

async function embedStampImage(doc: PDFDocument, bytes: Uint8Array) {
  const prepared = await prepareImage(bytes, { format: 'png', maxSide: STAMP_IMAGE_SIDE });
  const image = await doc.embedPng(prepared.bytes);
  await image.embed();
  return { name: uniqueName('LexGorsel'), ref: image.ref, aspect: prepared.height / prepared.width };
}

const allPages = (doc: PDFDocument) => Array.from({ length: doc.getPageCount() }, (_, index) => index + 1);

// --- Filigran ---------------------------------------------------------------------------------

export interface WatermarkOptions {
  content:
    | { kind: 'metin'; text: string; fontSize: number; bold: boolean; color: string }
    /** Görsel ikinci girdidir; genişlik sayfa eninin yüzdesidir. */
    | { kind: 'gorsel'; widthPercent: number };
  /** 0,05 – 1 */
  opacity: number;
  /** -90 – 90 derece; pozitif değer sağ tarafı yukarı kaldırır. Çapraz konumda kullanılmaz. */
  angle: number;
  position: WatermarkPosition;
  layer: 'ust' | 'alt';
  /** null: tüm sayfalar. */
  pages: number[] | null;
}

export async function addWatermark(inputs: Uint8Array[], options: WatermarkOptions, ctx: EngineContext): Promise<PdfOutput> {
  assertInputLimits(inputs);
  if (!(options.opacity >= 0.05 && options.opacity <= 1) || !(Math.abs(options.angle) <= 90)) {
    throw new PdfEngineError('INVALID_OPTIONS', { reason: 'watermark' });
  }
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const doc = await loadPdf(inputs[0]);
  await checkpoint(15);
  const stateName = uniqueName('LexSaydam');
  const state = doc.context.register(doc.context.obj({ Type: 'ExtGState', ca: options.opacity, CA: options.opacity }));
  const resources: Resources = { states: new Map([[stateName, state]]) };

  let measure: (page: Size) => Size;
  let draw: (scale: number, box: Box) => PDFOperator[];
  const { content } = options;
  if (content.kind === 'metin') {
    const font = await embedStampFont(doc, content.bold);
    const name = uniqueName('LexYazi');
    resources.fonts = new Map([[name, font.ref]]);
    const text = textBoxSize(prepareText(content.text), content.fontSize, measureWith(font));
    measure = () => text;
    draw = (scale, box) => textOperators(font, name, text.lines, box, content.fontSize * scale, content.color);
  } else {
    if (!inputs[1]) throw new PdfEngineError('INVALID_OPTIONS', { reason: 'image' });
    const image = await embedStampImage(doc, inputs[1]);
    const { name } = image;
    resources.images = new Map([[name, image.ref]]);
    measure = (page) => {
      const width = (page.width * content.widthPercent) / 100;
      return { width, height: width * image.aspect };
    };
    draw = (_scale, box) => imageOperators(name, box);
  }

  await applyStamp(
    doc,
    {
      pages: options.pages ?? allPages(doc),
      layer: options.layer,
      resources,
      paint: (size) => {
        const place = placeWatermark(size, measure(size), options);
        const angle = (place.angle * Math.PI) / 180;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        return [
          setGraphicsState(stateName),
          concatTransformationMatrix(cos, sin, -sin, cos, place.centerX, place.centerY),
          ...draw(place.scale, { x: -place.width / 2, y: -place.height / 2, width: place.width, height: place.height }),
        ];
      },
    },
    checkpoint,
    20,
    85,
  );
  return finish(doc, checkpoint);
}

// --- Sayfa numarası ---------------------------------------------------------------------------

export interface PageNumberOptions extends NumberingOptions {
  position: NumberPosition;
  marginMm: number;
  fontSize: number;
}

export async function addPageNumbers(input: Uint8Array, options: PageNumberOptions, ctx: EngineContext): Promise<PdfOutput> {
  assertInputLimits([input]);
  if (!Number.isInteger(options.start) || options.start < 0) throw new PdfEngineError('INVALID_OPTIONS', { reason: 'start' });
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const doc = await loadPdf(input);
  await checkpoint(15);
  const font = await embedStampFont(doc, false);
  const name = uniqueName('LexYazi');
  const measure = measureWith(font);
  const pageCount = doc.getPageCount();
  await applyStamp(
    doc,
    {
      pages: allPages(doc),
      layer: 'ust',
      resources: { fonts: new Map([[name, font.ref]]) },
      paint: (size, page) => {
        const text = pageNumberText(page, pageCount, options);
        if (text === null) return [];
        const box = placePageNumber(size, measure(text) * options.fontSize, options);
        return textOperators(font, name, [text], box, options.fontSize, '#000000');
      },
    },
    checkpoint,
    20,
    85,
  );
  return finish(doc, checkpoint);
}

// --- Metin ve kaşe ----------------------------------------------------------------------------

export interface TextStamp extends FreePosition {
  text: string;
  fontSize: number;
  bold: boolean;
  color: string;
  /** null: tüm sayfalar. */
  page: number | null;
}

export async function addTexts(input: Uint8Array, options: { items: TextStamp[] }, ctx: EngineContext): Promise<PdfOutput> {
  assertInputLimits([input]);
  if (options.items.length === 0) throw new PdfEngineError('INVALID_OPTIONS', { reason: 'text' });
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const doc = await loadPdf(input);
  await checkpoint(15);
  const fonts = new Map<boolean, { font: PDFFont; name: PDFName }>();
  for (let i = 0; i < options.items.length; i++) {
    const item = options.items[i];
    let entry = fonts.get(item.bold);
    if (!entry) {
      entry = { font: await embedStampFont(doc, item.bold), name: uniqueName('LexYazi') };
      fonts.set(item.bold, entry);
    }
    const { font, name } = entry;
    const text = textBoxSize(prepareText(item.text), item.fontSize, measureWith(font));
    await applyStamp(
      doc,
      {
        pages: item.page === null ? allPages(doc) : [item.page],
        layer: 'ust',
        resources: { fonts: new Map([[name, font.ref]]) },
        paint: (size) => textOperators(font, name, text.lines, placeFree(size, text, item), item.fontSize, item.color),
      },
      checkpoint,
      percentOf(i, options.items.length, 20, 85),
      percentOf(i + 1, options.items.length, 20, 85),
    );
  }
  return finish(doc, checkpoint);
}

// --- İmza görseli -----------------------------------------------------------------------------

export interface SignatureStamp extends FreePosition {
  /** Punto. Yükseklik görselin oranından gelir. */
  width: number;
  page: number | null;
}

/** inputs: [pdf, imza görseli] */
export async function addSignatureImage(inputs: Uint8Array[], options: SignatureStamp, ctx: EngineContext): Promise<PdfOutput> {
  assertInputLimits(inputs);
  if (!inputs[1] || !(options.width > 0)) throw new PdfEngineError('INVALID_OPTIONS', { reason: 'image' });
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const doc = await loadPdf(inputs[0]);
  await checkpoint(15);
  const image = await embedStampImage(doc, inputs[1]);
  const { name } = image;
  await applyStamp(
    doc,
    {
      pages: options.page === null ? allPages(doc) : [options.page],
      layer: 'ust',
      resources: { images: new Map([[name, image.ref]]) },
      paint: (size) => imageOperators(name, placeFree(size, fitInside({ width: options.width, height: options.width * image.aspect }, size), options)),
    },
    checkpoint,
    20,
    85,
  );
  return finish(doc, checkpoint);
}
