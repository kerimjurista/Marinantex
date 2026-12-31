import { claims, claim, savedUsage, sharedBytes, STOP, WARN } from './shared-storage.server';
import { localDocuments } from './appwrite-documents';
import { attachmentHeader } from '@/lib/portal/document-visibility';
import type { SupabaseClient } from '@supabase/supabase-js';

export const DOCUMENT_BUCKET = 'case-documents-private-v1';
const MiB = 1024 * 1024;
// Physical Supabase bucket limit for legacy transfers. New upload limits live in document-parts.
export const MAX_FILE = 20 * MiB;
export const MAX_USER = 100 * MiB;
export const MAX_OFFICE = 1000 * MiB;
export const MAX_BUCKET = 800 * MiB;

export const fileTypes = new Map([
  ['pdf', 'application/pdf'],
  ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['png', 'image/png'],
]);

export const bucketOptions = {
  public: false,
  fileSizeLimit: MAX_FILE,
  allowedMimeTypes: [...new Set(fileTypes.values())],
};

export async function privateBucketReady(admin: SupabaseClient) {
  const { data } = await admin.storage.getBucket(DOCUMENT_BUCKET);
  return data?.public === false && Number(data.file_size_limit) === MAX_FILE &&
    data.allowed_mime_types?.length === bucketOptions.allowedMimeTypes.length &&
    bucketOptions.allowedMimeTypes.every(type => data.allowed_mime_types?.includes(type));
}

export function documentPath(caseId: string, id: string) {
  return caseId.toLowerCase() + '/' + id.toLowerCase();
}

export const externalPath = (caseId: string, id: string) => 'appwrite-v1/' + documentPath(caseId, id);
const externalLimit = 1600 * MiB;

type StoredDocument = {
  file_size?: number;
  id: string;
  storage_path: string | null;
  content_base64: string | null;
  file_name: string;
  mime_type: string;
};

