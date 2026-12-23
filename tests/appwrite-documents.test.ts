import { afterEach, expect, it, vi } from 'vitest';
import { appwriteDocuments, localDocuments } from '@/lib/dashboard/appwrite-documents';
import { PART_BYTES } from '@/lib/dashboard/document-parts';
import { quotaMessage } from '@/lib/dashboard/document-storage';
import { saveDocument } from '@/lib/arac-sihirbazi/hooks/documents';

const id = '11111111-1111-4111-8111-111111111111';
const config = { project: 'test', bucket: 'unit', key: 'x'.repeat(50), plan: 'free' };
const store = appwriteDocuments(config);
const privateArea = { $id: 'unit', enabled: true, encryption: true, $permissions: [], fileSecurity: false, maximumFileSize: 50_000_000 };
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it('ücretli bir yapılandırmayla bağlantı açmaz', () => {
  expect(() => appwriteDocuments({ ...config, plan: 'pro' })).toThrow();
});

it.each([{ $permissions: ['read("any")'] }, { encryption: false }, { fileSecurity: true }, { enabled: false }])(
  'güvenli olmayan alana belge göndermez %j', async patch => {
    const api = vi.fn(async () => Response.json({ ...privateArea, ...patch }));
    vi.stubGlobal('fetch', api);
    await expect(store.write(id, 3, 0, new Blob(['abc']))).rejects.toThrow();
    expect(api).toHaveBeenCalledOnce();
  });

it('iki parçayı geri birleştirir ve eksik parçayı reddeder', async () => {
  const objects = new Map<string, Blob>();
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    expect(init.redirect).toBe('error');
    if (url.endsWith('/unit')) return Response.json(privateArea);
    const body = init.body as FormData | undefined;
    const name = body ? String(body.get('fileId')) : url.split('/files/')[1].split('/')[0];
    if (body) objects.set(name, body.get('file') as Blob);
    const file = objects.get(name);
    if (!file) return new Response(null, { status: 404 });
    if (url.endsWith('/download')) return new Response(file);
    return Response.json({ $id: name, sizeOriginal: file.size, bucketId: 'unit', chunksTotal: 1, chunksUploaded: 1 });
  });
  const size = PART_BYTES + 3;
  await store.write(id, size, 0, new Blob([new Uint8Array(PART_BYTES)]));
  await expect(store.verify(id, size)).rejects.toThrow();
  expect(await store.retainedBytes(id, size)).toBe(PART_BYTES);
  await store.write(id, size, 1, new Blob(['son']));
  await store.verify(id, size);
  const result = await store.read(id, size);
  expect(result.size).toBe(size);
  expect(await result.slice(-3).text()).toBe('son');
});

it('sihirbaz özel belgeyi anahtar almadan parçalara ayırır ve tamamlar', async () => {
  const calls: number[] = [];
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    if (init.method === 'PUT') {
      calls.push((init.body as Blob).size);
      return new Response(null, { status: 204 });
    }
    return Response.json({ provider: 'appwrite', documentId: id });
  });
  const blob = new Blob([new Uint8Array(PART_BYTES * 5)]);
  const fallback = vi.fn();
  expect(await saveDocument({ caseId: id, fileName: 'test.pdf', blob, mimeType: 'application/pdf' }, fallback)).toBe(id);
  expect(calls).toEqual(Array(5).fill(PART_BYTES));
  expect(fallback).not.toHaveBeenCalled();
});

it('ortak kotayı ayrı, kişisel kotayı iki depoda birlikte hesaplar', () => {
  const usage = { storage_path: 'appwrite-v1/test', file_size: 1600 * 1024 * 1024, metadata: {}, uploaded_by: 'other' };
  const old = { ...usage, file_size: 1, storage_path: 'old' };
  expect(quotaMessage([usage,old], 'user','office',true)).toBeNull();
  expect(quotaMessage([usage,{...usage,file_size:1}], 'user','office',true)).toBeTruthy();
  expect(quotaMessage([{...old,uploaded_by:'user',file_size:100*1024*1024},
    {...usage,uploaded_by:'user',file_size:1}], 'user','office',true)).toContain('Kişisel');
});

it('Vercel Production yalnız sunucuya özel ücretsiz yapılandırmayı kullanır', async () => {
  vi.stubEnv('VERCEL_ENV', 'production');
  vi.stubEnv('LEXLIEU_APPWRITE_STORAGE', JSON.stringify(config));
  const api = vi.fn(async () => Response.json(privateArea));
  vi.stubGlobal('fetch', api);
  const storage = localDocuments();
  expect(storage).toBeTruthy();
  await storage!.ready();
  expect(api).toHaveBeenCalledOnce();
  vi.stubEnv('VERCEL_ENV', 'preview');
  expect(localDocuments()).toBeNull();
});

it.each([undefined, 'bozuk', '{}', JSON.stringify({ ...config, plan: 'pro' })])(
  'canlı ayar eksik, bozuk veya ücretliyse başka depoya geçmez',
  value => {
    vi.stubEnv('VERCEL_ENV', 'production');
    vi.stubEnv('LEXLIEU_APPWRITE_STORAGE', value);
    expect(() => localDocuments()).toThrow('Canlı belge deposu yapılandırması doğrulanamadı.');
  },
);
