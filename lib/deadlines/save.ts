import { istanbulDate, todayKey } from '@/lib/date';
import { shortDate, type DeadlineResult } from './engine';
import { holidayOn } from './holidays';
import type { Preset } from './presets';

type Request = (url: string, init?: RequestInit) => Promise<Response>;
type Done = Extract<DeadlineResult, { ok: true }>;
export type DeadlineTask = { caseId: string; label: string; law?: string; deadlineType: Preset['deadlineType']; result: Done };

export function deadlineTask({ caseId, label, law, deadlineType, result }: DeadlineTask) {
  return {
    caseId,
    title: label + ' · son gün',
    description: [
      `Başlangıç: ${shortDate(result.served)}. Son gün: ${shortDate(result.due)}.` + (law ? ` Dayanak: ${law}.` : ''),
      ...result.warnings,
      ...result.alternatives.map((item) => `Diğer olasılık ${shortDate(item.date)}: ${item.text}`),
      ...result.notes,
      'Süre hesaplayıcıyla oluşturuldu. Son günü resmî metinden doğrulayın.',
    ].join('\n'),
    priority: 'high' as const,
    // Yarım günde mesai 13.00'te biter.
    dueAt: istanbulDate(result.due + (holidayOn(result.due)?.half ? 'T13:00' : 'T17:00')).toISOString(),
    taskType: 'follow_up' as const,
    deadlineType,
    riskLevel: 'critical' as const,
  };
}

/** Görev, takvim kaydı ve hatırlatmalar mevcut görev adresinden tek istekle oluşur. Aynı kayıt varsa ikincisi açılmaz. */
export async function saveDeadline(request: Request, input: DeadlineTask): Promise<'saved' | 'exists'> {
  const task = deadlineTask(input);
  const list = await request('/api/dashboard/tasks', { cache: 'no-store' }).catch(() => undefined);
  if (!list?.ok) throw new Error('Mevcut görevler kontrol edilemedi. Kayıt yapılmadı; tekrar deneyin.');
  const { items = [] } = (await list.json()) as { items?: { caseId: string | null; title: string; dueAt?: string | null; when?: string }[] };
  if (items.some((item) => item.caseId === task.caseId && item.title === task.title && todayKey(item.dueAt || item.when || '') === input.result.due)) return 'exists';
  const response = await request('/api/dashboard/cases/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(task) }).catch(() => undefined);
  if (!response) throw new Error('Bağlantı kesildi. Kaydın oluşup oluşmadığını Görevler sayfasından kontrol edin.');
  if (!response.ok) throw new Error(((await response.json().catch(() => ({}))) as { error?: string }).error ?? 'Kayıt oluşturulamadı. Tekrar deneyin.');
  return 'saved';
}
