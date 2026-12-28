import type { JSONContent } from '@tiptap/react';
import { imageAddress } from './image-vault';
import { paragraphsKey } from './paragraphs';

/** Tarayıcıda saklanan belge: eski taslak veya kullanıcının kendi şablonu. */
export type BrowserDocument = {
  id: string;
  name: string;
  content: JSONContent;
  savedAt: string;
  /** Kaydın hesapta da bulunduğu. Hesaptan silinirse buradan da kalkar. */
  inAccount?: boolean;
  /** Belgenin hesaptaki taslağı; yeniden açılınca aynı taslağa yazılır. */
  account?: { id: string; revision: number };
};

/** Hesaptaki kaydı olan belgenin tek kimliği odur; aynı belge iki kimlikle iki satır olmasın. */
export const documentId = (item: { id: string; account?: { id: string } }): string => item.account?.id ?? item.id;

export type BrowserStore = Pick<Storage, 'getItem' | 'setItem'>;

const RECENT_LIMIT = 60;
/** Tarayıcı bütün kayıtlar için bundan fazlasını vermez; daha uzun metin için eski belgeler boşuna silinmez. */
export const STORE_LIMIT = 5_200_000;

export const VISITOR = 'visitor';
export const draftStorageKey = (owner: string) => `lexlieu:udf-draft:${owner}`;
export const letterheadKey = (owner: string) => `lexlieu:udf-letterhead:${owner}`;
export const recentKey = (owner: string) => `lexlieu:udf-recent:${owner}`;
export const trashKey = (owner: string) => `lexlieu:udf-trash:${owner}`;
export const templatesKey = (owner: string) => `lexlieu:udf-templates:${owner}`;

export function readDocuments(store: BrowserStore, key: string): BrowserDocument[] {
  try {
    const items: unknown = JSON.parse(store.getItem(key) ?? '[]');
    return Array.isArray(items)
      ? items.filter((item: Partial<BrowserDocument> | null) => item && typeof item.id === 'string' && typeof item.name === 'string' && item.content?.type === 'doc')
      : [];
  } catch {
    return [];
  }
}

/** Veritabanı alan sırasını değiştirir; karşılaştırma sıradan etkilenmez. */
export function sameContent(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a === 'string' && typeof b === 'string') return imageAddress(a) === imageAddress(b);
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const [left, right] = [a, b].map((value) => Object.entries(value).filter(([, item]) => item !== undefined && item !== null));
  return left.length === right.length && left.every(([key, value]) => sameContent(value, (b as Record<string, unknown>)[key]));
}

/** Hesaba yazılan taslağın buradaki kopyası kalkar. Yazılandan farklıysa, örneğin başka sekmenin gönderemediği hâliyse, durur. */
export function removeSaved(store: BrowserStore, key: string, account: string, saved: Pick<BrowserDocument, 'name' | 'content'>) {
  const items = readDocuments(store, key);
  const rest = items.filter((item) => item.account?.id !== account || item.name !== saved.name || !sameContent(item.content, saved.content));
  if (rest.length < items.length) write(store, key, rest);
}

/** Taslak hesaptan silindi; tarayıcıdaki kopya bağımsız kalır. */
export function unlinkAccount(store: BrowserStore, key: string, account: string) {
  const items = readDocuments(store, key);
  if (items.some((item) => item.account?.id === account)) write(store, key, items.map((item) => (item.account?.id === account ? { ...item, account: undefined } : item)));
}

/** En yenisi başta durur. Yer yetmezse önce çöp kutusunun, sonra listenin en eskileri düşer; yeni belge hiç sığmazsa `false` döner. */
export function keepRecent(store: BrowserStore, key: string, item: BrowserDocument, trash?: string): boolean {
  if (JSON.stringify(item).length > STORE_LIMIT) return false;
  const items = [item, ...readDocuments(store, key).filter((other) => other.id !== item.id)].slice(0, RECENT_LIMIT);
  while (items.length) {
    if (write(store, key, items)) return true;
    if (!trash || !dropOldest(store, trash)) items.pop();
  }
  return false;
}

/** Listeyi olduğu gibi yazar; yer yoksa `false` döner ve eskisi kalır. */
export const writeDocuments = write;

