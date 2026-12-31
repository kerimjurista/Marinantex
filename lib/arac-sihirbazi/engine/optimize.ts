import { deflateRawStreams } from './cleanup';
import { isRasterLevel, RASTER_LEVELS, type CompressLevel } from './compress-levels';
import { assertInputLimits } from './limits';
import { createPdf, loadPdf, savePdf } from './load';
import { stripMetadata } from './metadata';
import { renderEach } from './render';
import { createCheckpoint, percentOf } from './runtime';
import { PdfEngineError, type EngineContext, type PdfOutput } from './types';

/** Kayıpsız: kullanılmayan nesneler ve belge bilgileri silinir, sıkıştırılmamış akışlar sıkıştırılır. */
async function compressLossless(input: Uint8Array, ctx: EngineContext, preserveMetadata = false): Promise<PdfOutput> {
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const doc = await loadPdf(input);
  await checkpoint(30);
  if (!preserveMetadata) stripMetadata(doc);
  deflateRawStreams(doc);
  await checkpoint(60);
  const result = { bytes: await savePdf(doc), pageCount: doc.getPageCount() };
  await checkpoint(100);
  return result;
}

/** Her sayfa resme çevrilir ve aynı ölçüdeki yeni sayfaya konur. Metin katmanı kaybolur. */
async function compressRaster(input: Uint8Array, { dpi, quality }: { dpi: number; quality: number }, ctx: EngineContext): Promise<PdfOutput> {
  const target = await createPdf();
  await renderEach(input, { dpi, format: 'jpg', quality }, { signal: ctx.signal, onProgress: (p) => ctx.onProgress(Math.round(percentOf(p, 100, 0, 90))) }, async (page) => {
    const image = await target.embedJpg(page.bytes);
    // Döndürülmüş sayfa zaten dik çizilmiştir; yeni sayfa görünen ölçüdedir ve /Rotate taşımaz.
    target.addPage([page.width, page.height]).drawImage(image, { x: 0, y: 0, width: page.width, height: page.height });
  });
  const bytes = await savePdf(target);
  if (ctx.signal.aborted) throw new PdfEngineError('ABORTED');
  ctx.onProgress(100);
  return { bytes, pageCount: target.getPageCount() };
}

export async function compressPdf(input: Uint8Array, options: { level: CompressLevel; uploadDpi?: 200 | 135 | 125; fineText?: boolean; preserveMetadata?: boolean }, ctx: EngineContext): Promise<PdfOutput> {
  assertInputLimits([input]);
  if (options.level === 'hafif') return compressLossless(input, ctx, options.preserveMetadata);
  if (!isRasterLevel(options.level) || !RASTER_LEVELS[options.level]) throw new PdfEngineError('INVALID_OPTIONS', { reason: 'level' });
  if (options.level === 'orta' && options.uploadDpi === 200) {
    return compressRaster(input, { dpi: 200, quality: 0.82 }, ctx);
  }
  if (options.level === 'orta' && (options.uploadDpi === 135 || options.uploadDpi === 125)) {
    const quality = options.uploadDpi === 135 ? 0.59 : options.fineText ? 0.58 : 0.55;
    return compressRaster(input, { dpi: options.uploadDpi, quality }, ctx);
  }
  return compressRaster(input, RASTER_LEVELS[options.level], ctx);
}
