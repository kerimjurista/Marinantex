import { z } from 'zod';
import { siteUrl } from './address';
import { barLine, fullName, longDate, mailHref, type SiteContent, type SitePost } from './content';
import { sitePage, typeLabel, type Lang } from './words';

/** Bir sitenin en çok abonesi. Veritabanı tek okumada en çok bin satır verir; sınır o yüzden de burada durur. */
export const MAX_SUBSCRIBERS = 1000;
export const BATCH = 100;
export const MAX_MAIL_POSTS = 10;
/** Onaylanmayan istek ve ayrılanın onay kaydı bu kadar gün sonra silinir. Gizlilik sayfası aynı süreleri yazar. */
export const PENDING_DAYS = 7;
export const PROOF_DAYS = 3 * 365 + 1;

const clean = (value: string) => value.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n]/gu, '').trim();
export const mailingSchema = z.object({
  lang: z.enum(['tr', 'en']).default('tr'),
  subject: z.string().max(150).transform((value) => clean(value).replace(/\s+/g, ' ')),
  intro: z.string().max(2000).transform(clean).default(''),
  posts: z.array(z.string().regex(/^[a-z0-9-]{1,90}$/)).max(MAX_MAIL_POSTS).default([]),
});
export type MailingInput = z.infer<typeof mailingSchema>;
export function mailingProblem({ subject, intro, posts }: MailingInput): string | null {
  if (subject.length < 3) return 'Bültene bir konu yazın.';
  return !posts.length && !intro ? 'En az bir yazı seçin veya kısa bir metin yazın.' : null;
}

/** Yaygın yazım kabul edilir; büyük küçük harf aynı adresi iki kez kaydettirmez. */
export function readEmail(value: unknown): string | null {
  const email = String(value ?? '').normalize('NFC').trim().toLowerCase();
  return email.length >= 6 && email.length <= 120 && /^[\x21-\x7e]+$/.test(email) && mailHref(email) ? email : null;
}
export const consentText = (sender: string, lang: Lang) =>
  lang === 'en'
    ? `I agree that ${sender} processes my email address to send me the newsletter and that it is sent through a service with servers outside Türkiye. I can leave at any time.`
    : `${sender} tarafından bana e-bülten gönderilmesini, e-posta adresimin bu amaçla işlenmesini ve yurt dışında sunucusu olan bir gönderim hizmetiyle iletilmesini kabul ediyorum. İstediğim an çıkabilirim.`;

export type Mail = { to: string; subject: string; html: string; text: string; leave?: string };
const escape = (text: string) => text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
const LINK = 'color:#1a4e8a';
const page = (lang: Lang, inner: string) =>
  `<!DOCTYPE html><html lang="${lang}"><body style="margin:0;background:#f4f4f2"><div style="max-width:600px;margin:0 auto;padding:32px 24px;background:#ffffff;color:#1c1c1c;font:16px/1.6 Arial,Helvetica,sans-serif">${inner}</div></body></html>`;

/** Yalnız onay bağlantısı taşır. Adresi başkası yazmış olabilir, bu yüzden tanıtım içermez. */
export function confirmMail({ to, sender, url, lang, confirm }: { to: string; sender: string; url: string; lang: Lang; confirm: string }): Mail {
  const link = `${url}${sitePage('confirm', lang)}?k=${confirm}`;
  const [subject, first, action, last] = lang === 'en'
    ? ['Confirm your newsletter subscription', `This email address was entered on ${url.slice(8)} for the newsletter of ${sender}. The subscription starts only if you confirm it.`, 'Confirm the subscription', 'If you did not ask for this, ignore this email. Nothing will be sent and the request is deleted after seven days.']
    : ['E-bülten aboneliğinizi onaylayın', `Bu e-posta adresi, ${url.slice(8)} sitesinde ${sender} e-bültenine abonelik için yazıldı. Abonelik ancak siz onaylarsanız başlar.`, 'Aboneliği onayla', 'Bunu siz istemediyseniz e-postayı dikkate almayın. Size bülten gönderilmez, istek yedi gün sonra silinir.'];
  return {
    to, subject,
    html: page(lang, `<p>${escape(first)}</p><p><a href="${link}" style="${LINK};font-weight:bold">${action}</a></p><p>${last}</p>`),
    text: `${first}\n\n${action}: ${link}\n\n${last}\n`,
  };
}