export function saveTemplate(store: BrowserStore, key: string, item: BrowserDocument): boolean {
  return write(store, key, [item, ...readDocuments(store, key)]);
}

export function removeDocument(store: BrowserStore, key: string, id: string): BrowserDocument[] {
  const items = readDocuments(store, key).filter((item) => item.id !== id);
  write(store, key, items);
  return items;
}

/** Açık belge her şeyden önce gelir; yer yetmezse önce çöp kutusunun, sonra önceki belgelerin en eskileri silinir. */
export function writeDraftText(store: BrowserStore, key: string, text: string, recent: string, trash: string): boolean {
  if (text.length > STORE_LIMIT) return false;
  do {
    try {
      store.setItem(key, text);
      return true;
    } catch {
      // Yer açılıp yeniden denenir.
    }
  } while (dropOldest(store, trash) || dropOldest(store, recent));
  return false;
}

/** Tarayıcıda yer açmak için en eski belgeyi siler; silecek belge yoksa `false` döner. */
export function dropOldest(store: BrowserStore, key: string): boolean {
  const items = readDocuments(store, key);
  return items.pop() !== undefined && write(store, key, items);
}

/** Yazı, tablo veya görsel içermeyen belge saklanmaz. */
export function isBlank(content: JSONContent): boolean {
  if (content.type === 'text') return !content.text?.trim();
  if (content.type && /image|table/i.test(content.type)) return false;
  return (content.content ?? []).every(isBlank);
}

/** Aynı adla ikinci kayıt "Ad (2)" olur. */
export function uniqueName(name: string, taken: string[]): string {
  let next = name;
  for (let copy = 2; taken.includes(next); copy += 1) next = `${name} (${copy})`;
  return next;
}

/**
 * Giriş yapmadan bu tarayıcıda yazılanları hesabın kayıtlarına taşır; hesabın kendi belgelerinin üstüne yazmaz.
 * Taşınan bölümler girişsiz görünümden kalkar. Bir belge taşındıysa `true` döner.
 */
export function adoptVisitorDocuments(store: BrowserStore & Pick<Storage, 'removeItem'>, owner: string): boolean {
  if (owner === VISITOR) return false;
  let moved = false;
  const move = (key: (owner: string) => string, value: string) => {
    try {
      store.setItem(key(owner), value);
      store.removeItem(key(VISITOR));
      return true;
    } catch {
      // Yer yoksa kayıt eski yerinde kalır.
      return false;
    }
  };
  for (const key of [recentKey, templatesKey, paragraphsKey, trashKey]) {
    const theirs = readDocuments(store, key(VISITOR));
    if (!theirs.length) continue;
    const own = readDocuments(store, key(owner));
    const done = move(key, JSON.stringify([...own, ...theirs.filter(({ id }) => !own.some((item) => item.id === id))]));
    // Yalnız çöp kutusu taşındıysa kullanıcıya belge taşındı denmez.
    if (key !== trashKey) moved = done || moved;
  }
  const letterhead = store.getItem(letterheadKey(VISITOR));
  if (letterhead && !store.getItem(letterheadKey(owner))) move(letterheadKey, letterhead);

  const text = store.getItem(draftStorageKey(VISITOR));
  if (!text) return moved;
  if (!store.getItem(draftStorageKey(owner))) return move(draftStorageKey, text) || moved;
  try {
    const { id, name, content, savedAt } = JSON.parse(text) as Partial<BrowserDocument>;
    if (content?.type !== 'doc' || isBlank(content)) return moved;
    // Hesabın açık taslağı yerinde kalır, girişsiz yazılan “Önceki belgeler”e konur.
    const item = { id: id ?? crypto.randomUUID(), name: name?.trim() || 'Yeni belge', content, savedAt: savedAt ?? new Date().toISOString() };
    if (!write(store, recentKey(owner), [item, ...readDocuments(store, recentKey(owner)).filter((other) => other.id !== item.id)])) return moved;
    store.removeItem(draftStorageKey(VISITOR));
    return true;
  } catch {
    return moved;
  }
}

function write(store: BrowserStore, key: string, items: BrowserDocument[]): boolean {
  try {
    store.setItem(key, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}
