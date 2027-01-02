import type { ReactNode } from 'react';
import type { Design, Section } from '@/lib/site/designs';
import { homePart, sitePage, typeLabel, words } from '@/lib/site/words';
import { arrange, blocks, extraKey } from '@/lib/site/extras';
import { barLine, facts, hasCareer, partName, initials, linkedinHref, longDate, mailHref, mapHref, newestFirst, phoneHref, whatsappHref, type SiteContent, type SitePost } from '@/lib/site/content';
import { Pic, type Picture } from './premium';

export type SiteProps = {
  content: SiteContent;
  design: Design;
  /** Aynı sayfada birden çok site gösterilirse bağlantı hedefleri karışmasın diye her birine ayrı ön ek verilir. */
  prefix: string;
  postHref: (post: SitePost) => string;
  allPosts?: string;
  /** Öteki dildeki sayfa. */
  alternate?: string;
  covers: ReadonlyMap<string, Picture>;
};
/** Ana sayfada gösterilen yazı sayısı; gerisi yayınlar sayfasındadır. */
export const HOME_POSTS = 6;

/** Girişin kendisinde duran bölümler. Menü bağlantısı girişteki yere gider, bölüm aşağıda yinelenmez. */
export const IN_HERO: Partial<Record<string, readonly Section[]>> = {
  paraf: ['about'], satir: ['about'], derkenar: ['about'], liste: ['areas'], atlas: ['areas'], merdiven: ['areas'], ortak: ['team'],
  manset: ['posts'], arsiv: ['posts'], ekran: ['posts'],
};

export const has = (content: SiteContent, section: Section) =>
  section === 'about' ? content.about.length > 0 || facts(content).length > 0 : content[section].length > 0;
export const heading = partName;
/** Sayfanın öteki dildeki eşine giden bağlantı; 42 tasarımın hepsinde sayfanın en üstünde durur. */
export const LangLink = ({ content, href }: { content: Pick<SiteContent, 'lang'>; href?: string }) => {
  const other = content.lang === 'en' ? 'tr' : 'en';
  return href ? <nav className="ls-lang" aria-label={content.lang === 'en' ? 'Language' : 'Dil'}><a href={href} lang={other} hrefLang={other}>{other === 'en' ? 'English' : 'Türkçe'}</a></nav> : null;
};

export type MenuLink = { key: string; href: string; label: string; away?: boolean };
/** Menüden çıkarılanlar elenir, avukatın verdiği sıra uygulanır. */
const ordered = ({ order, quiet }: SiteContent, items: MenuLink[]) => arrange(items.filter(({ key }) => !quiet.includes(key)), ({ key }) => key, order);
const extraLink = ({ id, kind, slug, title, href }: SiteContent['extras'][number], lang: SiteContent['lang'], prefix: string): MenuLink =>
  ({ key: extraKey(id), label: title, ...(kind === 'baglanti' ? { href, away: true } : { href: kind === 'sayfa' ? sitePage('page', lang, slug) : `#${prefix}${extraKey(id)}` }) });

export function menu({ content, design, prefix, allPosts }: Pick<SiteProps, 'content' | 'design' | 'prefix' | 'allPosts'>): MenuLink[] {
  const all: Section[] = ['about', 'areas', 'posts', 'team'];
  const shown = all.filter((section) => has(content, section) && (design.order.includes(section) || IN_HERO[design.key]?.includes(section)));
  return ordered(content, [
    ...shown.map((section) => ({ key: section, href: section === 'posts' && allPosts ? allPosts : `#${prefix}${section}`, label: heading(content, section) })),
    ...content.extras.map((extra) => extraLink(extra, content.lang, prefix)),
    ...(hasCareer(content) ? [{ key: 'career', href: sitePage('career', content.lang), label: heading(content, 'career') }] : []),
    ...(contactRows(content).length ? [{ key: 'contact', href: `#${prefix}contact`, label: heading(content, 'contact') }] : []),
  ]);
}
/** Ana sayfa dışındaki sayfaların menüsü: yalnız ayrı sayfalar, bağlantılar ve iletişim. */
export const innerMenu = (content: SiteContent, hasPosts: boolean): MenuLink[] => [
  { key: 'home', href: sitePage('home', content.lang), label: words(content.lang).home },
  ...ordered(content, [
    ...(hasPosts ? [{ key: 'posts', href: sitePage('posts', content.lang), label: heading(content, 'posts') }] : []),
    ...content.extras.filter(({ kind }) => kind !== 'bolum').map((extra) => extraLink(extra, content.lang, '')),
    ...(hasCareer(content) ? [{ key: 'career', href: sitePage('career', content.lang), label: heading(content, 'career') }] : []),
    ...(contactRows(content).length ? [{ key: 'contact', href: homePart('contact', content.lang), label: heading(content, 'contact') }] : []),
  ]),
];
export const MenuLinks = ({ items }: { items: readonly MenuLink[] }) => items.map(({ key, href, label, away }) => <a key={key} href={href} {...(away && { rel: 'nofollow noopener noreferrer' })}>{label}</a>);

