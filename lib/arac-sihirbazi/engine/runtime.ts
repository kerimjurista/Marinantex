import { PdfEngineError, type EngineContext } from './types';

const YIELD_EVERY_MS = 40;
/** Yüzde değişmese de ilerleme bu aralıkla yinelenir; yoksa çok sayfalı yavaş iş takılmış sanılır. */
const REPEAT_PROGRESS_MS = 5_000;

/**
 * Uzun döngülerde çağrılır: ilerlemeyi yayınlar, iptali kontrol eder ve arada bir olay
 * döngüsüne nefes aldırır (worker'a gelen "iptal" mesajı ancak böyle işlenebilir).
 */
export function createCheckpoint(ctx: EngineContext) {
  let lastYield = Date.now();
  let lastProgress = -1;
  let lastSent = 0;
  return async function checkpoint(percent: number): Promise<void> {
    if (ctx.signal.aborted) throw new PdfEngineError('ABORTED');
    const rounded = Math.max(0, Math.min(100, Math.round(percent)));
    if (rounded !== lastProgress || Date.now() - lastSent >= REPEAT_PROGRESS_MS) {
      lastSent = Date.now();
      lastProgress = rounded;
      ctx.onProgress(rounded);
    }
    if (Date.now() - lastYield >= YIELD_EVERY_MS) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      lastYield = Date.now();
      if (ctx.signal.aborted) throw new PdfEngineError('ABORTED');
    }
  };
}

/** Bilinen hata türlerini PdfEngineError'a çevirir; bellek hatalarını ayırt eder. */
export function toEngineError(error: unknown): PdfEngineError {
  if (error instanceof PdfEngineError) return error;
  if (error instanceof RangeError && /allocation|array length|memory/i.test(error.message)) {
    return new PdfEngineError('OUT_OF_MEMORY');
  }
  if (error instanceof Error && error.name === 'AbortError') return new PdfEngineError('ABORTED');
  return new PdfEngineError('INTERNAL');
}

export function percentOf(done: number, total: number, from = 0, to = 100): number {
  if (total <= 0) return to;
  return from + ((to - from) * done) / total;
}
