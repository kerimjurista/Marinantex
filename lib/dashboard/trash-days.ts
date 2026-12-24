/** Silinen belge bu kadar gün çöp kutusunda bekler, sonra depodan ve veritabanından kalıcı olarak silinir. */
export const TRASH_DAYS = 15;
const DAY = 86_400_000;

export const trashCutoff = (now = Date.now()) => new Date(now - TRASH_DAYS * DAY).toISOString();

/** Son gün "1 gün" görünür; süre dolunca 0 olur. */
export function daysLeft(deletedAt: string, now = Date.now()) {
  return Math.max(0, Math.ceil((Date.parse(deletedAt) + TRASH_DAYS * DAY - now) / DAY));
}
