import { createAdminClient } from '@/utils/supabase/admin';
import { proUntil, type ProRow } from './pro';

export const PRO_COLUMNS = 'id, owner, plan, status, subscription, customer, paid_until, failed_order, cancelled_at, ended_at, gift_until';
export async function proRow(owner: string): Promise<ProRow | null> {
  const { data, error } = await createAdminClient().from('pro_members').select(PRO_COLUMNS).eq('owner', owner).maybeSingle();
  // Tablo henüz kurulmamışsa kimse Pro değildir.
  if (error && ['42P01', 'PGRST205'].includes(error.code)) return null;
  if (error) throw error;
  return data as ProRow | null;
}
export const isPro = async (owner: string) => proUntil(await proRow(owner)) !== null;
/** Yapay zekâ haklarında: Pro kaydı okunamazsa üye ücretsiz haklarıyla çalışmayı sürdürür. */
export const isProOrFree = (owner: string) => isPro(owner).catch(() => false);
