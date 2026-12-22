import type { PDFDocumentProxy } from 'pdfjs-dist';
import { zipFiles, type ArchiveEntry } from './archive';
import { assertInputLimits, assertPageLimit, LIMITS } from './limits';
import { assertPdfSignature } from './load';
import { getPdfJs } from './pdfjs';
import { getRaster, releaseCanvas, type RasterHost } from './raster';
import { pixelSide, rasterFileName, type RasterFormat } from './raster-plan';
import { createCheckpoint, percentOf, toEngineError } from './runtime';
import { mapPdfJsError } from './text';
import { PdfEngineError, type EngineContext } from './types';

/** Aynı anda bellekte duran sayfa tuvali sayısı. */
const BATCH_SIZE = 3;

export interface RenderPagesOptions {
  /** 1 tabanlı sayfalar; boşsa tüm sayfalar. */
  pages?: number[];
  dpi: number;
  format: RasterFormat;
}

export interface RenderPagesResult {
  kind: RasterFormat | 'zip';
  bytes: Uint8Array;
  /** Görsele çevrilen sayfa sayısı. */
  pageCount: number;
}

async function renderPage(doc: PDFDocumentProxy, raster: RasterHost, pageNumber: number, options: RenderPagesOptions, signal: AbortSignal): Promise<Uint8Array> {
  const page = await doc.getPage(pageNumber);
  try {
    if (signal.aborted) throw new PdfEngineError('ABORTED');
    const viewport = page.getViewport({ scale: options.dpi / 72 });
    const width = pixelSide(viewport.width);
    const height = pixelSide(viewport.height);
    if (width * height > LIMITS.maxCanvasPixels) {
      throw new PdfEngineError('TOO_LARGE', { limit: 'pagePixels', max: LIMITS.maxCanvasPixels, page: pageNumber });
    }
    const canvas = raster.createCanvas(width, height);
    try {
      const task = page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport });
      const onAbort = () => task.cancel();
      signal.addEventListener('abort', onAbort, { once: true });
      try {
        await task.promise;
      } finally {
        signal.removeEventListener('abort', onAbort);
      }
      return await raster.encode(canvas, options.format);
    } finally {
      releaseCanvas(canvas);
    }
  } finally {
    page.cleanup();
  }
}

/** Sayfaları görsele çevirir. Tek sayfa düz dosya, birden çok sayfa zip olarak döner. */
export async function renderPages(input: Uint8Array, options: RenderPagesOptions, ctx: EngineContext): Promise<RenderPagesResult> {
  assertInputLimits([input]);
  assertPdfSignature(input);
  if (!(options.dpi >= 36 && options.dpi <= 600)) throw new PdfEngineError('INVALID_OPTIONS', { reason: 'dpi' });
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const raster = getRaster();
  const pdfjs = await getPdfJs();
  let incomplete = false;
  const onMissing = () => {
    incomplete = true;
  };
  // pdf.js verilen buffer'ın sahipliğini alır; her zaman kopya verilir.
  const task = pdfjs.getDocument({ data: new Uint8Array(input), isEvalSupported: false, ...raster.documentOptions(onMissing) });
  try {
    const doc = await task.promise.catch((error: unknown) => {
      throw mapPdfJsError(error);
    });
    assertPageLimit(doc.numPages);
    const targets = options.pages?.length ? [...new Set(options.pages)].sort((a, b) => a - b) : Array.from({ length: doc.numPages }, (_, i) => i + 1);
    for (const page of targets) {
      if (!Number.isInteger(page) || page < 1 || page > doc.numPages) throw new PdfEngineError('INVALID_RANGE', { reason: 'outOfBounds' });
    }
    const entries: ArchiveEntry[] = [];
    let total = 0;
    let done = 0;
    for (let i = 0; i < targets.length; i += BATCH_SIZE) {
      // Partideki her sayfanın bitmesi beklenir; biri düşerse diğerleri arkada çizmeye devam etmesin.
      const batch = await Promise.allSettled(
        targets.slice(i, i + BATCH_SIZE).map(async (page) => {
          const bytes = await renderPage(doc, raster, page, options, ctx.signal);
          await checkpoint(percentOf(++done, targets.length, 0, 90));
          return { name: rasterFileName(page, doc.numPages, options.format), bytes };
        }),
      );
      if (ctx.signal.aborted) throw new PdfEngineError('ABORTED');
      // pdf.js eksik dosyada hata vermez, içeriği atlar; eksik sayfa "hazır" diye sunulmasın.
      if (incomplete) throw new PdfEngineError('RESOURCE_UNAVAILABLE');
      for (const result of batch) {
        if (result.status === 'rejected') throw toEngineError(result.reason);
        total += result.value.bytes.byteLength;
        entries.push(result.value);
      }
      if (total > LIMITS.maxImageOutputBytes) {
        throw new PdfEngineError('TOO_LARGE', { limit: 'imageOutput', max: LIMITS.maxImageOutputBytes });
      }
    }
    if (entries.length === 1) {
      await checkpoint(100);
      return { kind: options.format, bytes: entries[0].bytes, pageCount: 1 };
    }
    const bytes = await zipFiles(entries, { signal: ctx.signal, onProgress: (p) => ctx.onProgress(Math.round(percentOf(p, 100, 90, 100))) });
    await checkpoint(100);
    return { kind: 'zip', bytes, pageCount: entries.length };
  } catch (error) {
    if (ctx.signal.aborted) throw new PdfEngineError('ABORTED');
    throw toEngineError(error);
  } finally {
    await task.destroy();
  }
}
