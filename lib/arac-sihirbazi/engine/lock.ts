import {
  PDFCrossRefStream, PDFDict, PDFHeader, PDFInvalidObject, PDFName, PDFObjectStream, PDFRawStream, PDFRef, PDFStream,
  type PDFContext, type PDFObject,
} from 'pdf-lib';
import { aesEncryptPdf, aesEncryptRaw, importAesKey } from './crypto';
import { assertInputLimits } from './limits';
import { loadPdf, readPdfVersion } from './load';
import { getPdfJs, mapPdfJsError } from './pdfjs';
import { createCheckpoint, percentOf } from './runtime';
import { PdfEngineError, type EngineContext, type PdfOutput } from './types';
import { concat, encodePassword, mapStrings, modernHash, removeCryptFilter, toHexString } from './unlock';

// Parola ekleme: PDF 2.0'ın standart AES-256 koruması (ISO 32000-2 §7.6, V5/R6). pdf-lib şifreli dosya
// yazamadığı için nesneler burada şifrelenip dosyaya dizilir; AES ve SHA tarayıcının WebCrypto'sundandır.

/** Standart, UTF-8 parolanın yalnızca ilk 127 baytını kullanır. Uzunu sessizce kesilmesin diye reddedilir. */
export const MAX_PASSWORD_BYTES = 127;
const OBJECTS_PER_STREAM = 100;
/** Bütün işlemlere izin (yalnızca ayrılmış ilk iki bit kapalı): parolayı bilen belgeyi kısıtsız kullanır. */
const ALL_PERMISSIONS = -4;

const name = (value: string) => PDFName.of(value);
const random = (length: number) => crypto.getRandomValues(new Uint8Array(length));
const standardBytes = (password: string) => encodePassword(password, 5)[0];
const NONE = new Uint8Array(0);
const ZERO_IV = new Uint8Array(16);

/** Algoritma 8 ve 9: parolanın doğrulama değeri ile dosya anahtarının parolayla sarılmış hali. */
async function passwordEntry(password: Uint8Array, fileKey: Uint8Array, userBytes: Uint8Array) {
  const salts = random(16);
  const check = await modernHash(password, salts.subarray(0, 8), userBytes, 6);
  const wrapKey = await importAesKey(await modernHash(password, salts.subarray(8, 16), userBytes, 6));
  return { entry: concat(check, salts), wrapped: await aesEncryptRaw(wrapKey, ZERO_IV, fileKey) };
}

/**
 * Açılış ve yetki yuvalarının ikisine de kullanıcının parolası konur (yetki boş kalsaydı belge parolasız
 * açılabilirdi). Yazımları farklıdır: standart "ş"yi tek harf sayar, Apple Önizleme ise "s + çengel" olarak
 * gönderir. İki yuva sayesinde Türkçe harfli parola ikisinde de çalışır.
 */
async function encryptDict(context: PDFContext, password: string, fileKey: Uint8Array, key: CryptoKey): Promise<PDFDict> {
  const user = await passwordEntry(standardBytes(password), fileKey, NONE);
  const decomposed = new TextEncoder().encode(password.normalize('NFD')).subarray(0, MAX_PASSWORD_BYTES);
  const owner = await passwordEntry(decomposed, fileKey, user.entry);
  // Algoritma 10: izinlerin şifreli kopyası.
  const perms = random(16);
  new DataView(perms.buffer).setInt32(0, ALL_PERMISSIONS, true);
  perms.fill(0xff, 4, 8);
  perms.set(new TextEncoder().encode('Tadb'), 8);
  return context.obj({
    Filter: 'Standard',
    V: 5,
    R: 6,
    Length: 256,
    P: ALL_PERMISSIONS,
    U: toHexString(user.entry),
    UE: toHexString(user.wrapped),
    O: toHexString(owner.entry),
    OE: toHexString(owner.wrapped),
    Perms: toHexString(await aesEncryptRaw(key, ZERO_IV, perms)),
    EncryptMetadata: true,
    CF: { StdCF: { AuthEvent: 'DocOpen', CFM: 'AESV3', Length: 32 } },
    StmF: 'StdCF',
    StrF: 'StdCF',
  });
}

/** Nesneleri sırayla dosyaya dizer ve yerlerini çapraz başvuru tablosuna yazar. */
function createFile(header: PDFHeader, xref: PDFCrossRefStream) {
  const parts: Uint8Array[] = [];
  // pdf-lib tabloyu yalnızca nesne numaraları artan sırada verilirse doğru yazar; satırlar sonda sıralanır.
  const rows: { ref: PDFRef; write: () => void }[] = [];
  let size = 0;
  const push = (part: Uint8Array) => {
    parts.push(part);
    size += part.length;
  };
  const text = (value: string) => push(new TextEncoder().encode(value));
  const object = (value: PDFObject | PDFHeader) => {
    const bytes = new Uint8Array(value.sizeInBytes());
    value.copyBytesInto(bytes, 0);
    push(bytes);
  };
  object(header);
  text('\n\n');
  return {
    add(ref: PDFRef, value: PDFObject) {
      const offset = size;
      rows.push({ ref, write: () => xref.addUncompressedEntry(ref, offset) });
      text(`${ref.objectNumber} ${ref.generationNumber} obj\n`);
      object(value);
      text('\nendobj\n\n');
    },
    addPacked(ref: PDFRef, stream: PDFRef, index: number) {
      rows.push({ ref, write: () => xref.addCompressedEntry(ref, stream, index) });
    },
    finish(ref: PDFRef): Uint8Array {
      const start = size;
      rows.sort((a, b) => a.ref.objectNumber - b.ref.objectNumber).forEach((row) => row.write());
      xref.addUncompressedEntry(ref, start);
      this.add(ref, xref);
      text(`startxref\n${start}\n%%EOF`);
      return concat(...parts);
    },
  };
}

