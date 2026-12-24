import { TRASHED_TASK } from '@/lib/dashboard/task-trash';
import { profileOwner, reply } from '@/lib/personalization/access.server';
import { summaryYear, yearRange, type YearSummary } from '@/lib/personalization/year';

export const dynamic = 'force-dynamic';

/** Avukat ve asistanın kendi yılı. Sayılar yalnızca kendisine gösterilir, ekip görmez. */
export async function GET() {
  try {
    const owner = await profileOwner();
    if (!owner.ok) return reply({ error: 'Oturum doğrulanamadı.' }, owner.status);
    const year = summaryYear();
    if (owner.role !== 'lawyer' && owner.role !== 'assistant') return reply({ year, items: [] } satisfies YearSummary);
    const { from, to } = yearRange(year);
    const count = (table: string, person: string) =>
      owner.db.from(table).select('*', { count: 'exact', head: true }).eq(person, owner.id).gte('created_at', from).lt('created_at', to);
    const results = await Promise.all([
      count('cases', 'lawyer_id'),
      count('office_tasks', 'assigned_to').eq('status', 'done').not('title', 'like', TRASHED_TASK),
      count('udf_drafts', 'owner'),
    ]);
    const labels = ['açılan dosya', 'tamamlanan görev', 'hazırlanan UDF taslağı'];
    // Okunamayan bir sayı sıfır gibi gösterilmez, listeden çıkar.
    const items = results.flatMap((result, index) => (!result.error && result.count ? [{ label: labels[index], value: result.count }] : []));
    return reply({ year, items } satisfies YearSummary);
  } catch {
    return reply({ error: 'Özet alınamadı.' }, 503);
  }
}
