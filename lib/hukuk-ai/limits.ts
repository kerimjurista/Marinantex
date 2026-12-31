/** Üyenin günlük Noblerai soru hakkı. Daha düşük yönetim sınırları korunur. */
export const DAILY_QUESTIONS = 10;
/** Üyenin UDF Editörü'nde günlük düzeltme hakkı; soru hakkından ayrı sayılır. */
export const DAILY_EDITS = 15;
export const PRO_QUESTIONS = 100;
export const PRO_EDITS = 60;

/** Yönetici sınırı ücretsiz hakkın altına indirdiyse (yoğunluk, kesinti) Pro için de o geçerlidir. */
export function questionLimit(configured: number, pro = false) {
  return configured < DAILY_QUESTIONS ? configured : pro ? PRO_QUESTIONS : DAILY_QUESTIONS;
}
export const editLimit = (pro: boolean) => (pro ? PRO_EDITS : DAILY_EDITS);

/** Üyenin dakikada gönderebileceği istek. Google'ın dakikalık sınırı bütün siteye ortaktır. */
export const MINUTE_REQUESTS = 6;
/** Sınır mesajı tek biçimdedir; sohbette sayı her saniye azalır. */
export const waitMessage = (seconds: number) => (seconds > 0 ? `${seconds} saniye sonra tekrar sorabilirsiniz.` : 'Şimdi tekrar sorabilirsiniz.');
