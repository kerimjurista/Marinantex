import { contactConsent, MAX_MESSAGE, type ContactError } from '@/lib/site/contact';
import { phoneHref } from '@/lib/site/content';
import { sitePage, words, type Lang } from '@/lib/site/words';
import { Shell, type Look } from './posts-page';

const TEXT = {
  tr: {
    lead: 'Mesaj göndermek avukatlık ilişkisi kurmaz. Süreye bağlı bir işiniz varsa telefonla arayın. Kimlik numarası, sağlık bilgisi gibi hassas bilgileri yazmayın.',
    name: 'Adınız soyadınız', email: 'E-posta adresiniz', phone: 'Telefonunuz', reach: 'E-posta veya telefondan en az birini yazın.', message: 'Mesajınız', send: 'Mesajı gönder', trap: 'Bu alanı boş bırakın',
    sent: 'Mesajınız gönderildi', sentText: 'Mesajınız avukata iletildi. Yazdığınız iletişim bilgisinden dönüş yapılır.', call: 'Telefon',
    errors: { name: 'Adınızı ve soyadınızı yazın.', reach: 'E-posta veya telefondan en az birini yazın.', email: 'E-posta adresini kontrol edin.', phone: 'Telefon numarasını kontrol edin.', message: 'Mesajınızı en az 10, en çok 2.000 harfle yazın.', consent: 'Göndermek için onay kutusunu işaretleyin.', often: 'Şu anda yeni mesaj alınamıyor. Bir saat sonra yeniden deneyin veya telefonla arayın.' },
  },
  en: {
    lead: 'Sending a message does not create an attorney and client relationship. If your matter has a deadline, please call. Do not write sensitive information such as identity numbers or health details.',
    name: 'Your full name', email: 'Your email address', phone: 'Your phone number', reach: 'Give an email address or a phone number.', message: 'Your message', send: 'Send the message', trap: 'Leave this field empty',
    sent: 'Your message has been sent', sentText: 'The attorney has received your message and will reply using the contact details that you gave.', call: 'Phone',
    errors: { name: 'Write your full name.', reach: 'Give an email address or a phone number.', email: 'Check the email address.', phone: 'Check the phone number.', message: 'Write between 10 and 2,000 characters.', consent: 'Tick the consent box to send the message.', often: 'New messages cannot be received at the moment. Try again in an hour or call.' },
  },
} satisfies Record<Lang, unknown>;
export type ContactTyped = { name?: string; email?: string; phone?: string; message?: string };

/** Betik yoktur, form sitenin kendisine gönderilir. */
export function ContactPage({ lawyer, error, sent, typed = {}, ...look }: Look & { lawyer: string; error?: ContactError; sent?: boolean; typed?: ContactTyped }) {
  const { lang, phone } = look.content;
  const t = TEXT[lang];
  const wrong = (...fields: ContactError[]) => (error && fields.includes(error) ? { 'aria-invalid': true, 'aria-describedby': 'mesaj-hata' } : {});
  const call = phoneHref(phone);
  return (
    <Shell {...look}>
      <h1 className="ls-title">{sent ? t.sent : words(lang).write}</h1>
      {sent ? <p>{t.sentText}</p> : (
        <form className="ls-form" action={sitePage('contact', lang)} method="post">
          <p>{t.lead}{call && <> {t.call}: <a href={call}>{phone}</a></>}</p>
          {error && <p className="wrong" id="mesaj-hata" role="alert">{t.errors[error]}</p>}
          <label>{t.name}<input type="text" name="ad" required minLength={2} maxLength={90} autoComplete="name" defaultValue={typed.name} {...wrong('name')} /></label>
          <label>{t.email}<input type="email" name="eposta" maxLength={120} autoComplete="email" defaultValue={typed.email} {...wrong('email', 'reach')} /></label>
          <label>{t.phone}<input type="tel" name="telefon" maxLength={30} autoComplete="tel" defaultValue={typed.phone} {...wrong('phone', 'reach')} /><small>{t.reach}</small></label>
          <label>{t.message}<textarea name="mesaj" required minLength={10} maxLength={MAX_MESSAGE} rows={7} defaultValue={typed.message} {...wrong('message')} /></label>
          <label className="trap" aria-hidden="true">{t.trap}<input type="text" name="web" tabIndex={-1} autoComplete="off" /></label>
          <label className="tick"><input type="checkbox" name="onay" value="evet" required {...wrong('consent')} /><span>{contactConsent(lawyer, lang)}</span></label>
          <p><a href={sitePage('privacy', lang)}>{words(lang).privacy}</a></p>
          <button className="ls-btn" type="submit">{t.send}</button>
        </form>
      )}
    </Shell>
  );
}
