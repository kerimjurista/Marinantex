import {
  PDFArray, PDFBool, PDFDict, PDFHexString, PDFName, PDFNumber, PDFObjectStreamParser, PDFParser, PDFRawStream,
  PDFRef, PDFStreamWriter, PDFString, PDFXRefStreamParser, type PDFContext, type PDFObject,
} from 'pdf-lib';
import { aesDecryptPdf, aesDecryptRaw, aesEncryptRaw, importAesKey, md5, rc4, sha } from './crypto';
import { assertInputLimits } from './limits';
import { assertPdfSignature, loadPdf } from './load';
import { createCheckpoint, percentOf } from './runtime';
import { PdfEngineError, type EngineContext, type PdfOutput } from './types';

// Parola kaldırma: YALNIZCA kullanıcının verdiği parolayla. Parola doğrulanamazsa hiçbir şey çözülmez;
// parola deneme/tahmin etme kodu yoktur. pdf-lib şifreli belge çözemediği için nesneler onun
// ayrıştırıcısından geçerken burada çözülür ve belge parolasız olarak yeniden yazılır.

const PADDING = Uint8Array.from([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41, 0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80, 0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);

const name = (value: string) => PDFName.of(value);
const isName = (value: PDFObject | undefined, expected: string) => value === name(expected);

export function concat(...parts: Uint8Array[]): Uint8Array {
  const output = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}

function startsWith(value: Uint8Array, expected: Uint8Array): boolean {
  return value.length > 0 && value.length <= expected.length && value.every((byte, index) => expected[index] === byte);
}

type Method = 'none' | 'rc4' | 'aes-object' | 'aes-file';

interface Security {
  version: number;
  revision: number;
  keyBytes: number;
  owner: Uint8Array;
  user: Uint8Array;
  ownerKey: Uint8Array;
  userKey: Uint8Array;
  permissions: number;
  fileId: Uint8Array;
  encryptMetadata: boolean;
  strings: Method;
  streams: Method;
}

function readSecurity(context: PDFContext): Security {
  const dict = context.lookup(context.trailerInfo.Encrypt);
  if (!(dict instanceof PDFDict)) throw new PdfEngineError('CORRUPT');
  const unsupported = () => new PdfEngineError('UNSUPPORTED_ENCRYPTION');
  // Sertifikayla (açık anahtarla) korunan belgede parola yoktur.
  if (!isName(dict.lookup(name('Filter')), 'Standard')) throw unsupported();
  const number = (key: string) => {
    const value = dict.lookup(name(key));
    return value instanceof PDFNumber ? value.asNumber() : undefined;
  };
  const bytes = (key: string) => {
    const value = dict.lookup(name(key));
    return value instanceof PDFString || value instanceof PDFHexString ? value.asBytes() : new Uint8Array(0);
  };
  const version = number('V') ?? 0;
  const revision = number('R') ?? 0;
  if (![1, 2, 4, 5].includes(version) || revision < 2 || revision > 6) throw unsupported();

  let strings: Method = 'rc4';
  let streams: Method = 'rc4';
  if (version >= 4) {
    const filters = dict.lookup(name('CF'));
    const method = (key: string): Method => {
      const filterName = dict.lookup(name(key));
      if (!(filterName instanceof PDFName) || isName(filterName, 'Identity')) return 'none';
      const filter = filters instanceof PDFDict ? filters.lookup(filterName) : undefined;
      const cfm = filter instanceof PDFDict ? filter.lookup(name('CFM')) : undefined;
      if (isName(cfm, 'V2')) return 'rc4';
      if (isName(cfm, 'AESV2')) return 'aes-object';
      if (isName(cfm, 'AESV3')) return 'aes-file';
      if (cfm === undefined || isName(cfm, 'None')) return 'none';
      throw unsupported();
    };
    strings = method('StrF');
    streams = method('StmF');
  }
  const bits = number('Length') ?? 40;
  const keyBytes = version === 1 ? 5 : version === 4 ? 16 : version === 5 ? 32 : Math.min(16, Math.max(5, bits >> 3));
  const id = context.lookup(context.trailerInfo.ID);
  const firstId = id instanceof PDFArray && id.size() > 0 ? id.lookup(0) : undefined;
  const metadataFlag = dict.lookup(name('EncryptMetadata'));
  return {
    version,
    revision,
    keyBytes,
    owner: bytes('O'),
    user: bytes('U'),
    ownerKey: bytes('OE'),
    userKey: bytes('UE'),
    permissions: number('P') ?? 0,
    fileId: firstId instanceof PDFString || firstId instanceof PDFHexString ? firstId.asBytes() : new Uint8Array(0),
    encryptMetadata: !(metadataFlag instanceof PDFBool && !metadataFlag.asBoolean()),
    strings,
    streams,
  };
}

/** Algoritma 2 + 6: kullanıcı parolasından anahtar; parola yanlışsa null. */
function legacyUserKey(password: Uint8Array, security: Security): Uint8Array | null {
  const { revision, keyBytes, permissions, fileId, user } = security;
  const flags = new Uint8Array(4);
  new DataView(flags.buffer).setInt32(0, permissions | 0, true);
  let key = md5(
    concat(
      concat(password, PADDING).subarray(0, 32),
      security.owner.subarray(0, 32),
      flags,
      fileId,
      revision >= 4 && !security.encryptMetadata ? new Uint8Array(4).fill(0xff) : new Uint8Array(0),
    ),
  );
  if (revision >= 3) for (let i = 0; i < 50; i++) key = md5(key.subarray(0, keyBytes));
  key = key.subarray(0, keyBytes);
  if (revision < 3) return startsWith(rc4(key, PADDING), user) ? key : null;
  let check = rc4(key, md5(concat(PADDING, fileId)));
  for (let i = 1; i <= 19; i++) check = rc4(key.map((byte) => byte ^ i), check);
  return startsWith(check, user) ? key : null;
}

/** Algoritma 7: sahip parolası, /O içindeki kullanıcı parolasını verir. */
function legacyOwnerKey(password: Uint8Array, security: Security): Uint8Array | null {
  const { revision, keyBytes } = security;
  let key = md5(concat(password, PADDING).subarray(0, 32));
  if (revision >= 3) for (let i = 0; i < 50; i++) key = md5(key);
  key = key.subarray(0, keyBytes);
  let userPassword = security.owner.subarray(0, 32);
  if (revision < 3) userPassword = rc4(key, userPassword);
  else for (let i = 19; i >= 0; i--) userPassword = rc4(key.map((byte) => byte ^ i), userPassword);
  return legacyUserKey(userPassword, security);
}

/** Algoritma 2.B (AES-256, R6); R5'te tek SHA-256. */
export async function modernHash(password: Uint8Array, salt: Uint8Array, userBytes: Uint8Array, revision: number): Promise<Uint8Array> {
  let key = await sha(256, concat(password, salt, userBytes));
  if (revision < 6) return key;
  for (let round = 0, last = 0; round < 64 || last > round - 32; round++) {
    const block = concat(password, key, userBytes);
    const repeated = new Uint8Array(block.length * 64);
    for (let i = 0; i < 64; i++) repeated.set(block, i * block.length);
    const encrypted = await aesEncryptRaw(await importAesKey(key.subarray(0, 16)), key.subarray(16, 32), repeated);
    const remainder = encrypted.subarray(0, 16).reduce((sum, byte) => sum + byte, 0) % 3;
    key = await sha(remainder === 0 ? 256 : remainder === 1 ? 384 : 512, encrypted);
    last = encrypted[encrypted.length - 1];
  }
  return key.subarray(0, 32);
}

/** Algoritma 2.A: önce sahip, sonra kullanıcı parolası olarak denenir. */
async function modernKey(password: Uint8Array, security: Security): Promise<Uint8Array | null> {
  const { owner, user, ownerKey, userKey, revision } = security;
  if (owner.length < 48 || user.length < 48 || ownerKey.length < 32 || userKey.length < 32) throw new PdfEngineError('CORRUPT');
  const secret = password.subarray(0, 127);
  const candidates = [
    { entry: owner, wrapped: ownerKey, userBytes: user.subarray(0, 48) },
    { entry: user, wrapped: userKey, userBytes: new Uint8Array(0) },
  ];
  for (const { entry, wrapped, userBytes } of candidates) {
    const check = await modernHash(secret, entry.subarray(32, 40), userBytes, revision);
    if (!startsWith(check, entry.subarray(0, 32))) continue;
    const key = await modernHash(secret, entry.subarray(40, 48), userBytes, revision);
    return aesDecryptRaw(await importAesKey(key), new Uint8Array(16), wrapped.subarray(0, 32));
  }
  return null;
}

const WINDOWS_1254: Record<string, number> = { Ğ: 0xd0, İ: 0xdd, Ş: 0xde, ğ: 0xf0, ı: 0xfd, ş: 0xfe };

/**
 * Aynı parolanın bayt karşılıkları. AES-256 belgelerde her zaman UTF-8'dir; eski belgelerde Türkçe
 * harfi programlar farklı kodlar (Latin-1, Windows-1254, UTF-8). Parola değişmez, yalnızca kodlaması.
 */
export function encodePassword(password: string, version: number): Uint8Array[] {
  if (version >= 5) return [new TextEncoder().encode(password.normalize('NFKC'))];
  const typed = password.normalize('NFC');
  const encodings: Uint8Array[] = [];
  const single = Array.from(typed, (char) => WINDOWS_1254[char] ?? char.codePointAt(0) ?? 0x100);
  if (single.every((code) => code < 256)) encodings.push(Uint8Array.from(single));
  const utf8 = new TextEncoder().encode(typed);
  if (encodings.length === 0 || utf8.length !== encodings[0].length) encodings.push(utf8);
  return encodings;
}

async function fileKey(password: string, security: Security): Promise<Uint8Array | null> {
  for (const bytes of encodePassword(password, security.version)) {
    const key = security.version === 5 ? await modernKey(bytes, security) : (legacyOwnerKey(bytes, security) ?? legacyUserKey(bytes, security));
    if (key) return key;
  }
  return null;
}

/** Nesne numarasına göre çözücü: RC4 ve AES-128'de her nesnenin anahtarı ayrıdır. */
function createDecryptor(key: Uint8Array, security: Security) {
  const sharedKey = security.version === 5 ? importAesKey(key) : null;
  return function forObject(ref: PDFRef) {
    const objectKey = (aes: boolean) => {
      const { objectNumber: n, generationNumber: g } = ref;
      const suffix = Uint8Array.from([n & 255, (n >> 8) & 255, (n >> 16) & 255, g & 255, (g >> 8) & 255, ...(aes ? [0x73, 0x41, 0x6c, 0x54] : [])]);
      return md5(concat(key, suffix)).subarray(0, Math.min(key.length + 5, 16));
    };
    let aesKey: Promise<CryptoKey> | null = null;
    return async (method: Method, data: Uint8Array): Promise<Uint8Array> => {
      if (method === 'none') return data;
      if (method === 'rc4') return rc4(objectKey(false), data);
      aesKey ??= method === 'aes-file' && sharedKey ? sharedKey : importAesKey(objectKey(true));
      return aesDecryptPdf(await aesKey, data);
    };
  };
}

type ObjectDecryptor = ReturnType<ReturnType<typeof createDecryptor>>;

export function toHexString(bytes: Uint8Array): PDFHexString {
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return PDFHexString.of(hex);
}

/** Nesnenin içindeki tüm dizgileri change'ten geçirir (çözer ya da şifreler). Dizgi olmayan nesneler olduğu gibi kalır. */
export async function mapStrings(object: PDFObject, change: (bytes: Uint8Array) => Promise<Uint8Array>): Promise<PDFObject> {
  if (object instanceof PDFString || object instanceof PDFHexString) return toHexString(await change(object.asBytes()));
  if (object instanceof PDFDict) {
    // İmza değeri (/Contents) şifrelenmez; /ByteRange imza sözlüğünü ele verir.
    const signature = object.has(name('ByteRange'));
    for (const [key, value] of object.entries()) {
      if (signature && isName(key, 'Contents')) continue;
      const next = await mapStrings(value, change);
      if (next !== value) object.set(key, next);
    }
  } else if (object instanceof PDFArray) {
    for (let i = 0; i < object.size(); i++) {
      const value = object.get(i);
      const next = await mapStrings(value, change);
      if (next !== value) object.set(i, next);
    }
  }
  return object;
}

async function decryptStrings(object: PDFObject, method: Method, decrypt: ObjectDecryptor): Promise<PDFObject> {
  return method === 'none' ? object : mapStrings(object, (bytes) => decrypt(method, bytes));
}

/** Akışın kendi /Crypt süzgeci varsa (genelde Identity) içerik şifresizdir; süzgeç listeden çıkarılır. */
export function removeCryptFilter(dict: PDFDict): boolean {
  const filter = dict.lookup(name('Filter'));
  if (isName(filter, 'Crypt')) {
    dict.delete(name('Filter'));
    dict.delete(name('DecodeParms'));
    return true;
  }
  if (!(filter instanceof PDFArray) || filter.size() === 0 || !isName(filter.lookup(0), 'Crypt')) return false;
  filter.remove(0);
  const params = dict.lookup(name('DecodeParms'));
  if (params instanceof PDFArray && params.size() > 0) params.remove(0);
  return true;
}

async function decryptStream(stream: PDFRawStream, security: Security, decrypt: ObjectDecryptor): Promise<PDFRawStream> {
  const { dict } = stream;
  await decryptStrings(dict, security.strings, decrypt);
  const plain = removeCryptFilter(dict) || (!security.encryptMetadata && isName(dict.lookup(name('Type')), 'Metadata'));
  return plain ? stream : PDFRawStream.of(dict, await decrypt(security.streams, stream.contents));
}

/** pdf-lib ayrıştırıcısının kullandığımız iç yüzeyi (sürüm package.json'da sabittir). */
interface ParserInternals {
  context: PDFContext;
  parseIndirectObjectHeader(): PDFRef;
  skipWhitespaceAndComments(): void;
  parseObject(): PDFObject;
  parseIndirectObject(): Promise<PDFRef>;
  parseDocument(): Promise<PDFContext>;
}

/** Belgeyi ayrıştırır; her nesne kaydedilmeden önce visit'ten geçer (null: nesne atlanır). */
async function parseObjects(input: Uint8Array, visit: (ref: PDFRef, object: PDFObject) => Promise<PDFObject | null>): Promise<PDFContext> {
  const parser = PDFParser.forBytesWithOptions(input) as unknown as ParserInternals;
  let failure: unknown = null;
  parser.parseIndirectObject = async () => {
    const ref = parser.parseIndirectObjectHeader();
    parser.skipWhitespaceAndComments();
    const object = parser.parseObject();
    const type = object instanceof PDFRawStream ? object.dict.lookup(name('Type')) : undefined;
    if (isName(type, 'XRef')) {
      PDFXRefStreamParser.forStream(object as PDFRawStream).parseIntoContext();
      return ref;
    }
    let visited: PDFObject | null = null;
    try {
      visited = await visit(ref, object);
    } catch (error) {
      // pdf-lib nesne hatalarını yutar; iptal ve bellek hataları kaybolmasın.
      failure ??= error;
      throw error;
    }
    if (visited && isName(type, 'ObjStm')) await PDFObjectStreamParser.forStream(visited as PDFRawStream).parseIntoContext();
    else if (visited) parser.context.assign(ref, visited);
    return ref;
  };
  try {
    const context = await parser.parseDocument();
    if (failure) throw failure;
    return context;
  } catch (error) {
    throw failure ?? (error instanceof PdfEngineError ? error : new PdfEngineError('CORRUPT'));
  }
}

export async function unlockPdf(input: Uint8Array, options: { password: string }, ctx: EngineContext): Promise<PdfOutput> {
  assertInputLimits([input]);
  assertPdfSignature(input);
  const { password } = options;
  // Parola bu işlevin dışında hiçbir yerde kalmasın: istek nesnesinden hemen silinir.
  options.password = '';
  if (typeof password !== 'string' || password.length === 0) throw new PdfEngineError('INVALID_OPTIONS', { reason: 'password' });
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);

  let total = 0;
  const outline = await parseObjects(input, async (_ref, object) => {
    await checkpoint(0);
    total++;
    return object instanceof PDFRawStream ? null : object;
  });
  const encryptEntry = outline.trailerInfo.Encrypt;
  if (!encryptEntry) throw new PdfEngineError('INVALID_OPTIONS', { reason: 'notEncrypted' });
  const security = readSecurity(outline);
  const key = await fileKey(password, security);
  if (!key) {
    // Belge parolasız AÇILIYORSA yalnızca kısıtlıdır; kullanıcı yanlış parolayı aramasın diye söylenir. Çözülmez.
    const restrictedOnly = (await fileKey('', security)) !== null;
    throw new PdfEngineError('WRONG_PASSWORD', restrictedOnly ? { restrictedOnly } : undefined);
  }
  await checkpoint(10);

  const forObject = createDecryptor(key, security);
  let done = 0;
  const context = await parseObjects(input, async (ref, object) => {
    await checkpoint(percentOf(++done, total, 10, 80));
    if (ref === encryptEntry) return null;
    const decrypt = forObject(ref);
    return object instanceof PDFRawStream ? decryptStream(object, security, decrypt) : decryptStrings(object, security.strings, decrypt);
  });
  context.trailerInfo.Encrypt = undefined;
  const bytes = await PDFStreamWriter.forContext(context, 50).serializeToBuffer();
  await checkpoint(90);
  // Çıktı yeniden açılır: sayfaları okunamayan bir dosya "hazır" diye sunulmasın.
  const result = { bytes, pageCount: (await loadPdf(bytes)).getPageCount() };
  await checkpoint(100);
  return result;
}