/** Gönderim anındaki içerik; sonradan değişen yazı veya site, yarım kalan gönderimi değiştirmez. */
export const mailingContentSchema = z.object({
  /** `url`: okurun gördüğü adres. `address`: lexlieu.com altındaki ad; çıkış bağlantısı hep oradadır, av.tr adresi kapansa da çalışır. */
  url: z.string(), address: z.string(), sender: z.string(), from: z.string(), signature: z.array(z.string()), replyTo: z.string().nullable(), intro: z.string(),
  posts: z.array(z.object({ type: z.string(), title: z.string(), summary: z.string(), date: z.string(), link: z.string() })),
});
export type MailingContent = z.infer<typeof mailingContentSchema>;
export function mailingContent(site: SiteContent, sender: string, { url, address }: { url: string; address: string }, intro: string, posts: readonly SitePost[]): MailingContent {
  return {
    url, address, sender, from: fullName(site), intro,
    signature: [fullName(site), ...(sender === fullName(site) ? [] : [sender]), barLine(site), site.address, site.phone, site.email].filter(Boolean),
    replyTo: mailHref(site.email) ? site.email : null,
    posts: posts.map((post) => ({ type: typeLabel(post.type, site.lang), title: post.title, summary: post.summary, date: longDate(post.date, site.lang), link: url + sitePage('posts', post.lang, post.id) })),
  };
}
export function newsletterMail(content: MailingContent, { to, subject, lang, token }: { to: string; subject: string; lang: Lang; token: string }): Mail {
  const site = content.url;
  const leave = `${siteUrl(content.address)}${sitePage('leave', lang)}?k=${token}`;
  const [why, action] = lang === 'en'
    ? [`You receive this email because you subscribed at ${site.slice(8)}.`, 'Leave the newsletter']
    : [`Bu bilgilendirme e-postasını ${site.slice(8)} adresinden abone olduğunuz için aldınız.`, 'Abonelikten çık'];
  const intro = content.intro.split(/\n+/).map((part) => part.trim()).filter(Boolean);
  return {
    to, subject, leave,
    html: page(lang, `<p style="margin:0 0 24px;font-weight:bold">${escape(content.from)}</p>` + intro.map((part) => `<p>${escape(part)}</p>`).join('') +
      content.posts.map((post) => `<div style="margin:28px 0"><p style="margin:0;color:#5a5a5a;font-size:14px">${escape(post.type)}, ${escape(post.date)}</p><p style="margin:4px 0;font-size:20px;line-height:1.3"><a href="${escape(post.link)}" style="${LINK}">${escape(post.title)}</a></p>${post.summary ? `<p style="margin:0">${escape(post.summary)}</p>` : ''}</div>`).join('') +
      `<div style="margin-top:36px;padding-top:16px;border-top:1px solid #d8d8d4;color:#5a5a5a;font-size:13px"><p style="margin:0">${content.signature.map(escape).join('<br>')}</p><p>${escape(why)} <a href="${leave}" style="${LINK}">${action}</a></p></div>`),
    text: [content.from, ...intro, ...content.posts.map((post) => [`${post.type}, ${post.date}`, post.title, post.summary, post.link].filter(Boolean).join('\n')), content.signature.join('\n'), `${why}\n${action}: ${leave}`].join('\n\n') + '\n',
  };
}

/** Ekrandaki gönderim satırı. */
export type Mailing = { id: string; subject: string; at: string; done: boolean; total: number; sent: number; failed: number };
export type NewsletterData = {
  /** Gönderim hizmeti kurulu. */
  ready: boolean;
  open: boolean;
  subscribers: { id: string; email: string; lang: Lang; at: string }[];
  pending: number;
  mailings: Mailing[];
  /** Her dilde günde tek bülten: sonraki gönderimin en erken zamanı. */
  next: Record<Lang, string | null>;
  mail: string;
};
