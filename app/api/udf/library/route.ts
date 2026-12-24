import { z } from 'zod';
import { markTrashed, TRASHED_AT } from '@/lib/udf/account-trash.server';
import { MAX_DRAFT_BYTES, databaseFailure, readJsonBody, udfError, udfJson, udfStorageScope } from '@/lib/udf/account-storage.server';

export const dynamic = 'force-dynamic';

const MAX_ITEMS = 200;
const uuid = z.string().uuid();
const kindSchema = z.enum(['paragraph', 'template']);
const itemSchema = z.object({
  id: uuid,
  kind: kindSchema,
  name: z.string().trim().min(1).max(160),
  content: z.object({ type: z.literal('doc') }).passthrough(),
  savedAt: z.string().datetime(),
});

/** `kind` ile listeyi, `id` ile tek kaydın içeriğini verir. */
export async function GET(request: Request) {
  const scope = await udfStorageScope();
  if (!scope.ok) return scope.response;
  const { db, owner, bureau } = scope;
  const query = new URL(request.url).searchParams;
  const id = query.get('id');
  if (id) {
    if (!uuid.safeParse(id).success) return udfError('Geçersiz kayıt.', 400);
    const { data, error } = await db.from('udf_library').select('content').eq('id', id).eq('owner', owner).eq('bureau', bureau).is(TRASHED_AT, null).maybeSingle();
    if (error) return databaseFailure(error, 'Kayıt açılamadı.');
    return data ? udfJson({ content: data.content }) : udfError('Kayıt bulunamadı.', 404);
  }
  const kind = kindSchema.safeParse(query.get('kind'));
  if (!kind.success) return udfError('Geçersiz istek.', 400);
  const { data, error } = await db
    .from('udf_library')
    .select('id, name, saved_at')
    .eq('owner', owner)
    .eq('bureau', bureau)
    .eq('kind', kind.data)
    .is(TRASHED_AT, null)
    .order('saved_at', { ascending: false })
    .limit(MAX_ITEMS);
  if (error) return databaseFailure(error, 'Kayıtlar alınamadı.');
  return udfJson({ items: data.map((item) => ({ id: item.id, name: item.name, savedAt: item.saved_at })) });
}

export async function PUT(request: Request) {
  const scope = await udfStorageScope();
  if (!scope.ok) return scope.response;
  const { db, owner, bureau } = scope;
  const body = await readJsonBody(request, MAX_DRAFT_BYTES);
  if (body === undefined) return udfError('Bu kayıt hesapta saklanamayacak kadar büyük.', 413, 'TOO_LARGE');
  const parsed = itemSchema.safeParse(body);
  if (!parsed.success) return udfError('Geçersiz kayıt.', 400);
  const { id, kind, name, content, savedAt } = parsed.data;
  const { count, error: countError } = await db.from('udf_library').select('id', { count: 'exact', head: true }).eq('owner', owner).eq('bureau', bureau).eq('kind', kind);
  if (countError) return databaseFailure(countError, 'Kayıt yapılamadı.');
  if ((count ?? 0) >= MAX_ITEMS) return udfError(`Hesapta en çok ${MAX_ITEMS} kayıt durur. Kullanmadıklarınızı silip çöp kutusunu boşaltın.`, 409, 'FULL');
  // Aynı kayıt ikinci kez gelirse olduğu gibi kalır; başkasının kaydının üstüne yazılamaz.
  const { error } = await db.from('udf_library').upsert({ id, owner, bureau, kind, name, content, saved_at: savedAt }, { onConflict: 'id', ignoreDuplicates: true });
  if (error) return databaseFailure(error, 'Kayıt yapılamadı.');
  return udfJson({ ok: true });
}

/** Dilekçe çöp kutusuna gider, hazır paragraf doğrudan silinir. */
export async function DELETE(request: Request) {
  const scope = await udfStorageScope();
  if (!scope.ok) return scope.response;
  const id = uuid.safeParse(new URL(request.url).searchParams.get('id'));
  if (!id.success) return udfError('Geçersiz kayıt.', 400);
  const removed = await scope.db.from('udf_library').delete().eq('id', id.data).eq('owner', scope.owner).eq('bureau', scope.bureau).eq('kind', 'paragraph');
  const { error } = removed.error ? removed : await markTrashed(scope, 'udf_library', id.data, true);
  if (error) return databaseFailure(error, 'Kayıt silinemedi.');
  return udfJson({ ok: true });
}
