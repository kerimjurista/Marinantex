import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFWorker } from 'pdfjs-dist';
import { pdfAssetOptions } from './pdfjs-assets';
import './polyfills';

type PdfJs = typeof import('pdfjs-dist');

/** Önizleme bu sürede açılmazsa vazgeçilir; işlem önizlemesiz de yapılabilir. */
const OPEN_TIMEOUT_MS = 60_000;

let loading: Promise<PdfJs> | null = null;
let worker: Worker | null = null;
let shared: PDFWorker | null = null;
const onWorkerLost = new Set<() => void>();

/** Çöken ya da yanıt vermeyen worker bırakılır; sonraki önizleme yenisini açar. */
function dropWorker(): void {
  worker?.terminate();
  worker = null;
  shared = null;
  loading = null;
  for (const notify of [...onWorkerLost]) notify();
}

// pdf.js'i yalnızca tarayıcıda, ilk ihtiyaçta yükler ve kendi worker'ımıza bağlar.
export function loadPdfJs(): Promise<PdfJs> {
  if (!loading) {
    loading = import('pdfjs-dist').then((pdfjs) => {
      if (!worker) {
        const created = new Worker(new URL('./worker/pdfjs.worker.ts', import.meta.url), { type: 'module' });
        created.addEventListener('error', () => {
          if (worker === created) dropWorker();
        });
        worker = created;
        pdfjs.GlobalWorkerOptions.workerPort = created;
      }
      return pdfjs;
    });
    loading.catch(() => {
      loading = null;
    });
  }
  return loading;
}

/**
 * Belgelerin ortak pdf.js worker'ı. getDocument'e verilmezse pdf.js, kapanan ilk belgeyle birlikte
 * worker bağlantısını da kapatır; aynı anda açık olan öteki belge yanıtsız kalır.
 */
export function sharedPdfWorker(pdfjs: PdfJs): PDFWorker | undefined {
  // Noblerai'nin PDF okuyucusu belgesini kapatırken bu bağlantıyı da kapatabilir.
  if ((!shared || shared.destroyed) && worker) shared = pdfjs.PDFWorker.create({ port: worker });
  return shared ?? undefined;
}

/** Dosyayı yalnızca önizleme için açar. Worker ölürse ya da yanıt vermezse söz düşer, askıda kalmaz. */
export function openPdfPreview(file: File): { promise: Promise<PDFDocumentProxy>; close: () => void } {
  let closed = false;
  let task: PDFDocumentLoadingTask | null = null;
  let stop = () => {};
  const promise = new Promise<PDFDocumentProxy>((resolve, reject) => {
    const lost = () => reject(new Error('preview'));
    const timer = setTimeout(dropWorker, OPEN_TIMEOUT_MS);
    onWorkerLost.add(lost);
    stop = () => {
      clearTimeout(timer);
      onWorkerLost.delete(lost);
    };
    void (async () => {
      const pdfjs = await loadPdfJs();
      // pdf.js verdiği belleğin sahipliğini alır; dosyadan her seferinde yeni kopya okunur.
      const data = new Uint8Array(await file.arrayBuffer());
      if (closed) return;
      task = pdfjs.getDocument({ data, worker: sharedPdfWorker(pdfjs), isEvalSupported: false, ...pdfAssetOptions() });
      resolve(await task.promise);
    })()
      .catch(reject)
      .finally(() => stop());
  });
  return {
    promise,
    close: () => {
      closed = true;
      stop();
      void task?.destroy();
    },
  };
}
