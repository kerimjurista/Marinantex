import type { PDFPageProxy } from 'pdfjs-dist';
import { assertInputLimits } from './limits';
import { assertPdfSignature } from './load';
import { openOcr, type OcrSession } from './ocr';
import { getPdfJs, mapPdfJsError } from './pdfjs';
import { getRaster, type RasterHost } from './raster';
import { rasterizePage } from './render';
import { createCheckpoint, percentOf } from './runtime';
import { PdfEngineError, type EngineContext } from './types';

export interface ExtractTextOptions {
  /** 1 tabanlı sayfalar; boşsa tüm sayfalar. */
  pages?: number[];
  /** Metin katmanı olmayan sayfalar OCR ile okunur. Yalnızca kullanıcı isterse. */
  ocr?: boolean;
}

export interface ExtractTextResult {
  text: string;
  pageTexts: string[];
  /** İçinde metin bulunamayan sayfalar. */
  emptyPages: number[];
  /** OCR ile okunan sayfalar. */
  ocrPages: number[];
  /** OCR'ın okuma güveni düşük olan sayfaları. */
  unsurePages: number[];
}

const OCR_DPI = 300;
/** Büyük paftalarda çözünürlük bu piksel sayısına göre düşürülür. */
const OCR_MAX_PIXELS = 25_000_000;
export const OCR_SURE_CONFIDENCE = 70;

function cleanLines(text: string): string {
  // Bazı PDF'ler "ğ"yi harf + işaret olarak iki parçada saklar; tek harfe birleştirilir.
  return text.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trimEnd().normalize('NFC');
}

async function readTextLayer(page: PDFPageProxy): Promise<string> {
  const content = await page.getTextContent();
  let text = '';
  for (const item of content.items) {
    if (!('str' in item)) continue;
    text += item.str;
    if (item.hasEOL) text += '\n';
  }
  return cleanLines(text);
}

export function ocrDpi(page: PDFPageProxy): number {
  const { width, height } = page.getViewport({ scale: 1 });
  return Math.max(36, Math.min(OCR_DPI, 72 * Math.sqrt(OCR_MAX_PIXELS / (width * height))));
}

/**
 * pdf.js metin katmanını okur. Satır sonları item.hasEOL bilgisine göre kurulur; yoksa
 * bütün sayfa tek satıra yapışır. Metin katmanı yoksa (taranmış belge) NO_TEXT_LAYER.
 */
export async function extractText(input: Uint8Array, options: ExtractTextOptions, ctx: EngineContext): Promise<ExtractTextResult> {
  assertInputLimits([input]);
  assertPdfSignature(input);
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  let raster: RasterHost | null = null;
  let incomplete = false;
  if (options.ocr) raster = getRaster();
  const pdfjs = await getPdfJs();
  // pdf.js verilen buffer'ın sahipliğini alır; her zaman kopya verilir.
  const task = pdfjs.getDocument({
    data: new Uint8Array(input),
    isEvalSupported: false,
    stopAtErrors: false,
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
  const aborted = new Promise<never>((_, reject) => {
    ctx.signal.addEventListener('abort', () => reject(new PdfEngineError('ABORTED')), { once: true });
  });
  aborted.catch(() => {});
  try {
    const doc = await task.promise.catch((error: unknown) => {
      throw mapPdfJsError(error);
    });
    const pages = options.pages?.length ? [...new Set(options.pages)].sort((a, b) => a - b) : null;
    const targets = pages ?? Array.from({ length: doc.numPages }, (_, i) => i + 1);
    for (const page of targets) {
      if (!Number.isInteger(page) || page < 1 || page > doc.numPages) {
        throw new PdfEngineError('INVALID_RANGE', { reason: 'outOfBounds' });
      }
    }
    const result: ExtractTextResult = { text: '', pageTexts: [], emptyPages: [], ocrPages: [], unsurePages: [] };
    let progress = 0;
    for (let i = 0; i < targets.length; i++) {
      const page = await doc.getPage(targets[i]);
      let text = await readTextLayer(page);
      if (!text.trim() && raster) {
        session ??= await Promise.race([openOcr(ctx.signal, () => ctx.onProgress(progress)), aborted]);
        const image = await rasterizePage(page, raster, { dpi: ocrDpi(page), format: 'png' }, ctx.signal);
        if (incomplete) throw new PdfEngineError('RESOURCE_UNAVAILABLE');
        const read = await Promise.race([session.recognize(image), aborted]);
        text = cleanLines(read.text);
        if (text.trim()) {
          result.ocrPages.push(targets[i]);
          if (read.confidence < OCR_SURE_CONFIDENCE) result.unsurePages.push(targets[i]);
        }
      }
      if (!text.trim()) result.emptyPages.push(targets[i]);
      result.pageTexts.push(text);
      page.cleanup();
      progress = Math.round(percentOf(i + 1, targets.length));
      await checkpoint(progress);
    }
    if (result.emptyPages.length === targets.length) throw new PdfEngineError('NO_TEXT_LAYER', options.ocr ? { ocr: true } : undefined);
    result.text = result.pageTexts.filter((text) => text.trim()).join('\n\n');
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
