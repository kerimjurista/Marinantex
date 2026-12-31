import type { SupabaseClient } from '@supabase/supabase-js';
import { windows } from './meter.server';
import { DAILY_QUESTIONS, questionLimit } from './limits';
import { isProOrFree } from '@/lib/pro.server';
import { dailyQuota, usedToday } from './quota.server';
import { bounded } from './providers';
import type { Thread } from './context';
import { splitTrash, type TrashedThread } from './trash.server';

export type HistoryState = {
  threads: Thread[];
  /** Çöp kutusundaki sohbetler. */
  trash: TrashedThread[];
  used: number;
  limit: number | null;
  consent: boolean | null;
  admin: boolean;
};
export async function historyState(
  db: SupabaseClient,
  personal: boolean,
  owner: string,
  bureau: string,
  consent: unknown,
): Promise<HistoryState> {
  const [history, usage, config, pro] = await Promise.all([
    splitTrash(db, personal, { owner, bureau }, db
      .from(personal ? 'hai_personal_threads' : 'hai_threads')
      .select('id,title,updated_at,pinned,archived')
      .match({ owner, bureau })
      .order('updated_at', { ascending: false })
      .throwOnError()),
    usedToday(db, owner),
    db.from('hai_limits').select('daily,rpm').eq('id', 1).single(),
    isProOrFree(owner),
  ]);
  if (config.error) throw config.error;
  return {
    ...history,
    used: usage.questions,
    limit: Math.min(windows().day, dailyQuota(owner, questionLimit(config.data.daily ?? bounded(process.env.AI_DAILY_USER_LIMIT, DAILY_QUESTIONS, 1000), pro)) ?? windows().day),
    consent: typeof consent === 'boolean' ? consent : null,
    admin: (process.env.HUKUK_AI_ADMIN_IDS || '')
      .split(',')
      .map((s) => s.trim())
      .includes(owner),
  };
}
