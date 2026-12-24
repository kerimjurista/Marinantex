import { describe, expect, it } from 'vitest';
import { TRASH_DAYS } from '@/lib/dashboard/trash-days';
import { adoptVisitorDocuments, keepRecent, readDocuments, recentKey, removeDocument, templatesKey, trashKey, writeDocuments, type BrowserDocument } from '@/lib/udf/browser-documents';
import { moveToBrowserTrash, purgeFromBrowserTrash, readBrowserTrash, restoreFromBrowserTrash } from '@/lib/udf/browser-trash';

const item = (id: string, text = id): BrowserDocument => ({ id, name: id, content: { type: 'doc', content: [{ type: 'text', text }] }, savedAt: `2026-12-01T10:00:00.${id.length}00Z` });

/** Sığasını aşan yazmayı tarayıcı gibi reddeder. */
function storage(limit = Infinity) {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    removeItem: (key: string) => void values.delete(key),
    setItem: (key: string, value: string) => {
      const others = [...values].reduce((sum, [name, text]) => (name === key ? sum : sum + text.length), 0);
      if (others + value.length > limit) throw new Error('dolu');
      values.set(key, value);
    },
  };
}
const ids = (items: BrowserDocument[]) => items.map((row) => row.id);
function trashRecent(store: ReturnType<typeof storage>, owner: string, document: BrowserDocument) {
  const key = recentKey(owner);
  const before = readDocuments(store, key);
  return moveToBrowserTrash(store, owner, document, 'browser', () => void removeDocument(store, key, document.id), () => void writeDocuments(store, key, before));
}

describe('tarayıcıdaki çöp kutusu', () => {
  it('belge çöpe gider, kendi listesine döner veya kalıcı silinir', () => {
    const store = storage();
    writeDocuments(store, recentKey('ben'), [item('a'), item('b')]);
    expect(trashRecent(store, 'ben', item('a'))).toBe(true);
    expect([ids(readDocuments(store, recentKey('ben'))), ids(readBrowserTrash(store, 'ben'))]).toEqual([['b'], ['a']]);
    expect(restoreFromBrowserTrash(store, 'ben', 'a')).toBe(true);
    expect(readDocuments(store, recentKey('ben'))).toContainEqual(item('a'));
    expect(readBrowserTrash(store, 'ben')).toEqual([]);

    moveToBrowserTrash(store, 'ben', { ...item('t'), inAccount: true }, 'template', () => undefined, () => undefined);
    restoreFromBrowserTrash(store, 'ben', 't');
    expect(readDocuments(store, templatesKey('ben'))).toEqual([item('t')]);

    trashRecent(store, 'ben', item('b'));
    expect(purgeFromBrowserTrash(store, 'ben', 'b')).toBe(true);
    expect(store.getItem(trashKey('ben'))).toBe('[]');
    expect(restoreFromBrowserTrash(store, 'ben', 'b')).toBe(false);
  });

  it('süresi dolan belge tarayıcıdan da silinir', () => {
    const store = storage();
    const deletedAt = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    store.setItem(trashKey('ben'), JSON.stringify([{ ...item('yeni'), from: 'browser', deletedAt: deletedAt(1) }, { ...item('eski'), from: 'browser', deletedAt: deletedAt(TRASH_DAYS + 1) }]));
    expect(ids(readBrowserTrash(store, 'ben'))).toEqual(['yeni']);
    expect(store.getItem(trashKey('ben'))).not.toContain('eski');
  });

  it('yer yoksa en eski çöp gider; hiç sığmazsa belge ve çöp yerinde kalır', () => {
    const store = storage(700);
    writeDocuments(store, recentKey('ben'), [item('a', 'x'.repeat(200))]);
    trashRecent(store, 'ben', item('a', 'x'.repeat(200)));
    writeDocuments(store, recentKey('ben'), [item('b', 'y'.repeat(200))]);
    expect(trashRecent(store, 'ben', item('b', 'y'.repeat(200)))).toBe(true);
    expect(ids(readBrowserTrash(store, 'ben'))).toEqual(['b']);

    writeDocuments(store, recentKey('ben'), [item('c', 'z'.repeat(100))]);
    expect(moveToBrowserTrash(store, 'ben', item('d', 'w'.repeat(900)), 'browser', () => undefined, () => undefined)).toBe(false);
    expect([ids(readBrowserTrash(store, 'ben')), ids(readDocuments(store, recentKey('ben')))]).toEqual([['b'], ['c']]);
  });

  it('yer gerekince önce çöp kutusu boşalır, yazılan belgeler değil', () => {
    const store = storage(900);
    moveToBrowserTrash(store, 'ben', item('çöp', 'x'.repeat(300)), 'browser', () => undefined, () => undefined);
    writeDocuments(store, recentKey('ben'), [item('eski', 'y'.repeat(150))]);
    expect(keepRecent(store, recentKey('ben'), item('yeni', 'z'.repeat(150)), trashKey('ben'))).toBe(true);
    expect([ids(readDocuments(store, recentKey('ben'))), readBrowserTrash(store, 'ben')]).toEqual([['yeni', 'eski'], []]);
  });

  it('girişsiz silinenler hesaba geçer ama belge taşındı denmez', () => {
    const store = storage();
    moveToBrowserTrash(store, 'visitor', item('a'), 'browser', () => undefined, () => undefined);
    expect(adoptVisitorDocuments(store, 'ben')).toBe(false);
    expect([ids(readBrowserTrash(store, 'ben')), readBrowserTrash(store, 'visitor')]).toEqual([['a'], []]);
  });
});
