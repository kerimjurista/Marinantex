import { todayKey } from '@/lib/date';

export type AgendaRecord = {
  id: string;
  source: string;
  title: string;
  when: string;
  caseId?: string | null;
  caseTitle?: string | null;
  workflowStatus?: string | null;
  syncKind?: string | null;
};
export type AttentionItem = AgendaRecord & { late: boolean };

// Geciken görevler önde, ardından bugünden başlayarak en yakın kayıtlar. Geçmiş duruşma gecikme sayılmaz.
export function attentionItems(records: AgendaRecord[], limit = 5, today = todayKey()) {
  const sorted = records
    .filter((r) => r.source !== 'holiday' && r.syncKind !== 'task_pre_reminder' && todayKey(r.when))
    .filter((r) => r.source === 'limitation_acceptance' || r.workflowStatus !== 'completed')
    .sort((a, b) => Date.parse(a.when) - Date.parse(b.when) || a.title.localeCompare(b.title, 'tr'));
  const late = sorted.filter((r) => r.source === 'task_deadline' && todayKey(r.when) < today);
  const next = sorted.filter((r) => todayKey(r.when) >= today);
  // Geciken çoksa bugüne en yakın olanlar gösterilir.
  const shown: AttentionItem[] = late.slice(-limit).map((r) => ({ ...r, late: true }));
  shown.push(...next.slice(0, limit - shown.length).map((r) => ({ ...r, late: false })));
  return { items: shown, lateCount: late.length, upcoming: next };
}

export function recordHref(record: AgendaRecord, guest: boolean) {
  const path = record.source === 'task_deadline' ? '/dashboard/tasks' : '/dashboard/calendar';
  const id = 'record=' + encodeURIComponent(record.id);
  if (guest) return path + '?' + id;
  // Dosyaya bağlı olmayan kişisel görevin ayrı kayıt ekranı yok; görev listesine gidilir.
  return record.caseId ? path + '?caseId=' + record.caseId + '&' + id : path;
}

/** Genel bakışın bir kez okuduğu aralık; küçük takvim bu aralıkta ikinci istek yapmaz. */
export const AGENDA_RANGE = { back: 365, ahead: 90 };
export const agendaDay = (offset: number) => todayKey(new Date(Date.now() + offset * 86400000));

// Üye: takvim kayıtları (dosyalı görev, duruşma, süre) ile dosyasız kişisel görevler.
export async function fetchAgendaRecords(): Promise<AgendaRecord[]> {
  const [calendar, tasks] = await Promise.all(
    [`/api/dashboard/calendar?from=${agendaDay(-AGENDA_RANGE.back)}&to=${agendaDay(AGENDA_RANGE.ahead)}`, '/api/dashboard/tasks'].map(async (url) => {
      const response = await fetch(url, { cache: 'no-store' });
      if (!response.ok) throw new Error('Kayıtlar alınamadı.');
      return ((await response.json()) as { items?: Array<Record<string, unknown>> }).items ?? [];
    }),
  );
  const personal = tasks
    .filter((t) => !t.caseId && t.status !== 'done' && t.dueAt)
    .map((t) => ({ id: 'task-' + t.id, source: 'task_deadline', title: String(t.title), when: String(t.dueAt), caseId: null, caseTitle: null }));
  return [...(calendar as unknown as AgendaRecord[]), ...personal];
}
