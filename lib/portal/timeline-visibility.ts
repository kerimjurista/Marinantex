import { detectHearingScheduledAt } from '@/lib/portal/hearing-calendar';

/**
 * Müvekkile açık zaman çizelgesi kayıtları. Elle eklenen kayıtlar işaret taşımadığı için
 * yalnızca tanınan türler geçer; görevler, iç notlar ve büro işlemleri büroda kalır.
 * Açık notlar `case_updates` kaydından, mesajlar Mesajlar sayfasından okunur; burada yinelenmez.
 * Belge kayıtlarında ayrıca belgenin kendi görünürlüğüne bakılmalıdır.
 */
export function isTimelineEventForClient(event: { event_type: string; metadata: unknown }): boolean {
  const data = (event.metadata ?? {}) as Record<string, unknown>;
  if (data.taskId || data.messageId || data.noteId || data.isPublicToClient === false) return false;
  if (data.documentId) return event.event_type === 'document_upload';
  return Boolean(data.isPublicToClient === true || data.status || detectHearingScheduledAt(data));
}
