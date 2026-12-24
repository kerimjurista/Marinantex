import { PDFArray, PDFDict, PDFName, PDFNumber, PDFRef, type PDFDocument, type PDFObject } from 'pdf-lib';
import { assertPdfSignature, loadPdf, normalizeRotation, readPdfVersion } from './load';
import type { ImageInfo } from './images';
import { metadataOf } from './metadata';
import type { PdfMetadata } from './metadata-fields';
import { PdfEngineError, type PageSize } from './types';

export interface PdfInspection {
  pageCount: number | null;
  encrypted: boolean;
  hasSignature: boolean;
  /** Yaklaşık: sayfalardan birinde yazı tipi kaynağı varsa true. Taranmış belgede false. */
  hasTextLayer: boolean;
  pageSizes: PageSize[];
  pdfVersion: string | null;
  fileSize: number;
  /** Parolalı belgede ve görselde boştur. */
  metadata: PdfMetadata;
  /** Yalnızca görsel kabul eden araçta dolu; PDF alanları o zaman boş değerlerdedir. */
  image?: ImageInfo;
}

// İmza sözlüğündeki /ByteRange, imzalı her PDF'te bulunur. Ayrıştırılamayan (ör. parolalı)
// dosyalarda da imzayı fark edebilmek için baytlarda aranır.
const BYTE_RANGE = new TextEncoder().encode('/ByteRange');

function containsBytes(haystack: Uint8Array, needle: Uint8Array): boolean {
  outer: for (let i = 0; i <= haystack.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) if (haystack[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

function resolve(doc: PDFDocument, value: PDFObject | undefined): PDFObject | undefined {
  return value instanceof PDFRef ? doc.context.lookup(value) : value;
}

function fieldIsSignature(doc: PDFDocument, field: PDFObject | undefined, depth = 0): boolean {
  const dict = resolve(doc, field);
  if (!(dict instanceof PDFDict) || depth > 8) return false;
  const type = dict.get(PDFName.of('FT'));
  if (type instanceof PDFName && type.asString() === '/Sig') return true;
  const kids = resolve(doc, dict.get(PDFName.of('Kids')));
  if (kids instanceof PDFArray) {
    for (let i = 0; i < kids.size(); i++) if (fieldIsSignature(doc, kids.get(i), depth + 1)) return true;
  }
  return false;
}

export function detectSignature(doc: PDFDocument): boolean {
  // Check compressed objects and escaped PDF names, even outside the field tree.
  if (doc.catalog.has(PDFName.of('Perms'))) return true;
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFDict)) continue;
    if (object.has(PDFName.of('ByteRange')) || object.has(PDFName.of('SigFlags'))) return true;
    for (const key of ['Type', 'FT']) {
      const value = resolve(doc, object.get(PDFName.of(key)));
      if (value instanceof PDFName && ['/Sig', '/DocTimeStamp'].includes(value.asString())) return true;
    }
  }
  const acroForm = resolve(doc, doc.catalog.get(PDFName.of('AcroForm')));
  if (!(acroForm instanceof PDFDict)) return false;
  const flags = resolve(doc, acroForm.get(PDFName.of('SigFlags')));
  if (flags instanceof PDFNumber && (flags.asNumber() & 1) === 1) return true;
  const fields = resolve(doc, acroForm.get(PDFName.of('Fields')));
  if (!(fields instanceof PDFArray)) return false;
  for (let i = 0; i < fields.size(); i++) if (fieldIsSignature(doc, fields.get(i))) return true;
  return false;
}

function dictHasFont(doc: PDFDocument, resources: PDFObject | undefined, depth: number): boolean {
  const dict = resolve(doc, resources);
  if (!(dict instanceof PDFDict) || depth > 3) return false;
  const fonts = resolve(doc, dict.get(PDFName.of('Font')));
  if (fonts instanceof PDFDict && fonts.keys().length > 0) return true;
  // Metin bir Form XObject içinde de olabilir.
  const xobjects = resolve(doc, dict.get(PDFName.of('XObject')));
  if (!(xobjects instanceof PDFDict)) return false;
  for (const key of xobjects.keys()) {
    const xobject = resolve(doc, xobjects.get(key));
    const xdict = xobject && 'dict' in xobject ? (xobject as { dict: PDFDict }).dict : undefined;
    if (xdict && dictHasFont(doc, xdict.get(PDFName.of('Resources')), depth + 1)) return true;
  }
  return false;
}

export function detectTextLayer(doc: PDFDocument): boolean {
  return doc.getPages().some((page) => dictHasFont(doc, page.node.Resources(), 0));
}

/** Tüm araçlar çalışmadan önce bunu çağırır. Parolalı dosya hata değil, teşhistir. */
export async function inspect(bytes: Uint8Array): Promise<PdfInspection> {
  assertPdfSignature(bytes);
  const base = {
    pdfVersion: readPdfVersion(bytes),
    fileSize: bytes.byteLength,
  };
  let doc: PDFDocument;
  try {
    doc = await loadPdf(bytes);
  } catch (error) {
    if (error instanceof PdfEngineError && error.code === 'ENCRYPTED') {
      return {
        ...base,
        pageCount: null,
        encrypted: true,
        hasSignature: containsBytes(bytes, BYTE_RANGE),
        hasTextLayer: false,
        pageSizes: [],
        metadata: {},
      };
    }
    throw error;
  }
  const pageSizes = doc.getPages().map((page) => {
    const { width, height } = page.getSize();
    return { width, height, rotation: normalizeRotation(page.getRotation().angle) };
  });
  return {
    ...base,
    pageCount: doc.getPageCount(),
    encrypted: false,
    hasSignature: detectSignature(doc) || containsBytes(bytes, BYTE_RANGE),
    hasTextLayer: detectTextLayer(doc),
    pageSizes,
    metadata: metadataOf(doc),
  };
}
