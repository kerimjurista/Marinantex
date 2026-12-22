import type { JSONContent } from '@tiptap/react';

/** Tarayıcıda saklanan belge: eski taslak veya kullanıcının kendi şablonu. */
export type BrowserDocument = { id: string; name: string; content: JSONContent; savedAt: string };

export type BrowserStore = Pick<Storage, 'getItem' | 'setItem'>;

const RECENT_LIMIT = 10;

export const recentKey = (owner: string) => `lexlieu:udf-recent:${owner}`;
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

/** En yenisi başta durur. Yer yetmezse en eskiler düşer; yeni belge hiç sığmazsa `false` döner. */
export function keepRecent(store: BrowserStore, key: string, item: BrowserDocument): boolean {
  const items = [item, ...readDocuments(store, key).filter((other) => other.id !== item.id)].slice(0, RECENT_LIMIT);
  for (; items.length; items.pop()) {
    if (write(store, key, items)) return true;
  }
  return false;
}

export function saveTemplate(store: BrowserStore, key: string, item: BrowserDocument): boolean {
  return write(store, key, [item, ...readDocuments(store, key)]);
}

export function removeDocument(store: BrowserStore, key: string, id: string): BrowserDocument[] {
  const items = readDocuments(store, key).filter((item) => item.id !== id);
  write(store, key, items);
  return items;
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

function write(store: BrowserStore, key: string, items: BrowserDocument[]): boolean {
  try {
    store.setItem(key, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}
