import { dualContent, dualEnabled, dualSave } from '@/lib/udf/dual-connection.server';
import { z } from 'zod';
import { markTrashed, TRASHED_AT } from '@/lib/udf/account-trash.server';
import { MAX_DRAFT_BYTES, databaseFailure, readJsonBody, udfError, udfJson, udfStorageScope } from '@/lib/udf/account-storage.server';

export const dynamic = 'force-dynamic';

const uuid = z.string().uuid();
const saveSchema = z.object({
  id: uuid,
  name: z.string().trim().min(1).max(160),
  content: z.object({ type: z.literal('doc') }).passthrough(),
  /** Tarayıcının bildiği son kayıt; yeni taslakta 0. */
  revision: z.number().int().min(0),
  /** Önceki içeriği beklemeden sürüm olarak ayır. */
  keepPrevious: z.boolean().default(false),
});

export async function GET(request: Request) {
  const scope = await udfStorageScope();
  if (!scope.ok) return scope.response;
  const { db, owner, bureau } = scope;
  const query = new URL(request.url).searchParams;
  const id = query.get('id');

  if (!id) {
    const { data, error } = await db
      .from('udf_drafts')
      .select('id, name, updated_at')
      .eq('owner', owner)
      .eq('bureau', bureau)
      .is(TRASHED_AT, null)
      .order('updated_at', { ascending: false })
      .limit(500);
    if (error) return databaseFailure(error, 'Taslaklar alınamadı.');
    return udfJson({ items: data.map((item) => ({ id: item.id, name: item.name, updatedAt: item.updated_at })) });
  }

  const version = query.get('version');
  if (!uuid.safeParse(id).success || (version && !uuid.safeParse(version).success)) return udfError('Geçersiz taslak.', 400);
  const onlyRevision = query.get('revision') === '1';
  const listVersions = query.get('versions') === '1';
  const draft = await db
    .from('udf_drafts')
    .select(onlyRevision || listVersions || version ? 'id, name, revision' : 'id, name, revision, updated_at, content')
    .eq('id', id)
    .eq('owner', owner)
    .eq('bureau', bureau)
    .is(TRASHED_AT, null)
    .maybeSingle<{ id: string; name: string; revision: number; updated_at?: string; content?: unknown }>();
  if (draft.error) return databaseFailure(draft.error, 'Taslak açılamadı.');
  if (!draft.data) return udfError('Taslak bulunamadı.', 404);

  if (onlyRevision) return udfJson({ revision: draft.data.revision });
  if (listVersions) {
    const { data, error } = await db
      .from('udf_draft_versions')
      .select('id, name, saved_at')
      .eq('draft', id)
      .order('created_at', { ascending: false });
    if (error) return databaseFailure(error, 'Sürümler alınamadı.');
    return udfJson({ items: data.map((item) => ({ id: item.id, name: item.name, savedAt: item.saved_at })) });
  }
  if (version) {
    const { data, error } = await db.from('udf_draft_versions').select('name, content').eq('draft', id).eq('id', version).maybeSingle();
    if (error) return databaseFailure(error, 'Sürüm açılamadı.');
    if (!data) return udfError('Sürüm bulunamadı.', 404);
    return udfJson({ id, revision: draft.data.revision, name: data.name, content: await dualContent(scope, id, data.content, version) });
  }
  const { name, revision, content, updated_at: updatedAt } = draft.data;
  return udfJson({ id, name, revision, content: await dualContent(scope, id, content), updatedAt });
}

export async function PUT(request: Request) {
  const scope = await udfStorageScope();
  if (!scope.ok) return scope.response;
  const body = await readJsonBody(request, MAX_DRAFT_BYTES);
  if (body === undefined) return udfError('Belge hesapta saklanamayacak kadar büyük.', 413, 'TOO_LARGE');
  const parsed = saveSchema.safeParse(body);
  if (!parsed.success) return udfError('Geçersiz taslak.', 400);
  const { id, name, content, revision, keepPrevious } = parsed.data;
  let result: Awaited<ReturnType<typeof dualSave>>;
  if (dualEnabled()) {
    try {
      result = await dualSave(scope, parsed.data);
    } catch (error) {
      if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string' && ['U1001','U1002','U1003'].includes(error.code))
        return databaseFailure({ code: error.code }, 'Kayıt yapılamadı.');
      return udfError('Kayıt doğrulanamadı. Belgeyi kapatmadan yeniden deneyin.', 503, 'FAILED');
    }
  } else {
    const { data, error } = await scope.db.rpc('udf_save_draft', {
      p_id: id,
      p_owner: scope.owner,
      p_bureau: scope.bureau,
      p_name: name,
      p_content: content,
      p_revision: revision,
      p_keep: keepPrevious,
    });
    if (error) return databaseFailure(error, 'Taslak kaydedilemedi.');
    result = data;
  }
  if (result.state === 'saved') return udfJson({ revision: result.revision, updatedAt: result.updatedAt });
  if (result.state === 'full') return udfError('En çok 500 taslak saklanabilir. Eski taslakları silip çöp kutusunu boşaltın.', 409, 'FULL');
  if (result.state === 'conflict') {
    // Çöp kutusundaki taslak, açık kalan sekmeden kopya olarak geri gelmesin.
    const trashed = await scope.db.from('udf_drafts').select('id').eq('id', id).eq('owner', scope.owner).eq('bureau', scope.bureau).not(TRASHED_AT, 'is', null).maybeSingle();
    if (trashed.data) result.state = 'missing';
  }
  if (result.state === 'missing') return udfError('Bu taslak hesaptan silinmiş.', 409, 'MISSING');
  return udfError('Taslak başka bir yerde değiştirildi.', 409, 'CONFLICT');
}

/** Taslağı çöp kutusuna taşır. Zaten silinmişse sorun sayılmaz. */
export async function DELETE(request: Request) {
  const scope = await udfStorageScope();
  if (!scope.ok) return scope.response;
  const id = uuid.safeParse(new URL(request.url).searchParams.get('id'));
  if (!id.success) return udfError('Geçersiz taslak.', 400);
  const { state, error } = await markTrashed(scope, 'udf_drafts', id.data, true);
  if (error) return databaseFailure(error, 'Taslak silinemedi.');
  if (state === 'busy') return udfError('Taslak şu anda kaydediliyor. Yeniden deneyin.', 409);
  return udfJson({ ok: true });
}
