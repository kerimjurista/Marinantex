import { PDFDocument } from 'pdf-lib';
import { assertPageLimit, type Limits, LIMITS } from './limits';
import { PdfEngineError } from './types';

const HEADER = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"
// PDF başlığından önce en fazla 1024 bayt çöp olabilir (ISO 32000, ek H).
const HEADER_SEARCH_BYTES = 1024;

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

/**
 * pdf-lib ile toleranslı açar ve hataları koda çevirir. Girdi baytları değiştirilmez
 * (pdf-lib okur, yazmaz). updateMetadata kapalı: çıktıya "pdf-lib" damgası basılmaz.
 */
export async function loadPdf(bytes: Uint8Array, limits: Limits = LIMITS): Promise<PDFDocument> {
  assertPdfSignature(bytes);
  let doc: PDFDocument;
  try {
    // pdf-lib'in EncryptedPDFError sınıfı ES5'e derlendiği için instanceof ile yakalanamaz.
    // Bu yüzden şifreli dosya yüklenir ve isEncrypted bayrağıyla reddedilir; içerik çözülmez.
    doc = await PDFDocument.load(bytes, {
      ignoreEncryption: true,
      throwOnInvalidObject: false,
      updateMetadata: false,
    });
  } catch {
    throw new PdfEngineError('CORRUPT');
  }
  if (doc.isEncrypted) throw new PdfEngineError('ENCRYPTED');
  let pageCount: number;
  try {
    pageCount = doc.getPageCount();
    // Sayfa ağacına gerçekten erişilebildiğini doğrula; yarım dosyalar burada düşer.
    for (const page of doc.getPages()) page.getSize();
  } catch {
    throw new PdfEngineError('CORRUPT');
  }
  if (pageCount === 0) throw new PdfEngineError('CORRUPT', { reason: 'noPages' });
  assertPageLimit(pageCount, limits);
  return doc;
}

export function createPdf(): Promise<PDFDocument> {
  return PDFDocument.create({ updateMetadata: false });
}

export async function savePdf(doc: PDFDocument): Promise<Uint8Array> {
  return doc.save({ useObjectStreams: true });
}

export function normalizeRotation(angle: number): number {
  return ((Math.round(angle) % 360) + 360) % 360;
}
