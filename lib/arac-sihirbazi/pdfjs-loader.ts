import './polyfills';

type PdfJs = typeof import('pdfjs-dist');

let loading: Promise<PdfJs> | null = null;

// pdf.js'i yalnızca tarayıcıda, ilk ihtiyaçta yükler ve kendi worker'ımıza bağlar.
export function loadPdfJs(): Promise<PdfJs> {
  if (!loading) {
    loading = import('pdfjs-dist').then((pdfjs) => {
      if (!pdfjs.GlobalWorkerOptions.workerPort) {
        pdfjs.GlobalWorkerOptions.workerPort = new Worker(
          new URL('./worker/pdfjs.worker.ts', import.meta.url),
          { type: 'module' },
        );
      }
      return pdfjs;
    });
    loading.catch(() => {
      loading = null;
    });
  }
  return loading;
}
