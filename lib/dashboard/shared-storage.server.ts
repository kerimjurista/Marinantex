import { createHash, randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { key, reference, storage } from '@/lib/hukuk-ai/documents.server';
import { PART_BYTES } from './document-parts';

const bucket = 'noblerai-private-v1';
const prefix = 'quota-v1';
const ownerKey = (user: string) => createHash('sha256').update(user).digest('hex');
export const FREE_BYTES = 2_000_000_000;
export const STOP = FREE_BYTES * 0.9;
export const WARN = FREE_BYTES * 0.7;

// Publish a claim before reading usage, just as case uploads publish a pending row.
// Only this request's temporary marker can be removed. Abandoned claims expire.
export async function claim(admin: SupabaseClient, owner: string, bytes: number) {
  if (!Number.isSafeInteger(bytes) || bytes <= 0) throw Error('Geçersiz boyut.');
  const area = admin.storage.from(bucket);
  const name = ownerKey(owner) + '-' + bytes + '-' + randomUUID() + '.json';
  const path = prefix + '/' + name;
  const {error} = await area.upload(path, Buffer.from('{}'), {contentType:'application/json', upsert:false});
  if (error) throw error;
  return { name, release: async () => {
    try { await area.remove([path]); } catch { /* expires even if cleanup is unavailable */ }
  }};
}

export async function claims(admin: SupabaseClient, owner: string, required?: string) {
  let total = 0, personal = 0, found = false;
  const hash = ownerKey(owner);
  for (let offset = 0; ; offset += 100) {
    const {data, error} = await admin.storage.from(bucket).list(prefix, {
      limit:100, offset, sortBy:{column:'name',order:'asc'},
    });
    if (error) throw error;
    for (const item of data) {
      const match = /^([0-9a-f]{64})-(\d+)-[0-9a-f-]+\.json$/.exec(item.name);
      if (!match || !Number.isFinite(Date.parse(item.created_at))) throw Error('Kota doğrulanamadı.');
      if (Date.parse(item.created_at) < Date.now() - 180000) continue;
      if (required === item.name) found = true;
      total += Number(match[2]);
      if (match[1] === hash) personal += Number(match[2]);
    }
    if (data.length < 100) break;
  }
  if (required && !found) throw Error('Ayrılan alan doğrulanamadı.');
  return { total, personal };
}

export async function savedUsage(admin: SupabaseClient, owner: string) {
  let used = 0, count = 0;
  for (let offset = 0; ; offset += 100) {
    const {data, error} = await admin.storage.from(bucket).list(owner, {
      limit:100, offset, sortBy:{column:'name',order:'asc'},
    });
    if (error) throw error;
    for (const item of data) {
      const entry = /^[a-f0-9]{64}(?:-([1-9]\d{0,5}))?\.json$/.exec(item.name);
      if (!entry) continue;
      const bytes = Number(entry[1] ?? item.metadata?.size);
      if (!Number.isSafeInteger(bytes) || bytes < 0) throw Error('Geçersiz belge.');
      used += bytes;
      count++;
    }
    if (data.length < 100) return {used,count};
  }
}

async function attachments(admin: SupabaseClient, table: string) {
  const rows = [];
  for (let start = 0; ; start += 500) {
    // Only the server's short storage references, never the original document text.
    const {data,error} = await admin.from(table).select('owner,bureau,thread,id,content,created_at')
      .eq('name','Belge.pdf').like('content','noblerai:aw1:%').order('id').range(start,start+499);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 500) return rows;
  }
}

function stored(files: Map<string,number>, id: string, size: number) {
  let bytes = 0;
  for (let i = 0; i * PART_BYTES < size; i++) bytes += files.get(id.replaceAll('-','') + '-' + i) ?? 0;
  return bytes;
}

type PendingCase = { id?: string; storage_path?: string; metadata: {pending?: boolean}; file_size: number };

export async function sharedBytes(admin: SupabaseClient, owner: string, cases: PendingCase[],
  pending: Awaited<ReturnType<typeof claims>>) {
  const [office, personal, saved] = await Promise.all([
    attachments(admin,'hai_documents'), attachments(admin,'hai_personal_documents'), savedUsage(admin,owner),
  ]);
  // Read physical storage last. Count allocated but unwritten parts exactly once.
  const files = await storage().inventory();
  let total = pending.total, reserved = pending.personal, used = saved.used;
  for (const size of files.values()) total += size;
  for (const row of cases) {
    if (!row.metadata.pending || !row.storage_path?.startsWith('appwrite-v1/')) continue;
    if (!row.id) throw Error('Geçersiz kayıt.');
    total += Math.max(0, Number(row.file_size) - stored(files,row.id,Number(row.file_size)));
  }
  for (const row of [...office,...personal]) {
    const ref = reference(row.content);
    if (!ref) throw Error('PDF boyutu doğrulanamadı.');
    const actual = ref.ready ? ref.size : stored(files,key('pdf',row),ref.size);
    const outstanding = Date.parse(row.created_at) > Date.now() - 16 * 60000 ? Math.max(0,ref.size-actual) : 0;
    total += outstanding;
    if (row.owner === owner) {
      used += ref.text + actual;
      reserved += outstanding;
    }
  }
  if (![total,used,reserved].every(Number.isSafeInteger)) throw Error('Kota doğrulanamadı.');
  return { total, used, reserved, saved };
}
