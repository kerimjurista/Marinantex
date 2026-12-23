import { PDFDict, PDFHexString, PDFName, type PDFDocument } from 'pdf-lib';
import { readText, removeEmbeddedMetadata, removeUnusedObjects } from './cleanup';
import { assertInputLimits } from './limits';
import { loadPdf, savePdf } from './load';
import { METADATA_FIELDS, type MetadataField, type PdfMetadata } from './metadata-fields';
import { createCheckpoint } from './runtime';
import { type EngineContext, type PdfOutput } from './types';

// Belge bilgileri (metadata): Info sözlüğü ve XMP.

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

export function metadataOf(doc: PDFDocument): PdfMetadata {
  const info = infoDict(doc);
  const result: PdfMetadata = {};
  if (!info) return result;
  for (const field of METADATA_FIELDS) {
    const value = readText(info.lookup(PDFName.of(INFO_KEYS[field])));
    if (value !== undefined) result[field] = value;
  }
  return result;
}

export async function readMetadata(input: Uint8Array): Promise<PdfMetadata> {
  assertInputLimits([input]);
  return metadataOf(await loadPdf(input));
}

/**
 * Alan değeri: string -> yazılır ("" boş değer olarak kalır), null -> alan SİLİNİR,
 * undefined -> dokunulmaz. "Boş bırakmak" ile "silmek" bu yüzden farklı sonuç verir.
 * Aynı bilgilerin XMP kopyası da silinir: kalsaydı PDF okuyucular eski değeri göstermeye devam ederdi.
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
  let info = infoDict(doc);
  if (!info) {
    info = doc.context.obj({});
    doc.context.trailerInfo.Info = doc.context.register(info);
  }
  for (const field of METADATA_FIELDS) {
    const value = options.fields[field];
    if (value === undefined) continue;
    const key = PDFName.of(INFO_KEYS[field]);
    if (value === null) info.delete(key);
    else info.set(key, PDFHexString.fromText(value));
  }
  doc.catalog.delete(PDFName.of('Metadata'));
  removeUnusedObjects(doc);
  const result = { bytes: await savePdf(doc), pageCount: doc.getPageCount() };
  await checkpoint(100);
  return result;
}

/** Info sözlüğünü, XMP akışlarını ve bunların dosyada kalan eski kopyalarını siler. */
export function stripMetadata(doc: PDFDocument): void {
  const info = infoDict(doc);
  if (info) for (const key of info.keys()) info.delete(key);
  doc.context.trailerInfo.Info = undefined;
  removeEmbeddedMetadata(doc);
  removeUnusedObjects(doc);
}

export async function clearMetadata(input: Uint8Array, _options: Record<string, never>, ctx: EngineContext): Promise<PdfOutput> {
  assertInputLimits([input]);
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const doc = await loadPdf(input);
  stripMetadata(doc);
  const result = { bytes: await savePdf(doc), pageCount: doc.getPageCount() };
  await checkpoint(100);
  return result;
}