export const Links = (props: SiteProps) => {
  const items = menu(props);
  return items.length ? <nav className="ls-links" aria-label={words(props.content.lang).siteMenu}><MenuLinks items={items} /></nav> : null;
};

/** Avukatın yazdığı düz metin: ara başlık, madde ve paragraf. */
export const Rich = ({ text, heading: Heading = 'h3' }: { text: string; heading?: 'h2' | 'h3' | 'h4' }) => (
  <div className="ls-prose ls-rich">
    {blocks(text).map((block, at) => (block.kind === 'h' ? <Heading key={at}>{block.text}</Heading> : block.kind === 'ul' ? <ul key={at}>{block.items.map((item, n) => <li key={n}>{item}</li>)}</ul> : <p key={at}>{block.text}</p>))}
  </div>
);
/** Sayfa ve bölümdeki geniş fotoğraf. */
export const OwnImage = ({ src }: { src: string | null }) =>
  // eslint-disable-next-line @next/next/no-img-element -- resim zaten küçültülmüş olarak kendi alanımızdan gelir
  src ? <img className="ls-own-image" src={src} alt="" loading="lazy" decoding="async" /> : null;

export const Place = ({ content }: { content: SiteContent }) => {
  const rows = [barLine(content), content.city].filter(Boolean);
  return rows.length ? <p className="ls-place">{rows.map((row) => <span key={row}>{row}</span>)}</p> : null;
};
export const Go = ({ content, prefix }: SiteProps) => (contactRows(content).length ? <a className="ls-btn" href={`#${prefix}contact`}>{words(content.lang).contactGo}</a> : null);

/** Fotoğraf yoksa baş harfler durur; siteye hiçbir zaman başka birinin yüzü konmaz. */
export const Photo = ({ src, name, className = '', beside = false }: { src: string | null; name: string; className?: string; beside?: boolean }) =>
  src
    // eslint-disable-next-line @next/next/no-img-element -- resim zaten küçültülmüş olarak kendi alanımızdan gelir
    ? <img className={`ls-photo ${className}`} src={src} alt={beside ? '' : name} loading="lazy" decoding="async" />
    : <span className={`ls-photo ls-mono ${className}`} aria-hidden="true"><span>{initials(name)}</span></span>;

export const Facts = ({ content }: { content: SiteContent }) => {
  const rows = facts(content);
  return rows.length ? <dl className="ls-facts">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> : null;
};

export function contactRows(content: SiteContent, withPhone = true): [string, ReactNode][] {
  const { phone, email, kep, address, linkedin, whatsapp } = content;
  const t = words(content.lang);
  const profile = linkedinHref(linkedin);
  const chat = whatsappHref(whatsapp);
  const map = mapHref(content);
  const link = (href: string | null, text: string) => (href ? <a href={href}>{text}</a> : text);
  return ([
    withPhone && phone && [t.phone, link(phoneHref(phone), phone)],
    chat && ['WhatsApp', <a key="whatsapp" href={chat} rel="nofollow noopener noreferrer">{whatsapp}</a>],
    email && [t.email, link(mailHref(email), email)],
    kep && ['KEP', kep],
    address && [t.address, <span key="address">{address}{map && <> <a className="ls-map" href={map} rel="nofollow noopener noreferrer">{t.map}</a></>}</span>],
    profile && ['LinkedIn', <a key="linkedin" href={profile} rel="nofollow noopener noreferrer">{profile.slice(12)}</a>],
  ] as ([string, ReactNode] | '')[]).filter((row): row is [string, ReactNode] => Boolean(row));
}
export const ContactRows = ({ content, withPhone }: { content: SiteContent; withPhone?: boolean }) => {
  const rows = contactRows(content, withPhone);
  return rows.length ? <dl className="ls-facts">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> : null;
};

export const Meta = ({ post }: { post: SitePost }) => <p className="ls-meta"><b>{typeLabel(post.type, post.lang)}</b> <time dateTime={post.date}>{longDate(post.date, post.lang)}</time></p>;
export const homePosts = (content: SiteContent) => newestFirst(content.posts).slice(0, HOME_POSTS);
export const Cover = ({ post, covers }: { post: SitePost } & Pick<SiteProps, 'covers'>) => (
  <span className="ls-cover">
    {/* eslint-disable-next-line @next/next/no-img-element -- kapak zaten küçültülmüş olarak kendi alanımızdan gelir */}
    {post.cover ? <img src={post.cover} alt="" loading="lazy" decoding="async" /> : <Pic name={covers.get(post.id) ?? 'desk'} sizes="(max-width: 760px) 60vw, 33vw" />}
    {post.type === 'Video' && <svg className="ls-play" viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="38" fill="#fff" /><path d="M32 24v32l26-16z" fill="#14161a" /></svg>}
  </span>
);
