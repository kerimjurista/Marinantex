import { z } from 'zod';
import { MAX_LETTERHEAD_BYTES, databaseFailure, readJsonBody, udfError, udfJson, udfStorageScope } from '@/lib/udf/account-storage.server';

export const dynamic = 'force-dynamic';

const part = z.object({ attrs: z.record(z.string(), z.string()), blocks: z.array(z.object({ kind: z.string() }).passthrough()).max(200) }).nullable();
const letterheadSchema = z.object({ header: part, footer: part, numbering: z.enum(['none', 'current', 'total']) });

export async function GET() {
  const scope = await udfStorageScope();
  if (!scope.ok) return scope.response;
  const { data, error } = await scope.db
    .from('udf_letterheads')
    .select('letterhead')
    .eq('owner', scope.owner)
    .eq('bureau', scope.bureau)
    .maybeSingle();
  if (error) return databaseFailure(error, 'Antet alınamadı.');
  return udfJson({ letterhead: data?.letterhead ?? null });
}

export async function PUT(request: Request) {
  const scope = await udfStorageScope();
  if (!scope.ok) return scope.response;
  const body = await readJsonBody(request, MAX_LETTERHEAD_BYTES);
  if (body === undefined) return udfError('Antet çok büyük. Logoyu küçültün.', 413, 'TOO_LARGE');
  const parsed = letterheadSchema.safeParse(body);
  if (!parsed.success) return udfError('Geçersiz antet.', 400);
  const { error } = await scope.db
    .from('udf_letterheads')
    .upsert({ owner: scope.owner, bureau: scope.bureau, letterhead: parsed.data, updated_at: new Date().toISOString() });
  if (error) return databaseFailure(error, 'Antet kaydedilemedi.');
  return udfJson({ ok: true });
}
