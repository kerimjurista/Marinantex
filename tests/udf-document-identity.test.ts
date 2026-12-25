import { describe, expect, it } from 'vitest';
import { AccountDraftSync, AccountStorageError, type DraftSyncEvent } from '@/components/tools/udf/account-drafts';
import { documentId, keepRecent, readDocuments, recentKey, removeDocument, trashKey, type BrowserDocument } from '@/lib/udf/browser-documents';
import { documentOfFile, fileIdentity, findRecent, linkFile, plainName, sameTexts } from '@/lib/udf/document-identity';

const OWNER = 'uye';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const doc = (text: string, extra = {}) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }], ...extra });
const item = (id: string, over: Partial<BrowserDocument> = {}): BrowserDocument => ({ id, name: id, content: doc(id), savedAt: '2026-12-25T10:00:00.000Z', ...over });
function memoryStore() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value) };
}

describe('dosyanın değişmez kimliği', () => {
  it('aynı dosyada aynı, başka dosyada veya başka kişide farklıdır', async () => {
    const file = new Blob(['dilekçe']);
    const id = await fileIdentity(OWNER, file);
    expect(id).toMatch(UUID);
    expect(await fileIdentity(OWNER, new Blob(['dilekçe']))).toBe(id);
    const others = await Promise.all([fileIdentity('baskasi', file), fileIdentity(OWNER, new Blob(['dilekce'])), fileIdentity(OWNER, file, 'kopya')]);
    expect(new Set([id, ...others]).size).toBe(4);
  });

  it('belgeden indirilen dosya o belgeyi açar; belge çöpteyse yeni ve kalıcı bir kimlik alır', () => {
    const store = memoryStore();
    expect(documentOfFile(store, OWNER, 'dosya')).toBe('dosya');
    linkFile(store, OWNER, 'dosya', 'belge');
    expect(documentOfFile(store, OWNER, 'dosya')).toBe('belge');
    store.setItem(trashKey(OWNER), JSON.stringify([item('belge')]));
    const fresh = documentOfFile(store, OWNER, 'dosya');
    expect(['dosya', 'belge']).not.toContain(fresh);
    expect(documentOfFile(store, OWNER, 'dosya')).toBe(fresh);
  });
});

describe('tek belge tek kayıt', () => {
  it('belge önce kendi kimliğiyle, yoksa hesaptaki kaydıyla bulunur; gitmemiş öteki hâl silinmez', () => {
    const store = memoryStore();
    const key = recentKey(OWNER);
    keepRecent(store, key, item('eski', { account: { id: 'hesap', revision: 1 } }));
    keepRecent(store, key, item('yeni', { account: { id: 'hesap', revision: 2 } }));
    expect(readDocuments(store, key).map(({ id }) => id)).toEqual(['yeni', 'eski']);
    expect([findRecent(store, OWNER, 'eski')!.id, findRecent(store, OWNER, 'hesap')!.id, findRecent(store, OWNER, 'yok')]).toEqual(['eski', 'yeni', undefined]);
    expect(documentId(findRecent(store, OWNER, 'eski')!)).toBe('hesap');
    expect(removeDocument(store, key, 'yeni').map(({ id }) => id)).toEqual(['eski']);
  });

  it('yalnız adı da metni de aynı olanları fazla sayar', () => {
    expect(['Dilekçe (2)', 'dilekçe (kopya)', 'Dilekçe (kopya) (3)', 'Dilekçe'].map(plainName)).toEqual(Array(4).fill('dilekçe'));
    const groups = sameTexts([
      { key: 1, name: 'Dilekçe', content: doc('a', { pageMeta: { x: 1 } }) },
      { key: 2, name: 'Dilekçe (2)', content: doc('a') },
      { key: 3, name: 'Dilekçe', content: doc('b') },
      { key: 4, name: 'Cevap', content: doc('a') },
    ]);
    expect(groups.map((group) => group.map(({ key }) => key))).toEqual([[1, 2]]);
  });
});

describe('hesaba giden taslağın kimliği', () => {
  const ID = '11111111-1111-8111-8111-111111111111';
  const content = doc('a');

  it('belgenin kendi kimliğidir', () => {
    const sync = new AccountDraftSync(() => undefined);
    expect(sync.queue({ name: 'a', content }, ID).id).toBe(ID);
    sync.attach(null);
    expect(sync.queue({ name: 'a', content }, 'eski-kayit').id).not.toBe('eski-kayit');
  });

  it('aynı kimlik çöpteyse yazı kaybolmaz, yeni taslak olur', async () => {
    const events: DraftSyncEvent[] = [];
    const sync = new AccountDraftSync((event) => events.push(event), async ({ id }) => {
      if (id === ID) throw new AccountStorageError('silinmiş', 'MISSING');
      return { revision: 1, updatedAt: '' };
    }, 60_000);
    sync.enabled = true;
    sync.queue({ name: 'a', content }, ID);
    await sync.flush();
    expect(events.map(({ type }) => type)).toEqual(['saved']);
    expect(sync.current).toMatchObject({ revision: 1 });
    expect(sync.current!.id).not.toBe(ID);
  });
});
