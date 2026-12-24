import { readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { PART_BYTES } from './document-parts';

class MissingObject extends Error {}

const identifier = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,35}$/);
const schema = z.object({ project: identifier, bucket: identifier, key: z.string().min(40), plan: z.literal('free') });

// Production uses a single server-only sensitive variable. Never fall back on a bad configuration.
export function localDocuments() {
  if (process.env.VERCEL_ENV === 'production') {
    try {
      return appwriteDocuments(JSON.parse(process.env.LEXLIEU_APPWRITE_STORAGE ?? ''));
    } catch {
      throw new Error('Canlı belge deposu yapılandırması doğrulanamadı.');
    }
  }
  if (process.env.NODE_ENV !== 'development' || process.env.VERCEL) return null;
  const path = join(homedir(), '.config', 'lexlieu', 'appwrite.json');
  const info = statSync(path, { throwIfNoEntry: false });
  if (!info || (info.mode & 0o077)) throw new Error('Yerel belge ayarı doğrulanamadı.');
  return appwriteDocuments(JSON.parse(readFileSync(path, 'utf8')));
}

export function appwriteDocuments(settings: unknown) {
  const { project, bucket, key } = schema.parse(settings);
  const endpoint = 'https://fra.cloud.appwrite.io/v1/storage/buckets/' + bucket;
  async function request(path: string, body?: FormData, method = body ? 'POST' : 'GET') {
    const response = await fetch(endpoint + path, {
      method, body, redirect: 'error', cache: 'no-store',
      headers: { 'X-Appwrite-Project': project, 'X-Appwrite-Key': key },
      signal: AbortSignal.timeout(20000),
    });
    if (response.status === 404) throw new MissingObject();
    if (!response.ok) throw new Error('Belge deposu isteği başarısız.');
    return response;
  }

  async function ready() {
    const data = await (await request('')).json();
    if (data.$id !== bucket || data.enabled !== true || data.encryption !== true ||
        data.fileSecurity !== false || !Array.isArray(data.$permissions) || data.$permissions.length ||
        !(data.maximumFileSize >= PART_BYTES)) throw new Error('Özel belge alanı doğrulanamadı.');
  }

  function parts(id: string, size: number) {
    if (!Number.isSafeInteger(size) || size < 1 || size > 5 * PART_BYTES) throw new Error('Geçersiz boyut.');
    const base = z.string().uuid().parse(id).toLowerCase().replaceAll('-', '');
    return Array.from({ length: Math.ceil(size / PART_BYTES) }, (_, index) => ({
      name: base + '-' + index, bytes: Math.min(PART_BYTES, size - index * PART_BYTES),
    }));
  }

  async function write(id: string, size: number, index: number, blob: Blob) {
    const part = parts(id, size)[index];
    if (!part || blob.size !== part.bytes) throw new Error('Belge parçası geçersiz.');
    await ready();
    const body = new FormData();
    body.set('fileId', part.name);
    body.set('file', blob, part.name + '.bin');
    const stored = await (await request('/files', body)).json();
    if (stored.$id !== part.name || stored.sizeOriginal !== part.bytes) throw new Error('Yükleme doğrulanamadı.');
  }

  async function verify(id: string, size: number) {
    await ready();
    for (const part of parts(id, size)) {
      const data = await (await request('/files/' + part.name)).json();
      if (data.$id !== part.name || data.bucketId !== bucket || data.sizeOriginal !== part.bytes ||
          data.chunksUploaded !== data.chunksTotal || !data.chunksTotal) throw new Error('Belge eksik.');
    }
  }

  async function read(id: string, size: number) {
    await ready();
    const buffers: ArrayBuffer[] = [];
    for (const part of parts(id, size)) {
      const buffer = await (await request('/files/' + part.name + '/download')).arrayBuffer();
      if (buffer.byteLength !== part.bytes) throw new Error('Belge eksik.');
      buffers.push(buffer);
    }
    return new Blob(buffers);
  }

  // Expired reservations cannot receive more PUTs. Keep counting every retained part.
  async function retainedBytes(id: string, size: number) {
    await ready();
    let retained = 0;
    for (const part of parts(id, size)) {
      try {
        const data = await (await request('/files/' + part.name)).json();
        if (data.$id !== part.name || data.sizeOriginal !== part.bytes) throw new Error('Boyut doğrulanamadı.');
        retained += part.bytes;
      } catch (err) {
        if (!(err instanceof MissingObject)) throw err;
      }
    }
    return retained;
  }

  async function remove(id: string, size: number) {
    await ready();
    for (const part of parts(id, size)) {
      try {
        await request('/files/' + part.name, undefined, 'DELETE');
      } catch (err) {
        if (!(err instanceof MissingObject)) throw err;
      }
    }
  }

  // Count physical bytes too: orphaned parts and test files share the Free bucket.
  async function inventory() {
    await ready();
    const sizes = new Map<string, number>();
    const page = z.object({
      total: z.number().int().nonnegative(),
      files: z.array(z.object({ $id: identifier, sizeOriginal: z.number().int().nonnegative() })),
    });
    for (;;) {
      const query = new URLSearchParams();
      query.append('queries[]', JSON.stringify({method:'limit', values:[100]}));
      query.append('queries[]', JSON.stringify({method:'offset', values:[sizes.size]}));
      const {files, total} = page.parse(await (await request('/files?' + query)).json());
      for (const file of files) {
        if (sizes.has(file.$id)) throw Error('Depolama listesi değişti.');
        sizes.set(file.$id, file.sizeOriginal);
      }
      if (sizes.size === total) return sizes;
      if (!files.length || sizes.size > total) throw Error('Depolama listesi eksik.');
    }
  }

  return { ready, write, verify, read, retainedBytes, remove, inventory };
}
