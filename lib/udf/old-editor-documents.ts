import type { JSONContent } from '@tiptap/react';
import { isBlank, type BrowserDocument, type BrowserStore } from './browser-documents';

/** Kaldırılan "Belgeler" editörünün bu tarayıcıda bıraktığı kayıtlar. */
const INDEX_KEY = 'editor-unified:document-index';
const contentKey = (id: string) => `editor-unified:draft:${id}`;
/** Noblerai'den gelen belgenin asıl adı; dizinde yerine ilk satır yazılmış olabilir. */
const NAMES_KEY = 'lexlieu.noblerai.editor.v1';
const PLACEHOLDER = 'Belge metnini yazın...';

type Store = BrowserStore & Pick<Storage, 'removeItem'>;
type IndexItem = { id: string; title?: string; updatedAt?: string };

function readList<Item>(store: Store, key: string): Item[] {
  try {
    const items: unknown = JSON.parse(store.getItem(key) ?? '[]');
    return Array.isArray(items) ? items.filter((item: { id?: unknown } | null) => typeof item?.id === 'string') : [];
  } catch {
    return [];
  }
}

function readContent(store: Store, id: string): JSONContent | null {
  try {
    const saved = JSON.parse(store.getItem(contentKey(id)) ?? 'null') as { canonical?: { content?: JSONContent } } | null;
    const content = saved?.canonical?.content;
    return content?.type === 'doc' && !isBlank(content) && !isPlaceholder(content) ? content : null;
  } catch {
    return null;
  }
}

function isPlaceholder({ content }: JSONContent): boolean {
  return content?.length === 1 && content[0]?.content?.length === 1 && content[0].content[0]?.text === PLACEHOLDER;
}

export function readOldDocuments(store: Store): BrowserDocument[] {
  const names = new Map(readList<{ id: string; name?: string }>(store, NAMES_KEY).map((entry) => [entry.id, entry.name]));
  return readList<IndexItem>(store, INDEX_KEY).flatMap((item) => {
    const content = readContent(store, item.id);
    const savedAt = item.updatedAt && Number.isFinite(Date.parse(item.updatedAt)) ? item.updatedAt : new Date(0).toISOString();
    return content ? [{ id: item.id, name: (names.get(item.id) ?? item.title)?.trim() || 'Adsız belge', content, savedAt }] : [];
  });
}

export function removeOldDocument(store: Store, id: string): void {
  try {
    store.setItem(INDEX_KEY, JSON.stringify(readList<IndexItem>(store, INDEX_KEY).filter((item) => item.id !== id)));
    store.removeItem(contentKey(id));
  } catch {
    // Depolama kapalıysa kayıt yerinde kalır.
  }
}
