import { PDFDocument } from 'pdf-lib';
import { assertPageLimit, activeLimits, type Limits } from './limits';
import { PdfEngineError } from './types';
import { assertPdfSignature } from './signature';

export { assertPdfSignature, findPdfHeader, readPdfVersion } from './signature';

/**
 * pdf-lib ile toleranslı açar ve hataları koda çevirir. Girdi baytları değiştirilmez
 * (pdf-lib okur, yazmaz). updateMetadata kapalı: çıktıya "pdf-lib" damgası basılmaz.
 */
export async function loadPdf(bytes: Uint8Array, limits: Limits = activeLimits()): Promise<PDFDocument> {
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
