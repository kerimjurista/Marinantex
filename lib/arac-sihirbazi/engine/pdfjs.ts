import { PdfEngineError } from './types';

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

/** pdf.js hatalarını koda çevirir. */
export function mapPdfJsError(error: unknown): PdfEngineError {
  const name = error instanceof Error ? error.name : '';
  if (name === 'PasswordException') {
    const code = (error as { code?: number }).code;
    return new PdfEngineError(code === 2 ? 'WRONG_PASSWORD' : 'ENCRYPTED');
  }
  return new PdfEngineError('CORRUPT');
}
