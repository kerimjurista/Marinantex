import { MAX_REPORT, REASONS, type ReportError } from '@/lib/site/report';
import { sitePage, words, type Lang } from '@/lib/site/words';
import { Shell, type Look } from './posts-page';

const TEXT = {
  tr: {
    lead: 'Bu sitedeki bir içerikten şikâyetçiyseniz Lexlieu’ye bildirin. Bildiriminizi site sahibi görmez.', reason: 'Neden', pick: 'Seçin', message: 'Açıklama', hint: 'Hangi sayfada, hangi içerik olduğunu yazın.',
    email: 'E-posta adresiniz (isteğe bağlı)', emailHint: 'Yazarsanız size yalnız bu bildirim için dönülür.', send: 'Bildir', trap: 'Bu alanı boş bırakın',
    sent: 'Bildiriminiz alındı', sentText: 'İçerik incelenir. Hukuka aykırıysa site kapatılır.',
    errors: { reason: 'Bir neden seçin.', message: 'Açıklamayı en az 10, en çok 2.000 harfle yazın.', email: 'E-posta adresini kontrol edin.', often: 'Çok sık bildirim gönderildi. Bir saat sonra yeniden deneyin.' },
  },
  en: {
    lead: 'If you have a complaint about content on this site, report it to Lexlieu. The site owner does not see your report.', reason: 'Reason', pick: 'Choose', message: 'Description', hint: 'Say which page and which content you mean.',
    email: 'Your email address (optional)', emailHint: 'We will use it only to reply about this report.', send: 'Report', trap: 'Leave this field empty',
    sent: 'We have received your report', sentText: 'The content will be reviewed. If it is unlawful, the site will be closed.',
    errors: { reason: 'Choose a reason.', message: 'Write between 10 and 2,000 characters.', email: 'Check the email address.', often: 'Too many reports. Try again in an hour.' },
  },
} satisfies Record<Lang, unknown>;

/** Betik yoktur, form sitenin kendisine gönderilir. */
export function ReportPage({ error, sent, typed = {}, ...look }: Look & { error?: ReportError; sent?: boolean; typed?: { reason?: string; message?: string; email?: string } }) {
  const { lang } = look.content;
  const t = TEXT[lang];
  const wrong = (field: ReportError) => (error === field ? { 'aria-invalid': true, 'aria-describedby': 'bildir-hata' } : {});
  return (
    <Shell {...look}>
      <h1 className="ls-title">{sent ? t.sent : words(lang).report}</h1>
      {sent ? <p>{t.sentText}</p> : (
        <form className="ls-form" action={sitePage('report', lang)} method="post">
          <p>{t.lead}</p>
          {error && <p className="wrong" id="bildir-hata" role="alert">{t.errors[error]}</p>}
          <label>{t.reason}
            <select name="neden" required defaultValue={typed.reason ?? ''} {...wrong('reason')}>
              <option value="" disabled>{t.pick}</option>
              {Object.entries(REASONS).map(([key, label]) => <option key={key} value={key}>{label[lang]}</option>)}
            </select>
          </label>
          <label>{t.message}<textarea name="aciklama" required minLength={10} maxLength={MAX_REPORT} rows={6} defaultValue={typed.message} {...wrong('message')} /><small>{t.hint}</small></label>
          <label>{t.email}<input type="email" name="eposta" maxLength={120} autoComplete="email" defaultValue={typed.email} {...wrong('email')} /><small>{t.emailHint}</small></label>
          <label className="trap" aria-hidden="true">{t.trap}<input type="text" name="web" tabIndex={-1} autoComplete="off" /></label>
          <p><a href={sitePage('privacy', lang)}>{words(lang).privacy}</a></p>
          <button className="ls-btn" type="submit">{t.send}</button>
        </form>
      )}
    </Shell>
  );
}
