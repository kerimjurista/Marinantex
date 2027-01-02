import { cardName, personAbout, type Person } from '@/lib/site/team';
import { jobType } from '@/lib/site/extras';
import { facts, linkedinHref, longDate, mailHref, type SiteContent, type SitePost } from '@/lib/site/content';
import { designOf } from '@/lib/site/designs';
import { homePart, sitePage, words, type Lang } from '@/lib/site/words';
import { coverPictures } from './covers';
import { heading, OwnImage, Photo, Rich } from './parts';
import { postPath, Shell, type Look } from './posts-page';
import { PostList } from './site-view';

/** Ekipteki bir kişinin sayfası. Bilgileri kişinin kendisi yazıp onaylamıştır. */
export function PersonPage({ person, posts, ...look }: Look & { person: Person; posts: SitePost[] }) {
  const { lang } = look.content;
  const t = words(lang);
  const { card, photo } = person;
  const name = cardName(card, lang);
  const mail = mailHref(card.email);
  const linkedin = linkedinHref(card.linkedin);
  const role = lang === 'en' ? card.enRole : card.role;
  const about = personAbout(card, lang);
  // Türkçe yazılmış okul ve dil bilgisi İngilizce sayfada yer almaz.
  const rows = facts({ lang, bar: card.bar, registry: card.registry, start: card.start, school: lang === 'en' ? '' : card.school, languages: lang === 'en' ? '' : card.languages });
  return (
    <Shell {...look}>
      <article className="ls-person">
        <Photo src={photo} name={name} beside />
        <div>
          <h1 className="ls-title">{name}</h1>
          {role && <p className="ls-lead">{role}</p>}
          {about.length > 0 && <div className="ls-prose">{about.map((text, at) => <p key={at}>{text}</p>)}</div>}
          <dl className="ls-facts">
            {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
            {card.email && <div><dt>{t.email}</dt><dd>{mail ? <a href={mail}>{card.email}</a> : card.email}</dd></div>}
            {linkedin && <div><dt>LinkedIn</dt><dd><a href={linkedin} rel="nofollow noopener noreferrer">{linkedin.slice(12)}</a></dd></div>}
          </dl>
          <p className="ls-all"><a href={homePart('team', lang)}>{t.allTeam}</a></p>
        </div>
      </article>
      {posts.length > 0 && (
        <section className="ls-person-posts">
          <h2>{t.personPosts}</h2>
          <PostList posts={posts} design={designOf(look.design)} covers={coverPictures(posts)} postHref={postPath} even />
        </section>
      )}
    </Shell>
  );
}

export function CareerPage(look: Look) {
  const { lang, career, jobs, email, careerMail } = look.content;
  const t = words(lang);
  const address = careerMail || email;
  const mail = mailHref(address);
  return (
    <Shell {...look}>
      <h1 className="ls-title">{heading(look.content, 'career')}</h1>
      {career.length > 0 && <div className="ls-prose">{career.map((text, at) => <p key={at}>{text}</p>)}</div>}
      {jobs.length > 0 && (
        <section className="ls-jobs">
          <h2>{t.jobs}</h2>
          <ul>
            {jobs.map(({ title, type, place, text, until }, at) => (
              <li key={at}>
                <h3>{title}</h3>
                <p className="ls-meta">{[type && jobType(type, lang), place].filter(Boolean).map((part) => <span key={part}>{part}</span>)}{until && <span>{t.until}: <time dateTime={until}>{longDate(until, lang)}</time></span>}</p>
                {text && <Rich text={text} heading="h4" />}
              </li>
            ))}
          </ul>
        </section>
      )}
      {mail && <p className="ls-all">{t.applyTo}: <a href={mail}>{address}</a></p>}
    </Shell>
  );
}

/** Avukatın kendi eklediği sayfa. */
export const OwnPage = ({ page, ...look }: Look & { page: SiteContent['extras'][number] }) => (
  <Shell {...look}>
    <article className="ls-own">
      <h1 className="ls-title">{page.title}</h1>
      <OwnImage src={page.image} />
      <Rich text={page.text} heading="h2" />
    </article>
  </Shell>
);

const TEXT = {
  tr: {
    title: 'E-bülten', lead: 'Yeni yayınlar e-postanıza gelsin. Abonelik, e-postanıza gönderilen bağlantıyı onaylayınca başlar.', email: 'E-posta adresiniz', send: 'Abone ol', trap: 'Bu alanı boş bırakın', privacy: 'Gizlilik',
    sent: ['E-postanıza bakın', 'Bu adres henüz abone değilse onay bağlantısı gönderdik. Birkaç dakika içinde gelmezse istenmeyen e-posta klasörüne bakın.'],
    ask: ['Aboneliği onayla', 'E-bülten aboneliğiniz aşağıdaki düğmeye basınca başlar.', 'Onayla'],
    done: ['Aboneliğiniz başladı', 'Her bültendeki bağlantıyla istediğiniz an çıkabilirsiniz.'],
    old: ['Bağlantı geçersiz', 'Bu bağlantı daha önce kullanılmış veya süresi dolmuş olabilir. Yeniden abone olarak yeni bir bağlantı isteyebilirsiniz.'],
    leave: ['Abonelikten çık', 'Aşağıdaki düğmeye basınca size artık bülten gönderilmez.', 'Abonelikten çık'],
    left: ['Abonelikten çıktınız', 'Size artık bülten gönderilmeyecek.'],
    unknown: ['Bağlantı geçersiz', 'Bu bağlantıyla bir abonelik bulunamadı. Kaydınız zaten silinmiş olabilir.'],
    errors: { email: 'E-posta adresini kontrol edin.', consent: 'Abone olmak için onay kutusunu işaretleyin.', often: 'Çok sık denendi. Bir saat sonra yeniden deneyin.', full: 'Şu anda yeni abone alınamıyor.', down: 'Onay e-postası şu anda gönderilemedi. Biraz sonra yeniden deneyin.' },
    closed: 'E-bülten şu anda yeni aboneliğe kapalı.',
  },
  en: {
    title: 'Newsletter', lead: 'Receive new publications by email. The subscription starts when you confirm the link that we send to you.', email: 'Your email address', send: 'Subscribe', trap: 'Leave this field empty', privacy: 'Privacy',
    sent: ['Check your email', 'If this address is not subscribed yet, we have sent a confirmation link. If it does not arrive in a few minutes, look in your spam folder.'],
    ask: ['Confirm the subscription', 'Your subscription starts when you press the button below.', 'Confirm'],
    done: ['You are subscribed', 'You can leave at any time with the link in every newsletter.'],
    old: ['This link is not valid', 'It may have been used already or it may have expired. Subscribe again to receive a new link.'],
    leave: ['Leave the newsletter', 'When you press the button below, you will not receive the newsletter any more.', 'Leave'],
    left: ['You have left the newsletter', 'You will not receive it any more.'],
    unknown: ['This link is not valid', 'No subscription was found with this link. Your record may already be deleted.'],
    errors: { email: 'Check the email address.', consent: 'Tick the consent box to subscribe.', often: 'Too many attempts. Try again in an hour.', full: 'New subscriptions are not possible at the moment.', down: 'The confirmation email could not be sent. Try again shortly.' },
    closed: 'New subscriptions are closed at the moment.',
  },
} satisfies Record<Lang, unknown>;
export type FormError = keyof (typeof TEXT)['tr']['errors'];

/** Abonelik formu. Betik yoktur, form sitenin kendisine gönderilir. */
export function NewsletterPage({ consent, error, email = '', open, ...look }: Look & { consent: string; error?: FormError; email?: string; open: boolean }) {
  const { lang } = look.content;
  const t = TEXT[lang];
  return (
    <Shell {...look}>
      <h1 className="ls-title">{t.title}</h1>
      {!open ? <p>{t.closed}</p> : (
        <form className="ls-form" action={sitePage('newsletter', lang)} method="post">
          <p>{t.lead}</p>
          {error && <p className="wrong" id="bulten-hata" role="alert">{t.errors[error]}</p>}
          <label>{t.email}<input type="email" name="eposta" required maxLength={120} autoComplete="email" defaultValue={email} aria-invalid={error === 'email' || undefined} aria-describedby={error === 'email' ? 'bulten-hata' : undefined} /></label>
          <label className="trap" aria-hidden="true">{t.trap}<input type="text" name="web" tabIndex={-1} autoComplete="off" /></label>
          <label className="tick"><input type="checkbox" name="onay" value="evet" required /><span>{consent}</span></label>
          <p><a href={sitePage('privacy', lang)}>{t.privacy}</a></p>
          <button className="ls-btn" type="submit">{t.send}</button>
        </form>
      )}
    </Shell>
  );
}

export type Step = 'sent' | 'ask' | 'done' | 'old' | 'leave' | 'left' | 'unknown';
export const stepTitle = (step: Step, lang: Lang) => TEXT[lang][step][0];
const Told = ({ step, lang, code }: { step: Step; lang: Lang; code?: string }) => {
  const [title, text, action] = TEXT[lang][step] as [string, string, string?];
  return (
    <>
      <h1 className="ls-title">{title}</h1>
      <p>{text}</p>
      {/* E-posta tarayıcıları bağlantıları kendileri açar; işlem ancak düğmeye basılınca yapılır. */}
      {action && <form className="ls-form" action={`${sitePage(step === 'leave' ? 'leave' : 'confirm', lang)}?k=${code}`} method="post"><button className="ls-btn" type="submit">{action}</button></form>}
    </>
  );
};
export const NewsletterStep = ({ step, code, ...look }: Look & { step: Step; code?: string }) => <Shell {...look}><Told step={step} lang={look.content.lang} code={code} /></Shell>;
/** Çıkış sayfası sitenin kendisi kapansa da açılır, bu yüzden siteden hiçbir bilgi okumaz. */
export const LeavePage = ({ step, lang, code, style }: Pick<Look, 'style'> & { step: Step; lang: Lang; code?: string }) => (
  <div className="ls" lang={lang} style={style}><main className="ls-page ls-section"><Told step={step} lang={lang} code={code} /></main></div>
);
