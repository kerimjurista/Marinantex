import type { SupabaseClient } from '@supabase/supabase-js';

/** Belgede düzeltme kullanımları `hai_usage.reason` alanındaki bu değerle sorulardan ayrılır. */
export const EDIT_USAGE = 'udf_edit';

// Only a server-authenticated identity can receive this exception.
export function dailyQuota(userId: string, standard: number): number | null {
  const exempt = process.env.NOBLERAI_UNLIMITED_USER_ID?.trim();
  return exempt && userId === exempt ? null : standard;
}

/** Üyenin bugün (Türkiye saatiyle) kullandığı soru ve düzeltme hakları. */
export async function usedToday(db: SupabaseClient, owner: string): Promise<{ questions: number; edits: number }> {
  const day = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });
  const count = () => db.from('hai_usage').select('id', { head: true, count: 'exact' }).match({ owner, day, state: 'done' });
  const [all, edited] = await Promise.all([count().throwOnError(), count().eq('reason', EDIT_USAGE).throwOnError()]);
  const edits = edited.count ?? 0;
  return { questions: Math.max(0, (all.count ?? 0) - edits), edits };
}

/** `hai_reserve` günün bütün işlemlerini birlikte sayar; öteki türün kullanımı sınıra eklenince iki hak ayrı kalır. */
export const reserveLimit = (own: number | null, usedByOther: number) => (own === null ? null : own + usedByOther);

/** Dakikalık sınır dolduğunda yeni isteğin kaç saniye sonra kabul edileceği. */
export async function secondsToWait(db: SupabaseClient, owner: string, limit: number, now = Date.now()): Promise<number> {
  const { data } = await db.from('hai_usage').select('started').eq('owner', owner)
    .gt('started', new Date(now - 60000).toISOString()).order('started', { ascending: false }).limit(limit);
  const oldest = data && data.length >= limit ? Date.parse(data[limit - 1].started) : NaN;
  return Number.isNaN(oldest) ? 60 : Math.min(60, Math.max(1, Math.ceil((oldest + 60000 - now) / 1000)));
}
