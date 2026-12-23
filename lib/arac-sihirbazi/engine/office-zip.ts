import JSZip from 'jszip';
import { sniffWord } from './document-type';
import { activeLimits } from './limits';
import { PdfEngineError } from './types';
import { all, child, parseXml, type XmlNode } from './xml';

// Word, Excel ve UDF dosyalarının ortak kabı: içinde XML olan bir zip.

const utf16 = (text: string) => [...text].flatMap((char) => [char.charCodeAt(0), 0]);
function includes(bytes: Uint8Array, needle: readonly number[]): boolean {
  outer: for (let i = 0; i + needle.length <= bytes.length; i++) {
    for (let j = 0; j < needle.length; j++) if (bytes[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

export interface OfficeKind {
  /** Zip'in içinde bulunması gereken dosya; yoksa `wrong` hatası. */
  entry: RegExp;
  wrong: string;
  /** Eski (OLE) biçim ve parolalı dosya için hata nedenleri; biçimde yoksa `wrong`. */
  old?: string;
  locked?: string;
  rtf?: string;
}

export async function openOfficeZip(bytes: Uint8Array, kind: OfficeKind): Promise<JSZip> {
  const fail = (reason: string) => new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason });
  const type = sniffWord(bytes);
  if (type === 'ole') throw fail((includes(bytes, utf16('EncryptedPackage')) ? kind.locked : kind.old) ?? kind.wrong);
  if (type === 'rtf') throw fail(kind.rtf ?? kind.wrong);
  if (type !== 'zip') throw fail(kind.wrong);
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw fail('broken');
  }
  if (!Object.keys(zip.files).some((name) => kind.entry.test(name))) throw fail(kind.wrong);
  // Küçük görünüp açılınca belleği dolduran dosya (zip bombası) baştan reddedilir.
  const { maxTotalBytes } = activeLimits();
  let total = 0;
  for (const file of Object.values(zip.files)) total += (file as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
  if (total > maxTotalBytes) throw new PdfEngineError('TOO_LARGE', { limit: 'totalSize', max: maxTotalBytes, actual: total });
  return zip;
}

/** Zip'in kaydındaki sağlama tutmazsa ya da girdi yarımsa dosya bozuktur. */
async function guard<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch {
    throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'broken' });
  }
}

export function readEntryText(zip: JSZip, path: string): Promise<string | null> {
  const file = zip.file(path);
  return file ? guard(file.async('string')) : Promise.resolve(null);
}
export function readEntryBytes(zip: JSZip, path: string): Promise<Uint8Array | null> {
  const file = zip.file(path);
  return file ? guard(file.async('uint8array')) : Promise.resolve(null);
}

export interface Part {
  path: string;
  root: XmlNode;
  rels: Map<string, string>;
}

export function resolvePath(base: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = base.split('/').slice(0, -1);
  for (const piece of target.split('/')) {
    if (piece === '..') parts.pop();
    else if (piece !== '.' && piece !== '') parts.push(piece);
  }
  return parts.join('/');
}

/** Bir Office parçasını, bağlı olduğu dosyaların yollarıyla birlikte okur. */
export async function readPart(zip: JSZip, path: string): Promise<Part | null> {
  const text = await readEntryText(zip, path);
  if (text === null) return null;
  const at = path.lastIndexOf('/') + 1;
  const relText = await readEntryText(zip, `${path.slice(0, at)}_rels/${path.slice(at)}.rels`);
  const rels = new Map<string, string>();
  for (const rel of all(child(parseXml(relText ?? ''), 'Relationships'), 'Relationship')) {
    if (rel.attrs.TargetMode !== 'External') rels.set(rel.attrs.Id, resolvePath(path, rel.attrs.Target ?? ''));
  }
  return { path, root: parseXml(text), rels };
}

/** Belgenin ana parçasının yolu (_rels/.rels). */
export async function mainPartPath(zip: JSZip, fallback: string): Promise<string> {
  const rels = child(parseXml((await readEntryText(zip, '_rels/.rels')) ?? ''), 'Relationships');
  const target = all(rels, 'Relationship').find((rel) => rel.attrs.Type?.endsWith('/officeDocument'))?.attrs.Target;
  return target ? resolvePath('', target) : fallback;
}

// --- Yazma ------------------------------------------------------------------------------------

/** XML 1.0'da yasak karakterler dosyanın hiç açılmamasına yol açar. */
export function stripInvalidXml(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '');
}

export function escapeXml(value: string): string {
  return stripInvalidXml(value).replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char] ?? char);
}

export const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

/** Dosyaları verilen sırayla zipler; görseller zaten sıkışıktır, yeniden sıkıştırılmaz. */
export async function buildZip(files: readonly (readonly [string, string | Uint8Array])[]): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const [name, content] of files) zip.file(name, content, { createFolders: false, compression: typeof content === 'string' ? 'DEFLATE' : 'STORE' });
  return zip.generateAsync({ type: 'uint8array' });
}
