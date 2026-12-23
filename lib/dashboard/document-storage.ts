import type { SupabaseClient } from '@supabase/supabase-js';

export const DOCUMENT_BUCKET = 'case-documents-private-v1';
const MiB = 1024 * 1024;
export const MAX_FILE = 20 * MiB;
export const MAX_USER = 100 * MiB;
export const MAX_OFFICE = 250 * MiB;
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

type StoredDocument = {
  id: string;
  storage_path: string | null;
  content_base64: string | null;
  file_name: string;
  mime_type: string;
};

// Call only after the session, case scope and non-deleted row have been checked.
export async function documentDownload(admin: SupabaseClient, caseId: string, row: StoredDocument) {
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
      'Content-Disposition': 'attachment; filename="' + encodeURIComponent(row.file_name) + '"',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

type UsageRow = {
  file_size: number;
  uploaded_by: string;
  metadata: { office?: string; pending?: boolean };
};

export function quotaMessage(rows: UsageRow[], userId: string, office: string) {
  let userBytes = 0, officeBytes = 0, total = 0;
  for (const row of rows) {
    // A signed upload permits any size up to the bucket limit until finalized.
    const size = row.metadata.pending ? MAX_FILE : Number(row.file_size);
    total += size;
    if (row.uploaded_by === userId) userBytes += size;
    if (row.metadata.office === office) officeBytes += size;
  }
  if (total > MAX_BUCKET) return 'Belge yüklemek için yeterli depolama alanı kalmadı.';
  if (officeBytes > MAX_OFFICE) return 'Büronun belge depolama sınırına ulaşıldı.';
  if (userBytes > MAX_USER) return 'Kişisel belge depolama sınırınıza ulaşıldı.';
  return null;
}

// Include retained files even after soft deletion. Reclaim only abandoned reservations
// with no object after the two-hour Supabase upload signature has expired.
export async function checkReservation(admin: SupabaseClient, userId: string, office: string) {
  const rows: UsageRow[] = [];
  const expired: string[] = [];
  for (let start = 0; ; start += 500) {
    const result = await admin.from('case_documents')
      .select('id,storage_path,file_size,uploaded_by,metadata,created_at')
      .not('storage_path', 'is', null)
      .order('created_at').order('id').range(start, start + 499);
    if (result.error) throw new Error('Depolama kotası doğrulanamadı.');
    for (const row of result.data) {
      if (row.metadata.pending && Date.parse(row.created_at) < Date.now() - 130 * 60_000) {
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
  if (expired.length) {
    await admin.from('case_documents').update({ storage_path: null })
      .in('id', expired).eq('metadata->>pending', 'true').not('deleted_at', 'is', null);
  }
  return quotaMessage(rows, userId, office);
}
