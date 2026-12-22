// Test dosyalarını testin kendisi pdf-lib ile üretir; dışarıdan örnek belge kullanılmaz.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { degrees, PDFDocument, PDFName, PDFString, rgb } from 'pdf-lib';
import { embedUnicodeFont } from '@/lib/arac-sihirbazi/engine/fonts';
import { providePdfJs, type PdfJsModule } from '@/lib/arac-sihirbazi/engine/pdfjs';
import type { EngineContext } from '@/lib/arac-sihirbazi/engine/types';

export const A4: [number, number] = [595.28, 841.89];
export const A4_LANDSCAPE: [number, number] = [841.89, 595.28];
export const LETTER: [number, number] = [612, 792];
export const TURKISH = "İstanbul'da şuğlı öğe ÇARPİŞTI — IıİiĞŞçöü";
export const FONT_PATH = path.resolve(__dirname, '../../public/fonts/LiberationSans-Regular.ttf');
const PNG_1PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

export function useNodePdfJs() {
  providePdfJs(() => import('pdfjs-dist/legacy/build/pdf.mjs') as unknown as Promise<PdfJsModule>);
}

export function ctx(onProgress: (p: number) => void = () => {}): EngineContext & { controller: AbortController } {
  const controller = new AbortController();
  return { controller, signal: controller.signal, onProgress };
}

export async function makePdf(options: { pages: number; size?: [number, number]; lines?: (page: number) => string[]; rotate?: number } ) {
  const doc = await PDFDocument.create();
  const font = await embedUnicodeFont(doc, await readFile(FONT_PATH));
  for (let i = 1; i <= options.pages; i++) {
    const page = doc.addPage(options.size ?? A4);
    const lines = options.lines?.(i) ?? [`Sayfa ${i}`];
    lines.forEach((line, index) => page.drawText(line, { x: 48, y: page.getHeight() - 72 - index * 24, size: 14, font, color: rgb(0, 0, 0) }));
    if (options.rotate) page.setRotation(degrees(options.rotate));
  }
  return doc.save({ useObjectStreams: true });
}

export const makeA4 = (pages = 3) => makePdf({ pages });
export const makeLandscape = () => makePdf({ pages: 1, size: A4_LANDSCAPE });
export const makeTurkish = () => makePdf({ pages: 1, lines: () => [TURKISH, 'Müvekkil dilekçesi, duruşma tarihi'] });
export const makeLarge = () => makePdf({ pages: 50 });

/** Yalnızca görselden oluşan, metin katmanı olmayan ("taranmış gibi") PDF. */
export async function makeScanned() {
  const doc = await PDFDocument.create();
  const image = await doc.embedPng(Buffer.from(PNG_1PX, 'base64'));
  const page = doc.addPage(A4);
  page.drawImage(image, { x: 0, y: 0, width: A4[0], height: A4[1] });
  return doc.save();
}

/** AcroForm'da imza alanı olan PDF (K10 tespiti için). */
export async function makeSigned() {
  const doc = await PDFDocument.create();
  doc.addPage(A4);
  const field = doc.context.register(doc.context.obj({ FT: 'Sig', T: PDFString.of('Imza1') }));
  const acroForm = doc.context.obj({ SigFlags: 3, Fields: [field] });
  doc.catalog.set(PDFName.of('AcroForm'), doc.context.register(acroForm));
  return doc.save();
}

/** Trailer'ında /Encrypt olan PDF (pdf-lib şifreleyemez; şifre sözlüğü elle eklenir). */
export async function makeEncrypted() {
  const doc = await PDFDocument.create();
  doc.addPage(A4);
  const encrypt = doc.context.obj({ Filter: 'Standard', V: 1, R: 2, O: PDFString.of('o'), U: PDFString.of('u'), P: -4 });
  doc.context.trailerInfo.Encrypt = doc.context.register(encrypt);
  return doc.save({ useObjectStreams: false });
}

export function truncate(bytes: Uint8Array, keep = 0.7) {
  return bytes.slice(0, Math.floor(bytes.length * keep));
}

export function randomBytes(length = 4096) {
  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i++) bytes[i] = (i * 7919 + 13) % 251;
  return bytes;
}

export async function pageInfo(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  return doc.getPages().map((page) => ({ ...page.getSize(), rotation: page.getRotation().angle }));
}

export async function pageTexts(bytes: Uint8Array) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false }).promise;
  const texts: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    texts.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' ').trim());
  }
  await doc.destroy();
  return texts;
}
