import { PDFArray, PDFDict, PDFHexString, PDFInvalidObject, PDFName, PDFRawStream, PDFRef, PDFStream, PDFString, type PDFDocument, type PDFObject } from 'pdf-lib';

// Kayıpsız temizlik: belgenin görünen içeriğine dokunmaz.

const name = (value: string) => PDFName.of(value);

function dictOf(object: PDFObject | undefined): PDFDict | undefined {
  if (object instanceof PDFDict) return object;
  return object instanceof PDFStream ? object.dict : undefined;
}

/**
 * Hiçbir yerden kullanılmayan nesneleri siler. pdf-lib yalnızca bağlantısı koparılan nesneyi dosyada
 * bırakır; "temizlenen" eski belge bilgileri bu yüzden gerçekten silinmelidir.
 */
export function removeUnusedObjects(doc: PDFDocument): number {
  const { context } = doc;
  const used = new Set<PDFRef>();
  const queue: (PDFObject | undefined)[] = [context.trailerInfo.Root, context.trailerInfo.Info, context.trailerInfo.ID];
  while (queue.length > 0) {
    const object = queue.pop();
    if (object instanceof PDFRef) {
      if (used.has(object)) continue;
      used.add(object);
      queue.push(context.lookup(object));
      continue;
    }
    // Ayrıştırılamayan nesnenin nelere bağlı olduğu bilinemez; risk alınmaz, hiçbir şey silinmez.
    if (object instanceof PDFInvalidObject) return 0;
    if (object instanceof PDFArray) for (const item of object.asArray()) queue.push(item);
    const dict = dictOf(object);
    if (dict) for (const value of dict.values()) queue.push(value);
  }
  let removed = 0;
  for (const [ref] of context.enumerateIndirectObjects()) {
    if (used.has(ref)) continue;
    context.delete(ref);
    removed++;
  }
  return removed;
}

function visitDicts(object: PDFObject | undefined, visit: (dict: PDFDict) => void): void {
  const dict = dictOf(object);
  if (dict) {
    visit(dict);
    for (const value of dict.values()) visitDicts(value, visit);
  } else if (object instanceof PDFArray) for (const item of object.asArray()) visitDicts(item, visit);
}

/** XMP bilgi akışları (belge, sayfa ve görsel düzeyinde) ile programların gömdüğü özel verileri siler. */
export function removeEmbeddedMetadata(doc: PDFDocument): void {
  const keys = ['Metadata', 'PieceInfo', 'LastModified'].map(name);
  for (const [, object] of doc.context.enumerateIndirectObjects()) {
    visitDicts(object, (dict) => {
      for (const key of keys) dict.delete(key);
    });
  }
}

/** Sıkıştırılmadan saklanmış akışları kayıpsız sıkıştırır. */
export function deflateRawStreams(doc: PDFDocument): void {
  const { context } = doc;
  for (const [ref, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFRawStream) || object.contents.length < 128) continue;
    const { dict } = object;
    if (dict.has(name('Filter')) || dict.has(name('F'))) continue;
    const packed = context.flateStream(object.contents).getContents();
    if (packed.length >= object.contents.length) continue;
    dict.set(name('Filter'), name('FlateDecode'));
    dict.delete(name('DecodeParms'));
    context.assign(ref, PDFRawStream.of(dict, packed));
  }
}

/** Bilgi alanındaki metin; okunamayan ya da metin olmayan değerde undefined. */
export function readText(value: PDFObject | undefined): string | undefined {
  if (!(value instanceof PDFString || value instanceof PDFHexString)) return undefined;
  try {
    const bytes = value.asBytes();
    if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return new TextDecoder().decode(bytes);
    return value.decodeText();
  } catch {
    return undefined;
  }
}
