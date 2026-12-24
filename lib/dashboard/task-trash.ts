import type { SupabaseClient } from '@supabase/supabase-js';
import { syncTaskReminderTimelineEvents } from './calendar-sync';

/** Görev tablosunda silinme alanı yoktur. Silinme anı, dosyalardaki işaretle başlığın önünde durur. */
const MARK = '__lex_trash__';
/** Görev okuyan her sorguda: `.not('title', 'like', TRASHED_TASK)`. */
export const TRASHED_TASK = MARK + '%';

type Outcome = 'ok' | 'missing' | 'failed';
const COLUMNS =
  'id, case_id, title, description, due_at, priority, assigned_to, created_by, updated_at, task_type, deadline_type, risk_level, confidentiality_level';
const LEGACY_COLUMNS = 'id, case_id, title, description, due_at, priority, assigned_to, created_by, updated_at';
type TaskRow = {
  id: string;
  case_id: string | null;
  title: string;
  description: string | null;
  due_at: string | null;
  priority: 'low' | 'normal' | 'high';
  assigned_to: string | null;
  created_by: string;
  updated_at: string;
  task_type?: string | null;
  deadline_type?: string | null;
  risk_level?: string | null;
  confidentiality_level?: string | null;
};

export const markedTitle = (title: string) => `${MARK}${new Date().toISOString()}|${title}`;

function unmarked(row: Pick<TaskRow, 'title' | 'updated_at'>) {
  const [, deletedAt, title] = /^__lex_trash__([^|]*)\|([\s\S]*)$/.exec(row.title) ?? ['', '', row.title.slice(MARK.length)];
  return { title, deletedAt: Number.isNaN(Date.parse(deletedAt)) ? row.updated_at : deletedAt };
}

/** Kişinin sildiği görevler. Silme gibi geri alma ve kalıcı silme de yalnız görevi oluşturana açıktır. */
export async function trashedTasks(admin: SupabaseClient, userId: string) {
  const { data, error } = await admin.from('office_tasks').select('id, case_id, title, updated_at')
    .eq('created_by', userId).like('title', TRASHED_TASK).limit(500);
  if (error) throw new Error('Çöp kutusu okunamadı.');
  const caseIds = [...new Set(data.map((row) => row.case_id).filter(Boolean))];
  const cases = caseIds.length ? await admin.from('cases').select('id, title').in('id', caseIds) : { data: [], error: null };
  if (cases.error) throw new Error('Çöp kutusu okunamadı.');
  const titles = new Map((cases.data ?? []).map((row) => [row.id, row.title]));
  return data
    .map((row) => ({ id: row.id as string, ...unmarked(row), detail: row.case_id ? String(titles.get(row.case_id) ?? '') : 'Kişisel görev' }))
    .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}

async function readTrashed(admin: SupabaseClient, userId: string, id: string) {
  const read = (columns: string) =>
    admin.from('office_tasks').select(columns).eq('id', id).eq('created_by', userId).like('title', TRASHED_TASK).maybeSingle<TaskRow>();
  const full = await read(COLUMNS);
  return full.error?.code === '42703' ? read(LEGACY_COLUMNS) : full;
}

/** Görevi listesine, son tarihi varsa hatırlatmalarını da dosyanın takvimine geri koyar. */
export async function restoreTask(admin: SupabaseClient, userId: string, id: string): Promise<{ outcome: Outcome; warning?: string }> {
  const { data: row, error } = await readTrashed(admin, userId, id);
  if (error || !row) return { outcome: error ? 'failed' : 'missing' };
  const { title } = unmarked(row);
  const restored = await admin.from('office_tasks').update({ title }).eq('id', id).eq('created_by', userId).eq('title', row.title).select('id').maybeSingle();
  if (restored.error || !restored.data) return { outcome: restored.error ? 'failed' : 'missing' };
  if (row.case_id && row.due_at) {
    try {
      await syncTaskReminderTimelineEvents(admin, {
        taskId: id, caseId: row.case_id, taskTitle: title, taskDescription: row.description, dueAt: row.due_at, createdBy: row.created_by,
        priority: row.priority, assignedTo: row.assigned_to, taskType: row.task_type ?? null, deadlineType: row.deadline_type ?? null,
        riskLevel: row.risk_level ?? null, confidentiality: row.confidentiality_level ?? null,
      });
    } catch {
      return { outcome: 'ok', warning: 'Görev geri alındı. Takvim hatırlatmalarını kontrol edin.' };
    }
  }
  return { outcome: 'ok' };
}

/** Görevi ve adını taşıyan eski takvim hatırlatmalarını veritabanından siler. */
export async function purgeTask(admin: SupabaseClient, userId: string, id: string): Promise<Outcome> {
  const { data: row, error } = await readTrashed(admin, userId, id);
  if (error || !row) return error ? 'failed' : 'missing';
  const reminders = await admin.from('case_timeline_events').delete().eq('event_type', 'reminder').eq('metadata->>taskId', id);
  if (reminders.error) return 'failed';
  const gone = await admin.from('office_tasks').delete().eq('id', id).eq('created_by', userId).like('title', TRASHED_TASK).select('id').maybeSingle();
  return gone.error ? 'failed' : gone.data ? 'ok' : 'missing';
}
