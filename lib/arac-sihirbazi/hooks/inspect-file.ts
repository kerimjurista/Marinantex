import { sniffTextEncoding, sniffWord } from '../engine/document-type';
import { IMAGE_HEADER_BYTES, sniffImage } from '../engine/image-type';
import type { PdfInspection } from '../engine/inspect';
import { findPdfHeader, HEADER_SEARCH_BYTES } from '../engine/signature';
import { PdfEngineError } from '../engine/types';
import type { AcceptedKind } from '../registry';
import { getEngineClient } from '../worker/client';

// Dosya denetimi. Araç sayfası dosyanın kendi türünde olduğunu doğrular; giriş sayfası türü kendisi bulur.

type Client = Pick<ReturnType<typeof getEngineClient>, 'call'>;

/** Giriş sayfasında denetlenen dosya araçta yeniden baştan okunmasın. Dosya bırakılınca kayıt da silinir. */
const inspected = new WeakMap<File, { accepts: AcceptedKind; info: PdfInspection }>();

const readHead = async (file: File, length: number) => new Uint8Array(await file.slice(0, length).arrayBuffer());

/** Dosyayı açılabildiği kadarıyla kontrol eder; sorun varsa hata fırlatır. null: dosya bu arada kaldırıldı. */
export async function inspectFile(file: File, accepts: AcceptedKind, removed: () => boolean = () => false, client?: Client): Promise<PdfInspection | null> {
  const known = inspected.get(file);
  if (known?.accepts === accepts) return known.info;
  // Uzantıya güvenilmez: önce yalnızca ilk baytlar okunur, tür yanlışsa dosyanın tamamı hiç okunmaz.
  const head = await readHead(file, accepts === 'image' ? IMAGE_HEADER_BYTES : HEADER_SEARCH_BYTES + 8);
  if (accepts === 'image') {
    const type = sniffImage(head);
    if (type === 'heic') throw new PdfEngineError('UNSUPPORTED_IMAGE', { reason: 'heic' });
    if (!type) throw new PdfEngineError('UNSUPPORTED_IMAGE');
  } else if (accepts === 'word') {
    if (!sniffWord(head)) throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'notWord' });
  } else if (accepts === 'udf') {
    if (sniffWord(head) !== 'zip') throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'notUdf' });
  } else if (accepts === 'excel') {
    if (!['zip', 'ole'].includes(sniffWord(head) ?? '')) throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'notExcel' });
  } else if (accepts === 'pdf' && findPdfHeader(head) < 0) throw new PdfEngineError('NOT_A_PDF');
  // Kullanıcı dosyayı bu arada kaldırdıysa tamamı okunmaz.
  if (removed()) return null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const info = await inspectBytes(bytes, accepts, client ?? getEngineClient());
  inspected.set(file, { accepts, info });
  return info;
}

async function inspectBytes(bytes: Uint8Array, accepts: AcceptedKind, client: Client): Promise<PdfInspection> {
  if (accepts === 'pdf') return client.call('inspect', bytes, {});
  const other: PdfInspection = { pageCount: null, encrypted: false, hasSignature: false, hasTextLayer: false, pageSizes: [], pdfVersion: null, fileSize: bytes.byteLength, metadata: {} };
  if (accepts === 'word') await client.call('inspectWord', bytes, {});
  else if (accepts === 'excel') await client.call('inspectExcel', bytes, {});
  else if (accepts === 'udf') await client.call('inspectUdf', bytes, {});
  else if (accepts === 'text') await client.call('inspectText', bytes, {});
  else return { ...other, image: await client.call('inspectImage', bytes, {}) };
  return other;
}

const OFFICE: Record<string, AcceptedKind> = { docx: 'word', doc: 'word', rtf: 'word', xlsx: 'excel', xlsm: 'excel', xls: 'excel', udf: 'udf' };

/** Dosyanın olabileceği türler, en olası başta. Word, Excel ve UDF'nin üçü de zip'tir; ilk baytlar onları ayırmaz. */
async function possibleKinds(file: File): Promise<AcceptedKind[]> {
  const head = await readHead(file, HEADER_SEARCH_BYTES + 8);
  const extension = /\.([^.]+)$/.exec(file.name)?.[1].toLowerCase() ?? '';
  const named = OFFICE[extension];
  const office = sniffWord(head);
  if (office === 'zip') return named ? [named, ...(['word', 'excel', 'udf'] as const).filter((kind) => kind !== named)] : ['word', 'excel', 'udf'];
  if (office) return [named === 'excel' ? 'excel' : 'word'];
  if (sniffImage(head)) return ['image'];
  if (findPdfHeader(head) >= 0) return ['pdf'];
  // Metnin imzası yoktur; HTML gibi başka metin dosyaları yanlışlıkla alınmasın diye uzantıya da bakılır.
  if (extension === 'txt' && sniffTextEncoding(head)) return ['text'];
  // İçeriği adıyla uyuşmayan dosyada kullanıcıya o türün açıklaması gösterilir.
  if (extension === 'pdf') throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'fakePdf' });
  return named ? [named] : [];
}

export interface IdentifiedFiles {
  kind: AcceptedKind;
  /** Yalnızca tek dosyada dolu; birden fazla dosyayı seçilen araç tek tek denetler. */
  info: PdfInspection | null;
}

/** Bırakılan dosyaların türünü bulur. Birden fazla dosya yalnızca hepsi PDF ya da hepsi görselse birlikte işlenir. */
export async function identifyFiles(files: readonly File[], client?: Client): Promise<IdentifiedFiles> {
  if (files.length > 1) {
    const kinds = new Set<AcceptedKind | undefined>();
    for (const file of files) kinds.add((await possibleKinds(file))[0]);
    const [kind] = kinds;
    if (kinds.size === 1 && (kind === 'pdf' || kind === 'image')) return { kind, info: null };
    throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'mixed' });
  }
  const [file] = files;
  const kinds = await possibleKinds(file);
  let first: unknown = null;
  for (const kind of kinds) {
    try {
      return { kind, info: await inspectFile(file, kind, undefined, client) };
    } catch (error) {
      // Yalnızca "bu tür değil" hatasında sıradaki tür denenir; zaman aşımı gibi sorunlar olduğu gibi bildirilir.
      if (!(error instanceof PdfEngineError) || error.code !== 'UNSUPPORTED_DOCUMENT') throw error;
      first ??= error;
    }
  }
  const named = OFFICE[/\.([^.]+)$/.exec(file.name)?.[1].toLowerCase() ?? ''];
  throw first && (named || kinds.length === 1) ? first : new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'unknown' });
}
