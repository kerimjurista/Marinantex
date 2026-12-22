import type { OcrSession } from '../engine/ocr';
import { PdfEngineError } from '../engine/types';

// OCR: tesseract.js, kendi worker'ında. Program, çekirdek ve Türkçe dil verisi public/hukuk-ai altından,
// yani kendi sunucumuzdan gelir; yol verilmezse tesseract.js uzak CDN'e gider, bu yüzden üçü de verilir.
const ROOT = '/hukuk-ai';

export async function openBrowserOcr(signal: AbortSignal, onActivity: () => void): Promise<OcrSession> {
  const { createWorker, OEM } = await import('tesseract.js');
  const root = new URL(ROOT, self.location.origin).href;
  let worker: Awaited<ReturnType<typeof createWorker>>;
  try {
    worker = await createWorker('tur', OEM.LSTM_ONLY, {
      workerPath: `${root}/worker.min.js`,
      corePath: `${root}/tesseract-core-lstm.wasm.js`,
      langPath: root,
      // Dil verisi tarayıcıda (IndexedDB) saklanmaz.
      cacheMethod: 'none',
      logger: onActivity,
      // Verilmezse tesseract.js hatayı yakalanmamış istisna olarak fırlatır.
      errorHandler: () => {},
    });
  } catch {
    throw new PdfEngineError('RESOURCE_UNAVAILABLE');
  }
  const close = async () => {
    await worker.terminate();
  };
  if (signal.aborted) {
    await close();
    throw new PdfEngineError('ABORTED');
  }
  return {
    close,
    async recognize(image) {
      const { data } = await worker.recognize(new Blob([image as Uint8Array<ArrayBuffer>], { type: 'image/png' }));
      return { text: data.text, confidence: data.confidence };
    },
  };
}
