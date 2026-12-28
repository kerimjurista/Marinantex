import type { JSONContent } from '@tiptap/react';

/**
 * Taslaktaki büyük görseller. localStorage bütün belgeler için yaklaşık 5 MB yer verir, tek bir fotoğraf onu doldurur.
 * Görselin kendisi tarayıcının büyük deposunda (IndexedDB) durur, taslakta yerine kısa bir adres yazılır.
 */
const PREFIX = 'lexlieu-gorsel:';
/** Bundan kısa görsel taslağın içinde kalır. */
const MIN_LENGTH = 32 * 1024;
/** Başka sekmenin yeni eklediği görsel, taslağı yazılmadan silinmesin. */
const KEEP_MS = 24 * 60 * 60 * 1000;

export type ImageRecord = { id: string; src: string; at: number };
/** Görsellerin durduğu yer; testte bellek, tarayıcıda IndexedDB. */
export type ImageStore = {
  put(records: ImageRecord[]): Promise<void>;
  get(ids: string[]): Promise<ImageRecord[]>;
  /** Eklenme anlarıyla bütün kimlikler. */
  list(): Promise<Array<{ id: string; at: number }>>;
  remove(ids: string[]): Promise<void>;
};

/** Metnin değişmez kısa kimliği. Aynı görsel iki belgede de olsa bir kez saklanır. */
function hash(text: string, seed: number): string {
  let a = 0xdeadbeef ^ seed;
  let b = 0x41c6ce57 ^ seed;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0');
}

/** Taslak her duraklamada yazılır; aynı görselin kimliği yeniden hesaplanmaz. */
const known = new Map<string, string>();
const KNOWN_LIMIT = 200;
function imageId(src: string): string {
  let id = known.get(src);
  if (!id) {
    id = `${hash(src, 1)}${hash(src, 2)}-${src.length.toString(36)}`;
    if (known.size >= KNOWN_LIMIT) known.clear();
    known.set(src, id);
  }
  return id;
}

const isImage = (value: string) => value.length >= MIN_LENGTH && value.startsWith('data:image/');
const isAddress = (value: string) => value.startsWith(PREFIX);

/** Aynı görsel belgede kendisiyle, taslakta adresiyle durur; karşılaştırmada ikisi birdir. */
export const imageAddress = (text: string): string => (isImage(text) ? PREFIX + imageId(text) : text);

/** Belgedeki yazıları `change`ten geçirir; değişmeyen bölümler aynı nesne kalır. Kullanıcının yazdığı metne (`text`) dokunulmaz. */
function mapStrings<Value>(value: Value, change: (text: string) => string): Value {
  if (typeof value === 'string') return change(value) as Value;
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    const next = value.map((item: unknown) => mapStrings(item, change));
    return next.some((item, index) => item !== value[index]) ? (next as Value) : value;
  }
  const changed: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (key === 'text') continue;
    const mapped = mapStrings(item as unknown, change);
    if (mapped !== item) changed[key] = mapped;
  }
  return Object.keys(changed).length ? { ...value, ...changed } : value;
}

/** Büyük görselleri belgeden ayırır. Zaten ayrılmış belge olduğu gibi döner. */
export function packImages(content: JSONContent): { content: JSONContent; images: Map<string, string> } {
  const images = new Map<string, string>();
  const packed = mapStrings(content, (text) => {
    if (!isImage(text)) return text;
    const id = imageId(text);
    images.set(id, text);
    return PREFIX + id;
  });
  return { content: packed, images };
}

export function hasPackedImages(content: JSONContent): boolean {
  let found = false;
  mapStrings(content, (text) => {
    if (isAddress(text)) found = true;
    return text;
  });
  return found;
}

/** Ayrılan görselleri yerine koyar. `missing`: depoda bulunamayan görsel sayısı. */
export async function restoreImages(content: JSONContent, store: ImageStore = browserImages): Promise<{ content: JSONContent; missing: number }> {
  const ids = new Set<string>();
  mapStrings(content, (text) => {
    if (isAddress(text)) ids.add(text.slice(PREFIX.length));
    return text;
  });
  if (!ids.size) return { content, missing: 0 };
  const records = await store.get([...ids]).catch(() => []);
  const images = new Map(records.map(({ id, src }) => [id, src]));
  return {
    content: mapStrings(content, (text) => (isAddress(text) ? images.get(text.slice(PREFIX.length)) ?? text : text)),
    missing: [...ids].filter((id) => !images.has(id)).length,
  };
}

