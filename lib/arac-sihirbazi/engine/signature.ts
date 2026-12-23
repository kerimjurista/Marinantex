import { PdfEngineError } from './types';

// PDF imzası (ilk baytlardaki "%PDF-") kontrolü. pdf-lib'e bağlı değildir; arayüz bir dosyayı
// tamamını okumadan, yalnızca ilk 1024 baytına bakarak reddedebilsin diye ayrı dosyadadır.

const HEADER = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"
// PDF başlığından önce en fazla 1024 bayt çöp olabilir (ISO 32000, ek H).
export const HEADER_SEARCH_BYTES = 1024;

export function findPdfHeader(bytes: Uint8Array): number {
  const limit = Math.min(bytes.length - HEADER.length, HEADER_SEARCH_BYTES);
  for (let i = 0; i <= limit; i++) {
    let match = true;
    for (let j = 0; j < HEADER.length; j++) {
      if (bytes[i + j] !== HEADER[j]) {
        match = false;
        break;
      }
    }
    if (match) return i;
  }
  return -1;
}

/** Uzantıya değil ilk baytlara bakar. */
export function assertPdfSignature(bytes: Uint8Array): void {
  if (bytes.length === 0 || findPdfHeader(bytes) < 0) throw new PdfEngineError('NOT_A_PDF');
}

export function readPdfVersion(bytes: Uint8Array): string | null {
  const at = findPdfHeader(bytes);
  if (at < 0) return null;
  const text = new TextDecoder('latin1').decode(bytes.subarray(at + 5, at + 8));
  return /^\d\.\d$/.test(text) ? text : null;
}
