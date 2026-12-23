import { istanbulDate } from '@/lib/date';

// Ahtapotun "Büro işlemleri" formları. Kayıtlar görev, takvim ve dosya sayfalarının kullandığı adreslere gider;
// yetki denetimi o adreslerdedir.
export type OfficeActionKind = 'task' | 'event' | 'note';

export type OfficeActionValues = {
  caseId?: string;
  title?: string;
  when?: string;
  priority?: string;
  eventKind?: string;
  note?: string;
};

export type OfficeActionPlan =
  | { ok: false; problems: Record<string, string> }
  | { ok: true; url: string; body: Record<string, unknown>; done: string; link: { href: string; label: string } };

export const EVENT_KINDS = [
  { value: 'hearing', label: 'Duruşma' },
  { value: 'service', label: 'Tebligat' },
  { value: 'delivery', label: 'Teslim' },
  { value: 'deadline', label: 'Son gün' },
  { value: 'reminder', label: 'Hatırlatma' },
] as const;

function toIso(value: string) {
  const date = istanbulDate(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

/** local: misafir ve bürosuz üyenin sekmedeki kayıtları; kişisel görev orada da dosya görevi adresinden eklenir. */
export function planOfficeAction(kind: OfficeActionKind, values: OfficeActionValues, local = false): OfficeActionPlan {
  const caseId = values.caseId?.trim() ?? '';
  const title = values.title?.trim() ?? '';
  const note = values.note?.trim() ?? '';
  const when = values.when ? toIso(values.when) : null;
  const problems: Record<string, string> = {};

  if (kind === 'note') {
    if (!caseId) problems.caseId = 'Notun ekleneceği dosyayı seçin.';
    if (note.length < 3) problems.note = 'Not en az 3 karakter olmalı.';
  } else {
    if (title.length < 3) problems.title = kind === 'task' ? 'Görev başlığı en az 3 karakter olmalı.' : 'Başlık en az 3 karakter olmalı.';
    if (kind === 'event' && !caseId) problems.caseId = 'Kaydın ekleneceği dosyayı seçin.';
    if (kind === 'event' && !when) problems.when = 'Tarih ve saat seçin.';
    if (kind === 'task' && values.when && !when) problems.when = 'Tarih ve saati kontrol edin.';
  }
  if (Object.keys(problems).length) return { ok: false, problems };

  if (kind === 'note')
    return {
      ok: true,
      url: '/api/dashboard/cases/notes',
      body: { caseId, message: note, isPublicToClient: false },
      done: 'Dosya notu eklendi.',
      link: { href: '/dashboard/cases/' + caseId, label: 'Dosyayı aç' },
    };

  if (kind === 'event')
    return {
      ok: true,
      url: '/api/dashboard/calendar',
      body: {
        caseId,
        title,
        eventKind: EVENT_KINDS.some((item) => item.value === values.eventKind) ? values.eventKind : 'hearing',
        scheduledAt: when,
      },
      done: 'Takvime eklendi.',
      link: { href: '/dashboard/calendar', label: 'Takvimi aç' },
    };

  return {
    ok: true,
    url: caseId || local ? '/api/dashboard/cases/tasks' : '/api/dashboard/tasks',
    body: {
      ...(caseId ? { caseId } : local && { caseId: null }),
      title,
      priority: ['low', 'normal', 'high'].includes(values.priority ?? '') ? values.priority : 'normal',
      ...(when && { dueAt: when }),
    },
    done: 'Görev eklendi.',
    link: { href: '/dashboard/tasks', label: 'Görevleri aç' },
  };
}
