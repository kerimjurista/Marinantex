import { trashCutoff } from '@/lib/dashboard/trash-days';
import { readDocuments, recentKey, templatesKey, trashKey, writeDocuments, type BrowserDocument, type BrowserStore } from './browser-documents';
import { paragraphsKey } from './paragraphs';

/** Belgenin silinmeden önceki yeri. "old": kaldırılan editörden kalan belge. */
export type TrashSource = 'browser' | 'old' | 'template' | 'paragraph';
export type TrashedDocument = BrowserDocument & { deletedAt: string; from: TrashSource };

/** Bu tarayıcıdaki çöp kutusu. Süresi dolanlar okunurken silinir. */
export function readBrowserTrash(store: BrowserStore, owner: string): TrashedDocument[] {
  const all = readDocuments(store, trashKey(owner)) as TrashedDocument[];
  const kept = all.filter((item) => item.deletedAt > trashCutoff());
  if (kept.length < all.length) writeDocuments(store, trashKey(owner), kept);
  return kept;
}

/**
 * Belgeyi çöp kutusuna taşır. `take` belgeyi eski yerinden alır, `putBack` yer bulunamazsa geri koyar.
 * Tarayıcıda yer yoksa çöpteki en eskiler silinir; yine sığmazsa hiçbir şey değişmez ve `false` döner.
 */
export function moveToBrowserTrash(store: BrowserStore, owner: string, item: BrowserDocument, from: TrashSource, take: () => void, putBack: () => void): boolean {
  const own: TrashedDocument = { ...item, from, deletedAt: new Date().toISOString() };
  delete own.inAccount;
  delete own.account;
  const kept = readBrowserTrash(store, owner).filter((other) => other.id !== item.id);
  take();
  for (;;) {
    if (writeDocuments(store, trashKey(owner), [own, ...kept])) return true;
    if (!kept.pop()) break;
  }
  putBack();
  return false;
}

/** Belgeyi listesine geri koyar. Eski editörün belgesi bu tarayıcıdaki belgelere döner. Yer yoksa `false` döner. */
export function restoreFromBrowserTrash(store: BrowserStore, owner: string, id: string): boolean {
  const all = readBrowserTrash(store, owner);
  const found = all.find((item) => item.id === id);
  if (!found) return false;
  const item: BrowserDocument = { id, name: found.name, content: found.content, savedAt: found.savedAt };
  const key = found.from === 'template' ? templatesKey(owner) : found.from === 'paragraph' ? paragraphsKey(owner) : recentKey(owner);
  // Önce çöpten çıkar ki aynı belge için iki kat yer gerekmesin.
  writeDocuments(store, trashKey(owner), all.filter((other) => other.id !== id));
  const list = [item, ...readDocuments(store, key).filter((other) => other.id !== id)].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  if (writeDocuments(store, key, list)) return true;
  writeDocuments(store, trashKey(owner), all);
  return false;
}

export function purgeFromBrowserTrash(store: BrowserStore, owner: string, id: string): boolean {
  return writeDocuments(store, trashKey(owner), readDocuments(store, trashKey(owner)).filter((item) => item.id !== id));
}
