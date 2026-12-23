import type { JSONContent } from '@tiptap/react';
import { readDocuments, writeDocuments, type BrowserDocument, type BrowserStore } from '@/lib/udf/browser-documents';
import { AccountStorageError, put, request } from './account-drafts';

export type LibraryKind = 'paragraph' | 'template';
type AccountItem = { id: string; name: string; savedAt: string };

const LIBRARY = '/api/udf/library';
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export const libraryApi = {
  list: (kind: LibraryKind) => request<{ items: AccountItem[] }>(`${LIBRARY}?${new URLSearchParams({ kind })}`).then((body) => body.items),
  content: (id: string) => request<{ content: JSONContent }>(`${LIBRARY}?${new URLSearchParams({ id })}`).then((body) => body.content),
  save: (kind: LibraryKind, { id, name, content, savedAt }: BrowserDocument) => request<{ ok: true }>(LIBRARY, put({ id, kind, name, content, savedAt })),
  remove: (id: string) => request<{ ok: true }>(`${LIBRARY}?${new URLSearchParams({ id })}`, { method: 'DELETE' }),
};
export type LibraryApi = typeof libraryApi;

/**
 * Tarayıcıdaki kayıtları hesaptakilerle eşitler: hesapta olmayanlar yüklenir,
 * hesaptan silinenler buradan kalkar, başka bilgisayarda eklenenler buraya iner.
 * Kayıtlar bağlantı yokken de açılsın diye tarayıcıda da durur.
 */
export async function syncLibrary(store: BrowserStore, key: string, kind: LibraryKind, api: LibraryApi = libraryApi): Promise<{ items: BrowserDocument[]; problem: string }> {
  const remote = await api.list(kind);
  const known = new Map(remote.map((item) => [item.id, item]));
  let problem = '';
  const kept: BrowserDocument[] = [];
  const before = readDocuments(store, key);
  for (const item of before) {
    if (known.has(item.id)) {
      kept.push({ ...item, inAccount: true });
      continue;
    }
    if (item.inAccount) continue;
    const own = UUID.test(item.id) ? item : { ...item, id: crypto.randomUUID() };
    try {
      await api.save(kind, { ...own, name: own.name.trim().slice(0, 160) || 'Adsız' });
      kept.push({ ...own, inAccount: true });
    } catch (cause) {
      // Yüklenemeyen kayıt kaybolmaz, tarayıcıda kalır.
      kept.push(own);
      problem = cause instanceof Error ? cause.message : 'Bazı kayıtlar hesaba yüklenemedi.';
    }
  }
  const here = new Set(kept.map((item) => item.id));
  const missing = remote.filter((item) => !here.has(item.id));
  const fetched = await Promise.all(
    missing.map(async (item): Promise<BrowserDocument | null> => {
      try {
        return { ...item, content: await api.content(item.id), inAccount: true };
      } catch {
        problem ||= 'Hesaptaki bazı kayıtlar alınamadı. Pencereyi yeniden açın.';
        return null;
      }
    }),
  );
  // İstekler sürerken eklenen kayıt korunur, silinen geri gelmez.
  const now = readDocuments(store, key);
  const added = now.filter((item) => !before.some((old) => old.id === item.id) && !known.has(item.id));
  const removed = new Set(before.filter((old) => !now.some((item) => item.id === old.id)).map((item) => item.id));
  const own = [...added, ...kept.filter((item) => !removed.has(item.id))];
  const items = [...own, ...fetched.filter((item) => item !== null)].sort((a, b) => b.savedAt.localeCompare(a.savedAt));
  // Tarayıcıda yer yoksa inen kayıtlar yalnız bu pencerede görünür.
  if (!writeDocuments(store, key, items)) writeDocuments(store, key, own);
  return { items, problem };
}

/** Kaydı hesaptan siler. Hesapta zaten yoksa sorun sayılmaz. */
export async function removeFromAccount(id: string, api: LibraryApi = libraryApi): Promise<void> {
  try {
    await api.remove(id);
  } catch (cause) {
    if (!(cause instanceof AccountStorageError) || cause.code !== 'NOT_FOUND') throw cause;
  }
}
