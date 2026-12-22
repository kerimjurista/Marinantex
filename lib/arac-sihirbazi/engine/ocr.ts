import { PdfEngineError } from './types';

// OCR motoru bu katmana dışarıdan verilir (pdfjs.ts ile aynı desen); yalnızca kullanıcı isterse yüklenir.

export interface OcrResult {
  text: string;
  /** 0–100 arası okuma güveni. */
  confidence: number;
}

export interface OcrSession {
  recognize(image: Uint8Array): Promise<OcrResult>;
  close(): Promise<void>;
}

let opener: ((signal: AbortSignal) => Promise<OcrSession>) | null = null;

export function provideOcr(next: (signal: AbortSignal) => Promise<OcrSession>): void {
  opener = next;
}

export function openOcr(signal: AbortSignal): Promise<OcrSession> {
  if (!opener) return Promise.reject(new PdfEngineError('UNSUPPORTED_BROWSER'));
  return opener(signal);
}