/** Bu sekmede depoya yazıldığı kesinleşen görseller. */
export class ImageKeeper {
  private readonly kept = new Set<string>();

  constructor(private readonly store: ImageStore = browserImages) {}

  holds(images: Map<string, string>): boolean {
    return [...images.keys()].every((id) => this.kept.has(id));
  }

  /** Görseller diske yazılınca `true`, yer yoksa veya depo kapalıysa `false`. */
  async keep(images: Map<string, string>): Promise<boolean> {
    const fresh = [...images].filter(([id]) => !this.kept.has(id));
    if (!fresh.length) return true;
    try {
      await this.store.put(fresh.map(([id, src]) => ({ id, src, at: Date.now() })));
    } catch {
      return false;
    }
    for (const [id] of fresh) this.kept.add(id);
    return true;
  }
}

/** Hiçbir taslakta, önceki belgede veya çöp kutusunda geçmeyen eski görselleri siler. */
export async function sweepImages(local: Pick<Storage, 'length' | 'key' | 'getItem'>, store: ImageStore = browserImages, now = Date.now()): Promise<number> {
  const old = (await store.list()).filter(({ at }) => now - at > KEEP_MS);
  if (!old.length) return 0;
  let saved = '';
  for (let index = 0; index < local.length; index += 1) {
    const key = local.key(index);
    if (key?.startsWith('lexlieu:')) saved += `${local.getItem(key) ?? ''}\n`;
  }
  const unused = old.filter(({ id }) => !saved.includes(PREFIX + id)).map(({ id }) => id);
  if (unused.length) await store.remove(unused);
  return unused.length;
}

const DATABASE = 'lexlieu-udf-gorseller';
const TABLE = 'images';
let opening: Promise<IDBDatabase> | null = null;

function database(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = window.indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(TABLE, { keyPath: 'id' }).createIndex('at', 'at');
    request.onsuccess = () => {
      const db = request.result;
      const forget = () => {
        opening = null;
      };
      db.onclose = forget;
      db.onversionchange = () => {
        forget();
        db.close();
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error('IndexedDB'));
    request.onblocked = () => reject(new Error('IndexedDB'));
  }).catch((cause: unknown) => {
    opening = null;
    throw cause;
  });
  return opening;
}

/** İşlem diske yazılınca biter; yalnız istek başarılı diye kaydedilmiş sayılmaz. */
async function run<Result>(mode: IDBTransactionMode, work: (table: IDBObjectStore) => Array<IDBRequest<Result>>): Promise<Result[]> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(TABLE, mode, { durability: 'strict' });
    const requests = work(transaction.objectStore(TABLE));
    transaction.oncomplete = () => resolve(requests.map((request) => request.result));
    transaction.onerror = transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB'));
  });
}

export const browserImages: ImageStore = {
  put: async (records) => void (await run('readwrite', (table) => records.map((record) => table.put(record)))),
  get: async (ids) => (await run<ImageRecord | undefined>('readonly', (table) => ids.map((id) => table.get(id)))).filter((record) => record !== undefined),
  // Yalnız dizin okunur; görsellerin kendisi belleğe alınmaz.
  list: async () => {
    const db = await database();
    return new Promise((resolve, reject) => {
      const found: Array<{ id: string; at: number }> = [];
      const request = db.transaction(TABLE).objectStore(TABLE).index('at').openKeyCursor();
      request.onerror = () => reject(request.error ?? new Error('IndexedDB'));
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) return resolve(found);
        found.push({ id: String(cursor.primaryKey), at: Number(cursor.key) });
        cursor.continue();
      };
    });
  },
  remove: async (ids) => void (await run('readwrite', (table) => ids.map((id) => table.delete(id)))),
};
