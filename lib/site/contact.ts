import { phoneHref } from './content';
import { readEmail } from './newsletter';
import type { Lang } from './words';

export const MAX_MESSAGE = 2000;
/** Mesaj bu kadar gün sonra kendiliğinden silinir. Gizlilik sayfası ve Mesajlar ekranı aynı süreyi yazar. */
export const MESSAGE_DAYS = 365;
export type SiteMessage = { id: string; name: string; email: string | null; phone: string | null; message: string; at: string; read: boolean };
export type ContactError = 'name' | 'reach' | 'email' | 'phone' | 'message' | 'consent' | 'often';
export type ContactInput = { name: string; email: string | null; phone: string | null; message: string };

const line = (value: unknown) => String(value ?? '').replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim();
export function readContact(form: FormData): ContactInput | Exclude<ContactError, 'often'> {
  const name = line(form.get('ad'));
  if (name.length < 2 || name.length > 90) return 'name';
  const [mail, phone] = [line(form.get('eposta')), line(form.get('telefon'))];
  if (!mail && !phone) return 'reach';
  const email = mail ? readEmail(mail) : null;
  if (mail && !email) return 'email';
  if (phone && (phone.length > 30 || !phoneHref(phone))) return 'phone';
  const message = String(form.get('mesaj') ?? '').replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n]/gu, ' ').trim();
  if (message.length < 10 || message.length > MAX_MESSAGE) return 'message';
  return form.get('onay') === 'evet' ? { name, email, phone: phone || null, message } : 'consent';
}
export const contactConsent = (lawyer: string, lang: Lang) =>
  lang === 'en'
    ? `I agree that ${lawyer} processes the information in this form to answer my message and that it is stored on servers outside Türkiye.`
    : `Bu formdaki bilgilerimin ${lawyer} tarafından mesajımı yanıtlamak için işlenmesini ve yurt dışındaki sunucularda saklanmasını kabul ediyorum.`;
