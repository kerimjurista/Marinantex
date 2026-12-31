import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({ access: vi.fn(), admin: vi.fn() }));
vi.mock('@/lib/office/team-access', () => ({ requireInternalOfficeUser: mocked.access }));
vi.mock('@/utils/supabase/admin', () => ({ createAdminClient: mocked.admin }));

import { DELETE, GET, PUT } from '@/app/api/udf/library/route';
import { AccountStorageError } from '@/components/tools/udf/account-drafts';
import { syncLibrary, type LibraryApi } from '@/components/tools/udf/account-library';
import type { BrowserDocument } from '@/lib/udf/browser-documents';

const id = (digit: number) => `${String(digit).repeat(8)}-1111-4111-8111-111111111111`;
const content = { type: 'doc', content: [] };
const item = (digit: number, extra: Partial<BrowserDocument> = {}): BrowserDocument => ({ id: id(digit), name: `kayıt ${digit}`, content, savedAt: `2026-12-0${digit}T10:00:00.000Z`, ...extra });

function memory(items: BrowserDocument[]) {
  let value = JSON.stringify(items);
  return { getItem: () => value, setItem: (_key: string, next: string) => void (value = next), read: () => JSON.parse(value) as BrowserDocument[] };
}
function account(items: BrowserDocument[], over: Partial<LibraryApi> = {}) {
  const rows = new Map(items.map((row) => [row.id, row]));
  const api: LibraryApi = {
    list: async () => [...rows.values()].map(({ id, name, savedAt }) => ({ id, name, savedAt })),
    content: async (key) => rows.get(key)!.content,
    save: async (_kind, row) => (rows.set(row.id, row), { ok: true }),
    remove: async (key) => (rows.delete(key), { ok: true }),
    ...over,
  };
  return { api, rows };
}

describe('hazır paragraf ve şablonların hesapla eşitlenmesi', () => {
  it('yenileri yükler, hesaptan silineni kaldırır, başka bilgisayardakini indirir', async () => {
    const store = memory([item(1), item(2, { inAccount: true }), item(3, { inAccount: true })]);
    const { api, rows } = account([item(3), item(4)]);
    const { items, problem } = await syncLibrary(store, 'k', 'paragraph', api);
    expect(problem).toBe('');
    expect(items.map((row) => row.name)).toEqual(['kayıt 4', 'kayıt 3', 'kayıt 1']);
    expect(rows.has(id(1))).toBe(true);
    expect(store.read().every((row) => row.inAccount)).toBe(true);
  });

  it('yüklenemeyeni tarayıcıda tutar ve söyler; sürerken eklenen kaybolmaz', async () => {
    const store = memory([item(1)]);
    const { api } = account([], {
      save: async () => {
        store.setItem('k', JSON.stringify([item(5), item(1)]));
        throw new AccountStorageError('Bu kayıt çok büyük.', 'TOO_LARGE');
      },
    });
    const { items, problem } = await syncLibrary(store, 'k', 'template', api);
    expect(items.map((row) => row.name)).toEqual(['kayıt 5', 'kayıt 1']);
    expect(problem).toBe('Bu kayıt çok büyük.');
    expect(store.read().some((row) => row.inAccount)).toBe(false);
  });

  it('hesap kapalıysa tarayıcıdakilere dokunmaz', async () => {
    const store = memory([item(1, { inAccount: true })]);
    const { api } = account([], { list: async () => Promise.reject(new AccountStorageError('kapalı', 'STORAGE_OFF')) });
    await expect(syncLibrary(store, 'k', 'paragraph', api)).rejects.toThrow('kapalı');
    expect(store.read()).toHaveLength(1);
  });
});

describe('/api/udf/library', () => {
  function table(result: Record<string, unknown>) {
    const filters: Record<string, unknown> = {};
    const chain: Record<string, unknown> = {};
    for (const name of ['select', 'order', 'limit', 'delete', 'upsert', 'is', 'not', 'update']) chain[name] = vi.fn(() => chain);
    chain.eq = vi.fn((key: string, value: unknown) => ((filters[key] = value), chain));
    chain.maybeSingle = vi.fn(async () => ({ data: null, error: null, ...result }));
    chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve({ data: [], error: null, ...result }).then(resolve);
    mocked.admin.mockReturnValue({ from: () => chain });
    return { chain, filters };
  }
  const put = (body: unknown) => new Request('http://x/api/udf/library', { method: 'PUT', body: JSON.stringify(body) });

  beforeEach(() => {
    vi.clearAllMocks();
    mocked.access.mockResolvedValue({ ok: true, userId: 'ben', bureauId: 'büro' });
  });

  it('oturumsuz isteği reddeder, her sorguyu sahibi ve bürosuyla sınırlar', async () => {
    for (const call of [() => GET(new Request('http://x/?kind=paragraph')), () => GET(new Request(`http://x/?id=${id(1)}`)), () => DELETE(new Request(`http://x/?id=${id(1)}`)), () => PUT(put({ ...item(1), kind: 'template' }))]) {
      const { filters } = table({});
      await call();
      expect(filters).toMatchObject({ owner: 'ben', bureau: 'büro' });
    }
    mocked.access.mockResolvedValue({ ok: false, status: 401, message: 'Oturum doğrulanamadı.' });
    expect((await GET(new Request('http://x/?kind=paragraph'))).status).toBe(401);
  });

  it('kaydı oturumdaki kullanıcı adına yazar; dolu, bozuk ve kurulmamış durumları bildirir', async () => {
    const { chain } = table({ count: 3 });
    expect((await PUT(put({ ...item(1), kind: 'paragraph', owner: 'başkası' }))).status).toBe(200);
    expect(chain.upsert).toHaveBeenCalledWith(expect.objectContaining({ owner: 'ben', bureau: 'büro', kind: 'paragraph' }), { onConflict: 'id', ignoreDuplicates: true });
    table({ count: 499 });
    expect((await PUT(put({ ...item(1), kind: "paragraph" }))).status).toBe(200);
    table({ count: 500 });
    expect((await PUT(put({ ...item(1), kind: 'paragraph' }))).status).toBe(409);
    expect((await PUT(put({ ...item(1), kind: 'başka' }))).status).toBe(400);
    table({ error: { code: 'PGRST205' } });
    const off = await GET(new Request('http://x/?kind=template'));
    expect([off.status, (await off.json()).code]).toEqual([503, 'STORAGE_OFF']);
  });
});
