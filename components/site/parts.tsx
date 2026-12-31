import type { ReactNode } from 'react';
import type { Colors, Design, Section } from '@/lib/site/designs';
import { barLine, facts, initials, longDate, mailHref, newestFirst, phoneHref, type SiteContent, type SitePost } from '@/lib/site/content';
import { Art, type SceneName } from './art';

export type SiteProps = {
  content: SiteContent;
  design: Design;
  colors: Colors;
  /** Aynı sayfada birden çok site gösterilirse bağlantı hedefleri karışmasın diye her birine ayrı ön ek verilir. */
  prefix: string;
  postHref: (post: SitePost) => string;
  allPosts?: string;
  covers: ReadonlyMap<string, SceneName>;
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
export const heading = (content: SiteContent, section: Section) =>
  ({ about: content.kind === 'buro' ? 'Hakkımızda' : 'Hakkımda', areas: 'Faaliyet alanları', posts: 'Yayınlar', team: content.kind === 'buro' ? 'Ekibimiz' : 'Ekip' })[section];

export function menu({ content, design, prefix, allPosts }: Pick<SiteProps, 'content' | 'design' | 'prefix' | 'allPosts'>): { href: string; label: string }[] {
  const all: Section[] = ['about', 'areas', 'posts', 'team'];
  const shown = all.filter((section) => has(content, section) && (design.order.includes(section) || IN_HERO[design.key]?.includes(section)));
  return [...shown.map((section) => ({ href: section === 'posts' && allPosts ? allPosts : `#${prefix}${section}`, label: heading(content, section) })), ...(contactRows(content).length ? [{ href: `#${prefix}contact`, label: 'İletişim' }] : [])];
}

export const Links = (props: SiteProps) => {
  const items = menu(props);
  return items.length ? <nav className="ls-links" aria-label="Site menüsü">{items.map(({ href, label }) => <a key={href} href={href}>{label}</a>)}</nav> : null;
};

export const Place = ({ content }: { content: SiteContent }) => {
  const rows = [barLine(content), content.city].filter(Boolean);
  return rows.length ? <p className="ls-place">{rows.map((row) => <span key={row}>{row}</span>)}</p> : null;
};
export const Go = ({ content, prefix }: SiteProps) => (contactRows(content).length ? <a className="ls-btn" href={`#${prefix}contact`}>İletişim bilgileri</a> : null);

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
  const { phone, email, kep, address } = content;
  const link = (href: string | null, text: string) => (href ? <a href={href}>{text}</a> : text);
  return ([
    withPhone && phone && ['Telefon', link(phoneHref(phone), phone)],
    email && ['E-posta', link(mailHref(email), email)],
    kep && ['KEP', kep],
    address && ['Adres', address],
  ] as ([string, ReactNode] | '')[]).filter((row): row is [string, ReactNode] => Boolean(row));
}
export const ContactRows = ({ content, withPhone }: { content: SiteContent; withPhone?: boolean }) => {
  const rows = contactRows(content, withPhone);
  return rows.length ? <dl className="ls-facts">{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> : null;
};

export const Meta = ({ post }: { post: SitePost }) => <p className="ls-meta"><b>{post.type}</b> <time dateTime={post.date}>{longDate(post.date)}</time></p>;
export const homePosts = (content: SiteContent) => newestFirst(content.posts).slice(0, HOME_POSTS);
export const Cover = ({ post, colors, covers }: { post: SitePost } & Pick<SiteProps, 'colors' | 'covers'>) => (
  <span className="ls-cover">
    {/* eslint-disable-next-line @next/next/no-img-element -- kapak zaten küçültülmüş olarak kendi alanımızdan gelir */}
    {post.cover ? <img src={post.cover} alt="" loading="lazy" decoding="async" /> : <Art scene={covers.get(post.id) ?? 'desk'} colors={colors} />}
    {post.type === 'Video' && <svg className="ls-play" viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="38" fill="#fff" /><path d="M32 24v32l26-16z" fill="#14161a" /></svg>}
  </span>
);
