import type { Mail } from './newsletter';

/** E-posta gönderim hizmeti (Resend). Anahtar ve gönderen adres tanımlı değilse e-bülten hiçbir yerde açılmaz. */
const settings = () => {
  const key = process.env.SITE_MAIL_KEY?.trim();
  const from = process.env.SITE_MAIL_FROM?.trim();
  return key && from && /^[^\s@<>]+@[^\s@<>]+$/.test(from) ? { key, from, api: process.env.SITE_MAIL_API?.trim() || 'https://api.resend.com' } : null;
};
export const mailOpen = () => settings() !== null;

/** Ad alanı satır sonu veya adres ayıracı taşıyamaz. */
const label = (name: string) => `"${name.replace(/[\r\n"\\<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90)}"`;
export type SendResult = 'ok' | 'limit' | 'refused' | 'down';

/** En çok 100 e-posta. `key` aynı kaldıkça hizmet aynı isteği bir gün boyunca ikinci kez göndermez. */
export async function sendMails(mails: Mail[], { sender, replyTo, key }: { sender: string; replyTo?: string | null; key: string }): Promise<SendResult> {
  const mail = settings();
  if (!mail) return 'refused';
  try {
    const response = await fetch(`${mail.api}/emails/batch`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${mail.key}`, 'Content-Type': 'application/json', 'Idempotency-Key': key },
      body: JSON.stringify(mails.map(({ to, subject, html, text, leave }) => ({
        from: `${label(sender)} <${mail.from}>`, to: [to], subject, html, text, ...(replyTo ? { reply_to: replyTo } : {}),
        // Gmail ve Outlook'un kendi "abonelikten çık" düğmesi.
        ...(leave ? { headers: { 'List-Unsubscribe': `<${leave}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } } : {}),
      }))),
      signal: AbortSignal.timeout(20_000),
    });
    if (response.ok) return 'ok';
    const code = ((await response.json().catch(() => null)) as { name?: string } | null)?.name ?? '';
    // Aynı anahtarla farklı içerik: bu grup daha önce gönderilmiş, arada biri abonelikten çıkmış.
    if (response.status === 409) return code === 'invalid_idempotent_request' ? 'ok' : 'down';
    console.error('site_mail_failed', response.status, code);
    // Yalnız içeriği reddedilen grup hatalı sayılır; anahtar veya alan adı sorunu düzelince gönderim sürer.
    return response.status === 429 ? 'limit' : response.status === 400 || response.status === 422 ? 'refused' : 'down';
  } catch {
    return 'down';
  }
}
