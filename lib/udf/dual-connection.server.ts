import { createHash } from 'node:crypto';
import { Pool } from 'pg';
import { readVerified, saveBoth, syncNext } from './dual-storage.server';
import type { DraftScope } from './binary-draft.server';

let pool: Pool | undefined;
export function dualEnabled() {
  return process.env.LEXLIEU_UDF_DUAL === '1';
}

// Ayrı sunucu hesabı. Genel DATABASE_URL veya Supabase yönetici anahtarını kullanmaz.
function connection() {
  if (pool) return pool;
  const dsn = process.env.LEXLIEU_UDF_DATABASE_URL;
  if (!dsn) throw Error('UDF bağlantısı yapılandırılmadı.');
  const url = new URL(dsn);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.search || url.hash || !url.username || !url.password ||
    !url.hostname || !url.pathname.slice(1)) throw Error('Geçersiz UDF bağlantısı.');
  const ca = process.env.LEXLIEU_UDF_CA_PEM?.replace(/\\n/g, '\n');
  pool = new Pool({
    host: url.hostname, port: Number(url.port || 5432), user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password), database: decodeURIComponent(url.pathname.slice(1)),
    ssl: { rejectUnauthorized: true, ...(ca ? { ca } : {}) }, max: 2, connectionTimeoutMillis: 4000, idleTimeoutMillis: 10000,
  });
  pool.on('error', () => console.error('UDF havuzundaki boş bağlantı kesildi.'));
  return pool;
}

export function dualSave(scope: DraftScope, input: Parameters<typeof saveBoth>[2]) {
  return saveBoth(connection(), scope, input);
}

export async function dualContent(scope: DraftScope, id: string, original: unknown, version?: string) {
  if (original && typeof original === 'object' && !('type' in original) && 'udfSha256' in original) {
    const verified=await readVerified(connection(),scope,id,version);
    if(verified?.source!=='binary' || createHash('sha256').update(verified.raw).digest('hex')!==original.udfSha256)
      throw Error('Belge doğrulanamadı.');
    return JSON.parse(verified.raw);
  }
  if (!dualEnabled() || process.env.LEXLIEU_UDF_READ !== '1') return original;
  try {
    const verified = await readVerified(connection(), scope, id, version);
    if (verified?.source === 'binary') {
      const decoded = JSON.parse(verified.raw);
      // İki sorgu arasında yapılan düzenlemenin eski revizyonla dönmesini engelle.
      if (JSON.stringify(decoded) === JSON.stringify(original)) return decoded;
    }
  } catch {
    console.warn('UDF ikili okuma başarısız. Doğrulanmış kaynak kullanıldı.');
  }
  return original;
}

// Kuyruğu yalnızca sunucuda doğrulanmış tek bir kullanıcı ve büro için işle.
export async function syncBatch(scope: DraftScope, limit = 5) {
  if (process.env.LEXLIEU_UDF_SYNC !== '1') throw Error('Eşitleme kapalı.');
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) throw Error('Geçersiz grup boyutu.');
  let processed = 0;
  while (processed < limit && await syncNext(connection(), scope)) processed++;
  return processed;
}
