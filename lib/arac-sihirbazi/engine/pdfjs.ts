// pdf.js bu katmana dışarıdan verilir: worker tarayıcı derlemesini (kendi içinde, ek worker
// açmadan) sağlar, Node testleri legacy derlemeyi. Böylece motor window'a bağımlı olmaz.
export type PdfJsModule = typeof import('pdfjs-dist');

let loader: (() => Promise<PdfJsModule>) | null = null;
let loaded: Promise<PdfJsModule> | null = null;

export function providePdfJs(next: () => Promise<PdfJsModule>): void {
  loader = next;
  loaded = null;
}

export function getPdfJs(): Promise<PdfJsModule> {
  if (!loader) return Promise.reject(new Error('pdfjs-not-provided'));
  if (!loaded) {
    loaded = loader();
    loaded.catch(() => {
      loaded = null;
    });
  }
  return loaded;
}
