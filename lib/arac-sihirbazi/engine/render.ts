import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import { zipFiles, type ArchiveEntry } from './archive';
import { activeLimits, assertInputLimits, assertPageLimit } from './limits';
import { assertPdfSignature } from './load';
import { getPdfJs, mapPdfJsError } from './pdfjs';
import { getRaster, releaseCanvas, type RasterHost } from './raster';
import { pixelSide, rasterFileName, type RasterFormat } from './raster-plan';
import { createCheckpoint, percentOf, toEngineError } from './runtime';
import { PdfEngineError, type EngineContext } from './types';

export interface RenderOptions {
  dpi: number;
  format: RasterFormat;
  /** JPEG kalitesi (0–1); verilmezse yüksek kalite. */
  quality?: number;
}

export interface RenderPagesOptions extends RenderOptions {
  /** 1 tabanlı sayfalar; boşsa tüm sayfalar. */
  pages?: number[];
}

export interface RenderPagesResult {
  kind: RasterFormat | 'zip';
  bytes: Uint8Array;
  /** Görsele çevrilen sayfa sayısı. */
  pageCount: number;
}

export interface RenderedPage {
  page: number;
  /** Belgedeki toplam sayfa sayısı. */
  pageCount: number;
  /** Sayfanın görünen ölçüsü (punto). */
  width: number;
  height: number;
  bytes: Uint8Array;
}

/** Tek sayfayı görsele çevirir. */
export async function rasterizePage(page: PDFPageProxy, raster: RasterHost, options: RenderOptions, signal: AbortSignal): Promise<Uint8Array> {
  if (signal.aborted) throw new PdfEngineError('ABORTED');
  const viewport = page.getViewport({ scale: options.dpi / 72 });
  const width = pixelSide(viewport.width);
  const height = pixelSide(viewport.height);
  const { maxCanvasPixels } = activeLimits();
  if (width * height > maxCanvasPixels) {
    throw new PdfEngineError('TOO_LARGE', { limit: 'pagePixels', max: maxCanvasPixels, page: page.pageNumber });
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
    return await raster.encode(canvas, options.format, options.quality);
  } finally {
    releaseCanvas(canvas);
  }
}

async function renderPage(doc: PDFDocumentProxy, raster: RasterHost, pageNumber: number, options: RenderOptions, signal: AbortSignal): Promise<RenderedPage> {
  const page = await doc.getPage(pageNumber);
  try {
    const bytes = await rasterizePage(page, raster, options, signal);
    const { width, height } = page.getViewport({ scale: 1 });
    return { page: pageNumber, pageCount: doc.numPages, width, height, bytes };
  } finally {
    page.cleanup();
  }
}

/** Sayfaları partiler halinde çizer ve SIRAYLA onPage'e verir. */
export async function renderEach(
  input: Uint8Array,
  options: RenderPagesOptions,
  ctx: EngineContext,
  onPage: (page: RenderedPage) => void | Promise<void>,
): Promise<void> {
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
    const { maxImageOutputBytes, renderBatch } = activeLimits();
    let total = 0;
    let done = 0;
    for (let i = 0; i < targets.length; i += renderBatch) {
      // Partideki her sayfanın bitmesi beklenir; biri düşerse diğerleri arkada çizmeye devam etmesin.
      const batch = await Promise.allSettled(
        targets.slice(i, i + renderBatch).map(async (page) => {
          const rendered = await renderPage(doc, raster, page, options, ctx.signal);
          await checkpoint(percentOf(++done, targets.length));
          return rendered;
        }),
      );
      if (ctx.signal.aborted) throw new PdfEngineError('ABORTED');
      // pdf.js eksik dosyada hata vermez, içeriği atlar; eksik sayfa "hazır" diye sunulmasın.
      if (incomplete) throw new PdfEngineError('RESOURCE_UNAVAILABLE');
      for (const result of batch) {
        if (result.status === 'rejected') throw toEngineError(result.reason);
        total += result.value.bytes.byteLength;
        await onPage(result.value);
      }
      if (total > maxImageOutputBytes) {
        throw new PdfEngineError('TOO_LARGE', { limit: 'imageOutput', max: maxImageOutputBytes });
      }
      // Partiler arasında bir tur beklenir: tarayıcı bırakılan tuvallerin belleğini ancak o zaman geri alır.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  } catch (error) {
    if (ctx.signal.aborted) throw new PdfEngineError('ABORTED');
    throw toEngineError(error);
  } finally {
    await task.destroy();
  }
}

/** Sayfaları görsele çevirir. Tek sayfa düz dosya, birden çok sayfa zip olarak döner. */
export async function renderPages(input: Uint8Array, options: RenderPagesOptions, ctx: EngineContext): Promise<RenderPagesResult> {
  const entries: ArchiveEntry[] = [];
  const part = (from: number, to: number): EngineContext => ({
    signal: ctx.signal,
    onProgress: (percent) => ctx.onProgress(Math.round(percentOf(percent, 100, from, to))),
  });
  await renderEach(input, options, part(0, 90), ({ page, pageCount, bytes }) => {
    entries.push({ name: rasterFileName(page, pageCount, options.format), bytes });
  });
  if (entries.length === 1) {
    ctx.onProgress(100);
    return { kind: options.format, bytes: entries[0].bytes, pageCount: 1 };
  }
  return { kind: 'zip', bytes: await zipFiles(entries, part(90, 100)), pageCount: entries.length };
}
