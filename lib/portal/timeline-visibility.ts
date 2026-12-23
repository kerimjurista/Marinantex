import { detectHearingScheduledAt } from '@/lib/portal/hearing-calendar';

/**
 * Müvekkile açık zaman çizelgesi kayıtları. Elle eklenen kayıtlar işaret taşımadığı için
 * yalnızca tanınan türler geçer; görevler, iç notlar ve büro işlemleri büroda kalır.
 * Belge kayıtlarında ayrıca belgenin kendi görünürlüğüne bakılmalıdır.
 */
export function isTimelineEventForClient(metadata: unknown): boolean {
  const data = (metadata ?? {}) as Record<string, unknown>;
  if (data.taskId || data.isPublicToClient === false) return false;
  return Boolean(
    data.isPublicToClient === true ||
      data.documentId ||
      data.messageId ||
      data.status ||
      detectHearingScheduledAt(data),
  );
}
