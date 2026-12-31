import { PDFDocument } from 'pdf-lib';
import { gzipSync } from 'node:zlib';
import { readPdf, writePdf } from '@/lib/hukuk-ai/documents.server';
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

function mockStorage() {
  const objects = new Map<string, File>();
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    expect(init.redirect).toBe('error');
    if (url.endsWith('/unit')) return Response.json(privateArea);
    const body = init.body as FormData | undefined;
    const name = body ? String(body.get('fileId')) : url.split('/files/')[1].split('/')[0];
    if (body) objects.set(name, body.get('file') as File);
    const file = objects.get(name);
    if (!file) return new Response(null, { status: 404 });
    if (url.endsWith('/download')) return new Response(file);
    return Response.json({ $id: name, name: file.name, sizeOriginal: file.size, bucketId: 'unit', chunksTotal: 1, chunksUploaded: 1 });
  });
  return objects;
}

it('iki parçayı geri birleştirir ve eksik parçayı reddeder', async () => {
  mockStorage();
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
  const blob = new Blob([new Uint8Array(PART_BYTES + 1)]);
  const fallback = vi.fn();
  expect(await saveDocument({ caseId: id, fileName: 'test.pdf', blob, mimeType: 'application/pdf' }, fallback)).toBe(id);
  expect(calls).toEqual([PART_BYTES,1]);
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

it('Çok parçalı PDF’nin sıkışan ve ham parçalarını bayt kaybı olmadan birleştirir', async () => {
  const files = mockStorage();
  const pdf = await PDFDocument.create();
  pdf.addPage();
  pdf.setTitle('Lexlieu');
  const original = await pdf.save();
  const bytes = new Uint8Array(PART_BYTES + 5);
  bytes.set(original.subarray(0, original.length - 5));
  bytes.fill(32, original.length - 5);
  bytes.set(new TextEncoder().encode('%%EOF'), PART_BYTES);
  const input = new Blob([bytes]);
  await store.write(id, input.size, 0, input.slice(0, PART_BYTES), 'application/pdf');
  await store.write(id, input.size, 1, input.slice(PART_BYTES), 'application/pdf');
  const [first, second] = [...files.values()];
  expect(first.size).toBeLessThan(PART_BYTES);
  expect(second.size).toBe(5);
  expect(Buffer.from(await (await store.read(id, input.size, 0)).arrayBuffer()).equals(bytes.subarray(0, PART_BYTES))).toBe(true);
  expect(await (await store.read(id, input.size, 1)).text()).toBe('%%EOF');
  await expect(store.read(id, input.size, 2)).rejects.toThrow();
  await expect(store.read(id, input.size, -1)).rejects.toThrow();
  expect(await store.retainedBytes(id, input.size)).toBe(first.size + 5);
  await store.verify(id, input.size);
  const output = await (await store.read(id, input.size)).arrayBuffer();
  expect(Buffer.from(output).equals(bytes)).toBe(true);
  expect((await PDFDocument.load(output)).getTitle()).toBe('Lexlieu');
});

it('Noblerai PDF aslını sıkıştırır, indirmede imza alanını ve tüm baytları korur', async () => {
  const files = mockStorage();
  vi.stubEnv('VERCEL_ENV', 'production');
  vi.stubEnv('LEXLIEU_APPWRITE_STORAGE', JSON.stringify(config));
  const scope = {owner:'member',bureau:'firm',thread:id,id};
  const source = '%PDF-1.7\n/ByteRange [0 1024 2048 100] /Contents <' + '0'.repeat(2048) + '>\n%%EOF';
  const ref = 'noblerai:aw1:10:' + source.length;
  expect(await writePdf(scope,ref + ':pending',0,new Blob([source]))).toBe(true);
  expect([...files.values()][0].size).toBeLessThan(source.length);
  expect(await (await readPdf(scope,ref + ':ready')).text()).toBe(source);
});

it('PDF dışındaki belgeleri değiştirmez ve eksik eski parçayı açmaz', async () => {
  const files = mockStorage();
  const raw = new Blob(['a'.repeat(1024)]);
  await store.write(id, raw.size, 0, raw, 'image/png');
  const [[key,file]] = [...files];
  expect(file.size).toBe(raw.size);
  files.set(key, new File([gzipSync(await raw.text())], file.name));
  await expect(store.verify(id,raw.size)).rejects.toThrow();
  await expect(store.read(id,raw.size)).rejects.toThrow();
});

it('sıkıştırılmış parça açılırken kayıtlı uzunluğun dışına çıkamaz', async () => {
  const files = mockStorage();
  const name = id.replaceAll('-','') + '-0';
  for (const length of [500, 5000]) {
    const packed = gzipSync('a'.repeat(length));
    files.set(name, new File([packed], name + '.pdf-v1.1000.' + packed.length + '.gz'));
    await expect(store.read(id,1000)).rejects.toThrow();
  }
});
