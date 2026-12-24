import type { SupabaseClient } from '@supabase/supabase-js';
import { windows } from './meter.server';
import { DAILY_QUESTIONS, questionLimit } from './limits';
import { dailyQuota, usedToday } from './quota.server';
import { bounded } from './providers';
import type { Thread } from './context';

export type HistoryState = {
  threads: Thread[];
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
  const [threads, usage, config] = await Promise.all([
    db
      .from(personal ? 'hai_personal_threads' : 'hai_threads')
      .select('id,title,updated_at,pinned,archived')
      .match({ owner, bureau })
      .order('updated_at', { ascending: false })
      .throwOnError(),
    usedToday(db, owner),
    db.from('hai_limits').select('daily,rpm').eq('id', 1).single(),
  ]);
  if (config.error) throw config.error;
  return {
    threads: threads.data,
    used: usage.questions,
    limit: Math.min(windows().day, dailyQuota(owner, questionLimit(config.data.daily ?? bounded(process.env.AI_DAILY_USER_LIMIT, DAILY_QUESTIONS, 1000))) ?? windows().day),
    consent: typeof consent === 'boolean' ? consent : null,
    admin: (process.env.HUKUK_AI_ADMIN_IDS || '')
      .split(',')
      .map((s) => s.trim())
      .includes(owner),
  };
}
