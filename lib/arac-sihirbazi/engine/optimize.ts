import { PDFDict, PDFName, type PDFDocument } from 'pdf-lib';
import { assertInputLimits } from './limits';
import { loadPdf, savePdf } from './load';
import { createCheckpoint } from './runtime';
import { type EngineContext, type PdfOutput } from './types';

// Belge bilgileri (metadata). Sıkıştırma seviyeleri Aşama 6'da bu dosyaya eklenecek.

export const METADATA_FIELDS = ['title', 'author', 'subject', 'keywords', 'creator', 'producer'] as const;
export type MetadataField = (typeof METADATA_FIELDS)[number];
export type PdfMetadata = Partial<Record<MetadataField, string>>;

const INFO_KEYS: Record<MetadataField, string> = {
  title: 'Title',
  author: 'Author',
  subject: 'Subject',
  keywords: 'Keywords',
  creator: 'Creator',
  producer: 'Producer',
};

function infoDict(doc: PDFDocument): PDFDict | undefined {
  const info = doc.context.lookup(doc.context.trailerInfo.Info);
  return info instanceof PDFDict ? info : undefined;
}

function readField(doc: PDFDocument, field: MetadataField): string | undefined {
  switch (field) {
    case 'title':
      return doc.getTitle();
    case 'author':
      return doc.getAuthor();
    case 'subject':
      return doc.getSubject();
    case 'keywords':
      return doc.getKeywords();
    case 'creator':
      return doc.getCreator();
    case 'producer':
      return doc.getProducer();
  }
}

function writeField(doc: PDFDocument, field: MetadataField, value: string): void {
  switch (field) {
    case 'title':
      return doc.setTitle(value);
    case 'author':
      return doc.setAuthor(value);
    case 'subject':
      return doc.setSubject(value);
    case 'keywords':
      return doc.setKeywords(value.split(/\s*,\s*/).filter(Boolean));
    case 'creator':
      return doc.setCreator(value);
    case 'producer':
      return doc.setProducer(value);
  }
}

export async function readMetadata(input: Uint8Array): Promise<PdfMetadata> {
  assertInputLimits([input]);
  const doc = await loadPdf(input);
  const result: PdfMetadata = {};
  for (const field of METADATA_FIELDS) {
    const value = readField(doc, field);
    if (value !== undefined) result[field] = value;
  }
  return result;
}

/**
 * Alan değeri: string -> yazılır ("" boş değer olarak kalır), null -> alan SİLİNİR,
 * undefined -> dokunulmaz. "Boş bırakmak" ile "silmek" bu yüzden farklı sonuç verir.
 */
export async function writeMetadata(
  input: Uint8Array,
  options: { fields: Partial<Record<MetadataField, string | null>> },
  ctx: EngineContext,
): Promise<PdfOutput> {
  assertInputLimits([input]);
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const doc = await loadPdf(input);
  for (const field of METADATA_FIELDS) {
    const value = options.fields[field];
    if (value === undefined) continue;
    if (value === null) infoDict(doc)?.delete(PDFName.of(INFO_KEYS[field]));
    else writeField(doc, field, value);
  }
  const result = { bytes: await savePdf(doc), pageCount: doc.getPageCount() };
  await checkpoint(100);
  return result;
}

/** Tüm belge bilgilerini (Info sözlüğü + XMP akışı) temizler. */
export async function clearMetadata(input: Uint8Array, _options: Record<string, never>, ctx: EngineContext): Promise<PdfOutput> {
  assertInputLimits([input]);
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const doc = await loadPdf(input);
  const info = infoDict(doc);
  if (info) for (const key of info.keys()) info.delete(key);
  doc.catalog.delete(PDFName.of('Metadata'));
  const result = { bytes: await savePdf(doc), pageCount: doc.getPageCount() };
  await checkpoint(100);
  return result;
}
