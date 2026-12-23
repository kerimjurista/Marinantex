import { PdfEngineError } from './types';

// OCR motoru bu katmana dışarıdan verilir (pdfjs.ts ile aynı desen); yalnızca kullanıcı isterse yüklenir.

export interface OcrResult {
  text: string;
  /** 0–100 arası okuma güveni. */
  confidence: number;
  /** Satırların sözcükleri ve görseldeki yerleri (piksel); motor vermiyorsa yoktur. */
  lines?: OcrWord[][];
}

export interface OcrWord {
  text: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface OcrSession {
  /** layout: sözcüklerin yerleri de istenir. */
  recognize(image: Uint8Array, layout?: boolean): Promise<OcrResult>;
  close(): Promise<void>;
}

/** onActivity: motor yükleniyor ya da okuyor; uzun süren tek sayfada da ilerleme olduğu böyle bilinir. */
export type OcrOpener = (signal: AbortSignal, onActivity: () => void) => Promise<OcrSession>;

let opener: OcrOpener | null = null;

export function provideOcr(next: OcrOpener): void {
  opener = next;
}

export function openOcr(signal: AbortSignal, onActivity: () => void): Promise<OcrSession> {
  if (!opener) return Promise.reject(new PdfEngineError('UNSUPPORTED_BROWSER'));
  return opener(signal, onActivity);
}
