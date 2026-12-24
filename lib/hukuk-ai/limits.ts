/** Üyenin günlük Noblerai soru hakkı. Daha düşük yönetim sınırları korunur. */
export const DAILY_QUESTIONS = 10;
/** Üyenin UDF Editörü'nde günlük düzeltme hakkı; soru hakkından ayrı sayılır. */
export const DAILY_EDITS = 15;

export function questionLimit(configured: number) {
  return Math.min(DAILY_QUESTIONS, configured);
}