async function writeEncrypted(context: PDFContext, header: PDFHeader, encrypt: PDFDict, key: CryptoKey, step: (done: number, total: number) => Promise<void>) {
  const { Root, Info } = context.trailerInfo;
  const change = (bytes: Uint8Array) => aesEncryptPdf(key, bytes);
  const objects = context.enumerateIndirectObjects();
  let next = context.largestObjectNumber + 1;
  const id = toHexString(random(16));
  const xref = PDFCrossRefStream.create(context.obj({ Root, ...(Info ? { Info } : {}), ID: [id, id] }));
  const file = createFile(header, xref);

  const packed: [PDFRef, PDFObject][] = [];
  let done = 0;
  for (const [ref, object] of objects) {
    await step(done++, objects.length);
    if (object instanceof PDFStream) {
      removeCryptFilter(object.dict);
      await mapStrings(object.dict, change);
      file.add(ref, PDFRawStream.of(object.dict, await change(object.getContents())));
    } else if (ref === Root || ref.generationNumber !== 0 || object instanceof PDFInvalidObject) {
      // Kök nesne sıkıştırılmaz: Adobe Reader'ın eski sürümleri şifreli belgede onu akışın içinde okuyamaz.
      file.add(ref, await mapStrings(object, change));
    } else packed.push([ref, object]);
  }
  // Kalan nesneler akışlara toplanır; akış bütün olarak şifrelenir, içindeki dizgiler ayrıca şifrelenmez.
  for (let start = 0; start < packed.length; start += OBJECTS_PER_STREAM) {
    const chunk = packed.slice(start, start + OBJECTS_PER_STREAM);
    const ref = PDFRef.of(next++);
    chunk.forEach(([item], index) => file.addPacked(item, ref, index));
    const stream = PDFObjectStream.withContextAndObjects(context, chunk);
    file.add(ref, PDFRawStream.of(stream.dict, await change(stream.getContents())));
    await step(done, objects.length);
  }
  const encryptRef = PDFRef.of(next++);
  file.add(encryptRef, encrypt);
  const xrefRef = PDFRef.of(next++);
  xref.dict.set(name('Encrypt'), encryptRef);
  xref.dict.set(name('Size'), context.obj(next));
  return file.finish(xrefRef);
}

/** AES-256 R6, PDF 1.7'ye Adobe'nin 8. eklentisiyle, PDF 2.0'a doğrudan girer; 1.7 belgede bu belirtilir. */
function declareVersion(context: PDFContext, input: Uint8Array): PDFHeader {
  if (readPdfVersion(input)?.startsWith('2')) return PDFHeader.forVersion(2, 0);
  const catalog = context.lookup(context.trailerInfo.Root, PDFDict);
  const current = catalog.lookup(name('Extensions'));
  const extensions = current instanceof PDFDict ? current : context.obj({});
  extensions.set(name('ADBE'), context.obj({ BaseVersion: '1.7', ExtensionLevel: 8 }));
  catalog.set(name('Extensions'), extensions);
  return PDFHeader.forVersion(1, 7);
}

/**
 * Parolalı dosyayı başka bir okuyucuyla (pdf.js) açıp son sayfasına gider. Açılmayan bir dosya "hazır" diye
 * sunulmasın. unlockPdf burada yetmez: nesneleri sırayla okur, içindekiler tablosundaki hatayı görmez.
 */
async function assertOpens(bytes: Uint8Array, password: string, pageCount: number): Promise<void> {
  const pdfjs = await getPdfJs();
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), password, isEvalSupported: false, useSystemFonts: false, verbosity: 0 });
  try {
    const doc = await task.promise;
    if (doc.numPages !== pageCount) throw new PdfEngineError('INTERNAL');
    await doc.getPage(pageCount);
  } catch (error) {
    throw error instanceof PdfEngineError ? error : mapPdfJsError(error).code === 'CORRUPT' ? new PdfEngineError('CORRUPT') : new PdfEngineError('INTERNAL');
  } finally {
    await task.destroy();
  }
}

export async function lockPdf(input: Uint8Array, options: { password: string }, ctx: EngineContext): Promise<PdfOutput> {
  const { password } = options;
  // Parola bu işlevin dışında hiçbir yerde kalmasın: istek nesnesinden hemen silinir.
  options.password = '';
  assertInputLimits([input]);
  if (typeof password !== 'string' || password.length === 0) throw new PdfEngineError('INVALID_OPTIONS', { reason: 'password' });
  if (standardBytes(password).length > MAX_PASSWORD_BYTES) throw new PdfEngineError('INVALID_OPTIONS', { reason: 'passwordLong' });
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const doc = await loadPdf(input);
  const pageCount = doc.getPageCount();
  await checkpoint(10);

  const { context } = doc;
  const fileKey = random(32);
  const key = await importAesKey(fileKey);
  const encrypt = await encryptDict(context, password, fileKey, key);
  const header = declareVersion(context, input);
  const bytes = await writeEncrypted(context, header, encrypt, key, (done, total) => checkpoint(percentOf(done, total, 10, 60)));

  await checkpoint(60);
  await assertOpens(bytes, password, pageCount);
  await checkpoint(100);
  return { bytes, pageCount };
}
