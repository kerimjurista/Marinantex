import type { SupabaseClient } from '@supabase/supabase-js';
import { trashCutoff } from '@/lib/dashboard/trash-days';

type TrashTable = 'udf_drafts' | 'udf_library';
type Scope = { db: SupabaseClient; owner: string; bureau: string };
type Result = { state: 'ok' | 'missing' | 'busy'; error?: { code?: string } };

/** Silinme anı belgenin içeriğinde, metnin yanında durur. Tabloya sütun eklemek gerekmez. */
export const TRASHED_AT = 'content->>trashedAt';

/** Belgeyi çöp kutusuna taşır veya geri alır. Taslağın revizyonu artar; açık kalan sekme eski hâliyle üstüne yazamaz. */
export async function markTrashed({ db, owner, bureau }: Scope, table: TrashTable, id: string, trashed: boolean): Promise<Result> {
  const versioned = table === 'udf_drafts';
  // Aynı anda kendiliğinden kayıt gelirse yeni hâliyle yeniden denenir.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const read = await db.from(table).select(versioned ? 'content, revision' : 'content').eq('id', id).eq('owner', owner).eq('bureau', bureau)
      .maybeSingle<{ content: Record<string, unknown>; revision?: number }>();
    if (read.error) return { state: 'missing', error: read.error };
    if (!read.data || Boolean(read.data.content.trashedAt) === trashed) return { state: 'missing' };
    const content = { ...read.data.content };
    delete content.trashedAt;
    let change = db.from(table)
      .update({
        content: trashed ? { ...content, trashedAt: new Date().toISOString() } : content,
        ...(versioned && { revision: read.data.revision! + 1 }),
      })
      .eq('id', id).eq('owner', owner).eq('bureau', bureau);
    if (versioned) change = change.eq('revision', read.data.revision!);
    const { data, error } = await change.select('id').maybeSingle();
    if (error) return { state: 'missing', error };
    if (data) return { state: 'ok' };
  }
  return { state: 'busy' };
}

/** Çöp kutusunda süresi dolan taslak ve dilekçeleri siler. Tablolar kurulu değilse yapacak iş yoktur. */
export async function purgeExpiredUdf(db: SupabaseClient): Promise<boolean> {
  const results = await Promise.all(
    (['udf_drafts', 'udf_library'] as const).map((table) => db.from(table).delete().lt(TRASHED_AT, trashCutoff())),
  );
  return results.every(({ error }) => !error || ['42P01', 'PGRST205'].includes(error.code));
}