// Call only after the session, case scope and non-deleted row have been checked.
export async function documentDownload(admin: SupabaseClient, caseId: string, row: StoredDocument) {
  if (row.storage_path === externalPath(caseId, row.id)) {
    try {
      const store = localDocuments();
      if (!store) throw new Error();
      const file = await store.read(row.id, Number(row.file_size));
      return new Response(file.stream(), { headers: {
        'Content-Type': row.mime_type || 'application/octet-stream',
        'Content-Disposition': attachmentHeader(row.file_name),
        'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
      } });
    } catch {
      return new Response('Belge şu anda indirilemiyor.', { status: 503 });
    }
  }
  if (row.storage_path) {
    if (row.storage_path !== documentPath(caseId, row.id)) {
      return new Response('Belge konumu doğrulanamadı.', { status: 409 });
    }
    const { data, error } = await admin.storage.from(DOCUMENT_BUCKET)
      .createSignedUrl(row.storage_path, 60);
    if (error || !data?.signedUrl) return new Response('İndirme bağlantısı oluşturulamadı.', { status: 503 });
    const target = new URL(data.signedUrl);
    target.searchParams.set('download', row.file_name);
    return new Response(null, {
      status: 303,
      headers: { Location: target.href, 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' },
    });
  }
  if (!row.content_base64) return new Response('Belge içeriği mevcut değil.', { status: 410 });
  const bytes = Buffer.from(row.content_base64, 'base64');
  return new Response(bytes, {
    headers: {
      'Content-Type': row.mime_type || 'application/octet-stream',
      'Content-Length': String(bytes.length),
      'Content-Disposition': attachmentHeader(row.file_name),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

type UsageRow = {
  id?: string;
  storage_path?: string;
  file_size: number;
  uploaded_by: string | null;
  deleted_at?: string | null;
  metadata: { office?: string; pending?: boolean };
};

function totals(rows: UsageRow[], userId: string, office: string, external: boolean) {
  let used = 0, retained = 0, reserved = 0, officeBytes = 0, total = 0;
  for (const row of rows) {
    const size = Number(row.file_size);
    if (!Number.isSafeInteger(size) || size < 0) throw new Error('Belge boyutu doğrulanamadı.');
    if (Boolean(row.storage_path?.startsWith('appwrite-v1/')) === external) total += size;
    if (row.metadata.office === office) officeBytes += size;
    if (row.uploaded_by !== userId) continue;
    if (row.metadata.pending) reserved += size;
    else {
      used += size;
      if (row.deleted_at) retained += size;
    }
  }
  return { used, retained, reserved, userBytes: used + reserved, officeBytes, total };
}

export function storageSummary(rows: UsageRow[], userId: string, office: string, external = false,
  shared?: Awaited<ReturnType<typeof sharedBytes>>) {
  const base = totals(rows, userId, office, external);
  const { retained, officeBytes, total } = base;
  const used = base.used + (shared?.used ?? 0);
  const reserved = base.reserved + (shared?.reserved ?? 0);
  const userBytes = used + reserved;
  const remaining = Math.max(0, MAX_USER - userBytes);
  const officeRemaining = Math.max(0, MAX_OFFICE - officeBytes);
  const available = Math.max(0, Math.min(remaining, officeRemaining, (external ? externalLimit : MAX_BUCKET) - total));
  const occupied = shared?.total ?? (external ? total : 0);
  return { used, retained, reserved, remaining, limit: MAX_USER, officeRemaining, personal: !office,
    warning: occupied >= WARN, stopped: occupied >= STOP, attachments: (shared?.used ?? 0) - (shared?.saved.used ?? 0),
    officeLimit: MAX_OFFICE, canUpload: available > 0 && occupied < STOP };
}

export function quotaMessage(rows: UsageRow[], userId: string, office: string, external = false) {
  const { userBytes, officeBytes, total } = totals(rows, userId, office, external);
  if (total > (external ? externalLimit : MAX_BUCKET)) return 'Belge yüklemek için yeterli depolama alanı kalmadı.';
  if (officeBytes > MAX_OFFICE) return 'Büronun belge depolama sınırına ulaşıldı.';
  if (userBytes > MAX_USER) return 'Kişisel belge depolama sınırınıza ulaşıldı.';
  return null;
}

// Include retained files even after soft deletion. Reclaim only abandoned reservations
// with no object after the two-hour Supabase upload signature has expired.
async function readUsage(admin: SupabaseClient) {
  const rows: UsageRow[] = [];
  const expired: string[] = [];
  for (let start = 0; ; start += 500) {
    const result = await admin.from('case_documents')
      .select('id,storage_path,file_size,uploaded_by,metadata,created_at,deleted_at')
      .not('storage_path', 'is', null)
      .order('created_at').order('id').range(start, start + 499);
    if (result.error) throw new Error('Depolama kotası doğrulanamadı.');
    for (const row of result.data) {
      if (row.metadata.pending && Date.parse(row.created_at) < Date.now() - 130 * 60_000) {
        if (row.storage_path?.startsWith('appwrite-v1/')) {
          const store = localDocuments();
          if (store) {
            const retained = await store.retainedBytes(row.id, Number(row.file_size));
            if (retained) rows.push({ ...row, file_size: retained, metadata: { ...row.metadata, pending: false } });
          } else rows.push(row);
          continue;
        }
        const info = await admin.storage.from(DOCUMENT_BUCKET).info(row.storage_path);
        if (info.error && 'statusCode' in info.error && String(info.error.statusCode) === '404') {
          expired.push(row.id);
          continue;
        }
      }
      rows.push(row);
    }
    if (result.data.length < 500) break;
  }
  return { rows, expired };
}


export async function profileStorage(admin: SupabaseClient, userId: string, office: string) {
  if (!localDocuments()) {
    const rows = office ? (await readUsage(admin)).rows : [];
    const saved = await savedUsage(admin,userId).catch(() => null);
    return {documents: office ? storageSummary(rows,userId,office) : null, saved};
  }
  const pending = await claims(admin,userId);
  const { rows } = await readUsage(admin);
  const shared = await sharedBytes(admin,userId,rows,pending);
  return { documents: storageSummary(rows,userId,office,true,shared), saved: shared.saved };
}

export async function checkReservation(admin: SupabaseClient, userId: string, office: string,
  external = false, marker?: string) {
  const pending = external ? await claims(admin,userId,marker) : null;
  const { rows, expired } = await readUsage(admin);
  if (!external && expired.length) {
    await admin.from('case_documents').update({ storage_path: null })
      .in('id', expired).eq('metadata->>pending', 'true').not('deleted_at', 'is', null);
  }
  if (pending) {
    const shared = await sharedBytes(admin,userId,rows,pending);
    if (shared.total >= STOP) return 'Ortak alan %90 sınırına ulaştı. Yeni kayıtlar durduruldu.';
    if (shared.used + shared.reserved + totals(rows,userId,office,true).userBytes > MAX_USER)
      return 'Kişisel depolama sınırı 100 MiB. Profilinizden alan kullanımını kontrol edin.';
    if (marker) return null;
  }
  return quotaMessage(rows, userId, office, external);
}

export async function reserveAssistant(admin: SupabaseClient, userId: string, bytes: number) {
  const hold = await claim(admin,userId,bytes);
  try {
    const error = await checkReservation(admin,userId,'',true,hold.name);
    if (error) await hold.release();
    return {error,release:hold.release};
  } catch (error) {
    await hold.release();
    throw error;
  }
}
