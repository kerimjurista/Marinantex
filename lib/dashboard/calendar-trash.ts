import type { SupabaseClient } from '@supabase/supabase-js';
import type { InternalOfficeRole } from '@/lib/office/team-access';
import { formatDateTR } from '@/lib/date';
import { canAccessCase } from './access';
import { getReminderScheduledAt } from './calendar-sync';

type Actor = { userId: string; role: InternalOfficeRole };
type Outcome = 'ok' | 'missing' | 'failed';
type EventRow = { id: string; title: string; event_type: string; metadata: unknown; deleted_at: string; cases: { title: string } };

/** Görevin kendi hatırlatmaları görevle birlikte silinir ve geri gelir; burada ayrıca gösterilmez. */
const OWN_EVENTS = 'event_type.neq.reminder,metadata->>taskId.is.null';

/** Silinen takvim kayıtları. Asistan yalnız takvimden silebildiği kayıtları, avukat dosya geçmişinden silinenleri de görür. */
export async function trashedEvents(admin: SupabaseClient, owners: string[], role: InternalOfficeRole) {
  const query = admin.from('case_timeline_events')
    .select('id, title, event_type, metadata, deleted_at, cases!inner(title, lawyer_id)')
    .in('cases.lawyer_id', owners).not('deleted_at', 'is', null).or(OWN_EVENTS);
  const { data, error } = await (role === 'lawyer' ? query : query.eq('event_type', 'reminder'))
    .order('deleted_at', { ascending: false }).limit(500);
  if (error) throw new Error('Çöp kutusu okunamadı.');
  return (data as unknown as EventRow[]).map((row) => {
    const at = row.event_type === 'reminder' ? getReminderScheduledAt(row.metadata) : null;
    return {
      id: row.id,
      name: row.title,
      detail: [row.cases.title, at ? `Tarihi: ${formatDateTR(at)}` : row.event_type === 'reminder' ? '' : 'Dosya geçmişi'].filter(Boolean).join(' · '),
      deletedAt: row.deleted_at,
    };
  });
}

async function trashedEvent(admin: SupabaseClient, actor: Actor, id: string): Promise<Outcome> {
  const { data, error } = await admin.from('case_timeline_events').select('id, case_id, event_type')
    .eq('id', id).not('deleted_at', 'is', null).or(OWN_EVENTS).maybeSingle<{ id: string; case_id: string; event_type: string }>();
  if (error) return 'failed';
  if (!data || (actor.role !== 'lawyer' && data.event_type !== 'reminder')) return 'missing';
  return (await canAccessCase(admin, { caseId: data.case_id, ...actor })) ? 'ok' : 'missing';
}

export async function restoreEvent(admin: SupabaseClient, actor: Actor, id: string): Promise<Outcome> {
  const found = await trashedEvent(admin, actor, id);
  if (found !== 'ok') return found;
  const { data, error } = await admin.from('case_timeline_events').update({ deleted_at: null }).eq('id', id).not('deleted_at', 'is', null).select('id').maybeSingle();
  return error ? 'failed' : data ? 'ok' : 'missing';
}

export async function purgeEvent(admin: SupabaseClient, actor: Actor, id: string): Promise<Outcome> {
  const found = await trashedEvent(admin, actor, id);
  if (found !== 'ok') return found;
  const { data, error } = await admin.from('case_timeline_events').delete().eq('id', id).not('deleted_at', 'is', null).select('id').maybeSingle();
  return error ? 'failed' : data ? 'ok' : 'missing';
}
