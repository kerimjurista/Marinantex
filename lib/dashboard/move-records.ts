import { dateTimeInputTR, istanbulDate } from '@/lib/date';

/** Kaydı başka güne taşır; İstanbul saati aynı kalır. Tarih bozuksa null. */
export function moveToDay(when: string, day: string) {
  const time = dateTimeInputTR(when).slice(10);
  return time ? toIso(day + time) : null;
}

/** Gün görünümündeki saat satırı: üst yarısı tam saat, alt yarısı buçuk. */
export function moveToHour(day: string, hour: number, lowerHalf: boolean) {
  return toIso(`${day}T${String(hour).padStart(2, '0')}:${lowerHalf ? '30' : '00'}`);
}

function toIso(value: string) {
  const date = istanbulDate(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

/** Yasal süre sayılan kayıt: "Son Gün" etkinliği veya genel son tarih dışında süre türü olan görev. */
export function isLegalDeadline(item: { source?: string; eventKind?: string | null; deadlineType?: string | null }) {
  if (item.source === 'timeline_event') return item.eventKind === 'deadline';
  return Boolean(item.deadlineType) && item.deadlineType !== 'due_date';
}

/** Duruşma kaydı: duruşma etkinliği veya "Duruşma Tarihi" türündeki görev. */
export function isHearing(item: { eventKind?: string | null; deadlineType?: string | null }) {
  return item.eventKind === 'hearing' || item.deadlineType === 'hearing_date';
}

type SortableTask = { id: string; status: string; dueAt: string | null };

// Önce bitmemiş işler, tarihi en yakın (geciken en üstte); tarihsizler sonra, tamamlananlar en sonda.
export function compareTasks(a: SortableTask, b: SortableTask) {
  const due = (task: SortableTask) => (task.dueAt && Date.parse(task.dueAt)) || Infinity;
  const [left, right] = [due(a), due(b)];
  return Number(a.status === 'done') - Number(b.status === 'done') || (left === right ? 0 : left - right);
}

/** Elle verilen sırayı uygular. Sırada olmayan (yeni) görev, tarihi kendisinden sonra gelen ilk görevin önüne girer. */
export function sortTasks<T extends SortableTask>(tasks: T[], order: string[]) {
  const byDate = [...tasks].sort(compareTasks);
  if (!order.length) return byDate;
  const rank = new Map(order.map((id, index) => [id, index]));
  const sorted = byDate.filter((task) => rank.has(task.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
  for (const task of byDate) {
    if (rank.has(task.id)) continue;
    const next = sorted.findIndex((other) => compareTasks(task, other) < 0);
    sorted.splice(next < 0 ? sorted.length : next, 0, task);
  }
  return [...sorted.filter((task) => task.status !== 'done'), ...sorted.filter((task) => task.status === 'done')];
}

/** Görevi hedef görevin önüne veya arkasına alır; sıra değişmiyorsa null. */
export function reorder(ids: string[], id: string, targetId: string, after: boolean) {
  if (id === targetId) return null;
  const next = ids.filter((item) => item !== id);
  const target = next.indexOf(targetId);
  if (target < 0) return null;
  next.splice(target + Number(after), 0, id);
  return next.every((item, index) => item === ids[index]) ? null : next;
}
