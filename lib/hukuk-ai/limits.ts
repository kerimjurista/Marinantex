/** Üyenin günlük Noblerai soru hakkı. Daha düşük yönetim sınırları korunur. */
export const DAILY_QUESTIONS = 10;
/** Üyenin UDF Editörü'nde günlük düzeltme hakkı; soru hakkından ayrı sayılır. */
export const DAILY_EDITS = 15;

export function questionLimit(configured: number) {
  return Math.min(DAILY_QUESTIONS, configured);
}

/** Üyenin dakikada gönderebileceği istek. Google'ın dakikalık sınırı bütün siteye ortaktır. */
export const MINUTE_REQUESTS = 6;
/** Sınır mesajı tek biçimdedir; sohbette sayı her saniye azalır. */
export const waitMessage = (seconds: number) => (seconds > 0 ? `${seconds} saniye sonra tekrar sorabilirsiniz.` : 'Şimdi tekrar sorabilirsiniz.');
