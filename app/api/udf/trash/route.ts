import { z } from 'zod';
import { daysLeft } from '@/lib/dashboard/trash-days';
import { databaseFailure, udfError, udfJson, udfStorageScope } from '@/lib/udf/account-storage.server';
import { markTrashed, TRASHED_AT } from '@/lib/udf/account-trash.server';

export const dynamic = 'force-dynamic';

const TABLES = { draft: 'udf_drafts', template: 'udf_library', paragraph: 'udf_library' } as const;
const target = z.object({ kind: z.enum(['draft', 'template', 'paragraph']), id: z.string().uuid() });
const read = (request: Request) => target.safeParse(Object.fromEntries(new URL(request.url).searchParams));

export async function GET() {
  const scope = await udfStorageScope();
  if (!scope.ok) return scope.response;
  const { db, owner, bureau } = scope;
  const lists = await Promise.all(
    (['draft', 'template'] as const).map(async (kind) => ({
      kind,
      ...(await db.from(TABLES[kind]).select((kind === 'template' ? 'kind, ' : '') + 'id, name, deletedAt:' + TRASHED_AT).eq('owner', owner).eq('bureau', bureau)
        .not(TRASHED_AT, 'is', null).limit(400).returns<Array<{ id: string; name: string; deletedAt: string; kind?: string }>>()),
    })),
  );
  const failed = lists.find(({ error }) => error);
  if (failed?.error) return databaseFailure(failed.error, 'Çöp kutusu açılamadı.');
  const items = lists.flatMap(({ kind, data }) => (data ?? []).map((row) => ({ ...row, kind: row.kind === 'paragraph' ? ('paragraph' as const) : kind, daysLeft: daysLeft(row.deletedAt) })));
  return udfJson({ items: items.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt)) });
}

/** Belgeyi geri alır. */
export async function POST(request: Request) {
  const scope = await udfStorageScope();
  if (!scope.ok) return scope.response;
  const parsed = read(request);
  if (!parsed.success) return udfError('Geçersiz kayıt.', 400);
  const { state, error } = await markTrashed(scope, TABLES[parsed.data.kind], parsed.data.id, false);
  if (error) return databaseFailure(error, 'Belge geri alınamadı.');
  return state === 'ok' ? udfJson({ ok: true }) : udfError('Belge çöp kutusunda bulunamadı.', 404);
}

/** Çöp kutusundaki belgeyi sürümleriyle birlikte kalıcı olarak siler. */
export async function DELETE(request: Request) {
  const scope = await udfStorageScope();
  if (!scope.ok) return scope.response;
  const parsed = read(request);
  if (!parsed.success) return udfError('Geçersiz kayıt.', 400);
  const { error } = await scope.db.from(TABLES[parsed.data.kind]).delete()
    .eq('id', parsed.data.id).eq('owner', scope.owner).eq('bureau', scope.bureau).not(TRASHED_AT, 'is', null);
  if (error) return databaseFailure(error, 'Belge silinemedi.');
  return udfJson({ ok: true });
}
