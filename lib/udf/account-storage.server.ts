import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { createAdminClient } from '@/utils/supabase/admin';

/** Vercel istek gövdesini 4,5 MB ile sınırlar. */
export const MAX_DRAFT_BYTES = 4 * 1024 * 1024;
export const MAX_LETTERHEAD_BYTES = 1024 * 1024;

export function udfJson(value: unknown, status = 200): Response {
  return Response.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export function udfError(error: string, status: number, code?: string): Response {
  return udfJson({ error, ...(code ? { code } : {}) }, status);
}

/** Tablolar henüz kurulmamışsa sayfa yalnızca tarayıcıda saklamaya devam eder. */
export function databaseFailure(error: { code?: string }, message: string): Response {
  if (error.code === 'U1001') return udfError('100 MB UDF depolama sınırına ulaşıldı.', 413, 'QUOTA');
  if (error.code === 'U1002') return udfError('500 kayıt sınırına ulaşıldı.', 409, 'FULL');
  if (error.code === 'U1003') return udfError('Ortak depolama alanı dolmak üzere. Yeni kayıt durduruldu.', 507, 'STORAGE_FULL');
  const missing = ['42P01', '42883', 'PGRST202', 'PGRST205'].includes(error.code ?? '');
  return missing ? udfError('Hesapta saklama henüz açık değil.', 503, 'STORAGE_OFF') : udfError(message, 500);
}

/** Kayıtlar yalnızca sahibine ve o anki bürosuna açıktır. */
export async function udfStorageScope() {
  const access = await requireInternalOfficeUser();
  if (!access.ok) return { ok: false as const, response: udfError(access.message, access.status) };
  return { ok: true as const, db: createAdminClient(), owner: access.userId, bureau: access.bureauId };
}

export async function readJsonBody(request: Request, maxBytes: number): Promise<unknown> {
  if (Number(request.headers.get('content-length')) > maxBytes) return undefined;
  const text = await request.text();
  if (Buffer.byteLength(text) > maxBytes) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}
