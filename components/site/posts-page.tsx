import type { CSSProperties, ReactNode } from 'react';
import { barLine, fullName, longDate, POST_TYPES, type SiteContent, type SitePost } from '@/lib/site/content';
import { homePart, sitePage, typeLabel, words } from '@/lib/site/words';
import { colors, designOf, PALETTES } from '@/lib/site/designs';
import { PAGE_SIZE, queryString, videoHost, videoLink, type PostDraft, type PostQuery } from '@/lib/site/post';
import type { Body } from '@/lib/site/post-body';
import { coverScenes } from './art';
import { contactRows, LangLink } from './parts';
import { PostBody } from './post-body';
import { premium } from './premium';
import { PostList } from './site-view';
import './site-fonts.css';
import './site.css';
import './site-premium.css';

export type Look = {
  content: SiteContent; design: string; palette: number; style: CSSProperties;
  /** Aynı sayfanın öteki dildeki adresi. */
  alternate?: string;
  /** Bu dilde yayın var; yoksa menüde bağlantısı da olmaz. */
  hasPosts?: boolean;
};
export const postPath = (post: Pick<SitePost, 'id' | 'lang'>) => sitePage('posts', post.lang, post.id);

/** Ana sayfa dışındaki sayfaların ortak çerçevesi. */
export function Shell({ content, design: key, style, alternate, hasPosts = true, prefix = '', children }: Look & { prefix?: string; children: ReactNode }) {
  const { lang } = content;
  const t = words(lang);
  const { nav } = designOf(key);
  const links = [[sitePage('home', lang), t.home], ...(hasPosts ? [[sitePage('posts', lang), t.posts]] : []), ...(content.career.length ? [[sitePage('career', lang), t.career]] : []), ...(contactRows(content).length ? [[homePart('contact', lang), t.contact]] : [])].map(([href, label]) => <a key={href} href={href}>{label}</a>);
  // Önizleme zaten sayfanın ana bölümünün içinde durur.
  const Main = prefix ? 'div' : 'main';
  return (
    <div className="ls" lang={lang} style={style}>
      <LangLink content={content} href={alternate} />
      <div className={`ls-page${premium(key) ? ` pro inner p-${key}` : ''}`} id={`${prefix}top`}>
        <header className={`ls-nav nav-${nav === 'none' ? 'line' : nav}`}>
          <a className="ls-brand" href={sitePage('home', lang)}><span lang="tr">{fullName(content)}</span></a>
          <nav className="ls-links" aria-label={t.siteMenu}>{links}</nav>
          <details><summary>{t.menu}</summary><nav aria-label={t.siteMenu}>{links}</nav></details>
        </header>
        <Main className="ls-section">{children}</Main>
        <footer className="ls-foot">
          {[fullName(content), barLine(content)].filter(Boolean).join(', ')}
          <span className="ls-legal"><a href={sitePage('legal', lang)}>{t.legal}</a><a href={sitePage('privacy', lang)}>{t.privacy}</a><a href={sitePage('report', lang)}>{t.report}</a>{content.newsletter && <a href={sitePage('newsletter', lang)}>{t.newsletter}</a>}{content.made && <span>{t.made}</span>}</span>
        </footer>
      </div>
    </div>
  );
}

export const tonesOf = (key: string, palette: number) => {
  const design = designOf(key);
  return colors(PALETTES[design.palettes[palette] ?? design.palettes[0]]);
};
const unique = (values: string[]) => [...new Set(values.filter(Boolean))];

/** Bütün yayınlar. Arama ve süzme sunucuda yapılır, sayfada betik yoktur. */
export function PostsPage({ all, found, query, ...look }: Look & { all: SitePost[]; found: SitePost[]; query: PostQuery }) {
  const { lang } = look.content;
  const t = words(lang);
  const home = sitePage('posts', lang);
  const pages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  const page = Math.min(query.page, pages);
  const shown = found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const filtered = Boolean(query.q || query.type || query.area || query.year);
  const choice = (name: string, label: string, value: string, options: string[]) =>
    options.length > 1 || value ? (
      <label>{label}
        <select name={name} defaultValue={value}>
          <option value="">{t.all}</option>
          {unique([...options, value]).map((option) => <option key={option} value={option}>{name === 'tur' ? typeLabel(option, lang) : option}</option>)}
        </select>
      </label>
    ) : null;
  const link = (to: number, text: string) => <a className="ls-btn" href={`${home}${queryString({ ...query, page: to })}`}>{text}</a>;
  return (
    <Shell {...look}>
      <h1 className="ls-title">{t.posts}</h1>
      {all.length > 0 && (
        <form className="ls-search" action={home} method="get" role="search">
          <label className="q">{t.searchIn}<input type="search" name="q" defaultValue={query.q} maxLength={80} /></label>
          {choice('tur', t.type, query.type, POST_TYPES.filter((type) => all.some((post) => post.type === type)))}
          {choice('alan', t.area, query.area, unique(all.map((post) => post.area)).sort((a, b) => a.localeCompare(b, 'tr')))}
          {choice('yil', t.year, query.year, unique(all.map((post) => post.date.slice(0, 4))))}
          <button className="ls-btn" type="submit">{t.show}</button>
        </form>
      )}
      {filtered && <p className="ls-count">{found.length ? (lang === 'en' ? `${found.length} ${found.length === 1 ? 'publication' : 'publications'} found.` : `${found.length} yazı bulundu.`) : t.none} <a href={home}>{t.showAll}</a></p>}
      {!all.length && <p>{t.empty}</p>}
      {shown.length > 0 && <PostList posts={shown} design={designOf(look.design)} colors={tonesOf(look.design, look.palette)} covers={coverScenes(all)} postHref={postPath} heading="h2" even />}
      {pages > 1 && (
        <nav className="ls-pages" aria-label={t.postPages}>
          {page > 1 && link(page - 1, t.newer)}
          <span>{t.page} {page} / {pages}</span>
          {page < pages && link(page + 1, t.older)}
        </nav>
      )}
    </Shell>
  );
}

/** Tek yazı. Hem ziyaretçi sayfasında hem yazma ekranındaki önizlemede çalışır. */
export function PostPage({ slug, post, body, others = [], imageSrc, prefix = '', ...look }: Look & {
  /** Henüz yayınlanmamış yazının adresi yoktur, PDF'i de olmaz. */
  slug: string | null;
  post: PostDraft;
  body: Body;
  others?: SitePost[];
  imageSrc: (id: string) => string;
  prefix?: string;
}) {
  const { lang } = look.content;
  const t = words(lang);
  const video = post.video && videoLink(post.video);
  return (
    <Shell {...look} prefix={prefix}>
      <article className="ls-article">
        <header>
          <p className="ls-meta"><b>{typeLabel(post.type, lang)}</b> {post.date && <time dateTime={post.date}>{longDate(post.date, lang)}</time>}{post.area && <span>, {post.area}</span>}</p>
          <h1>{post.title || 'Yazının başlığı'}</h1>
          {post.summary && <p className="ls-lead">{post.summary}</p>}
          {post.author && <p className="by">{post.author}</p>}
        </header>
        {post.cover && (
          // eslint-disable-next-line @next/next/no-img-element -- görsel zaten küçültülmüş olarak kendi alanımızdan gelir
          <img className="cover" src={imageSrc(post.cover)} alt="" width={1200} height={750} />
        )}
        {post.type === 'Etkinlik' && post.event && <p className="event"><strong>{t.when}</strong> {post.event}</p>}
        {video && <p><a className="ls-btn" href={video} rel="nofollow noopener noreferrer">{t.openVideo} ({videoHost(video)})</a></p>}
        <PostBody body={body} imageSrc={imageSrc} prefix={prefix} lang={lang} />
        <footer>
          {(slug || prefix) && <p><a href={slug ? `${sitePage('posts', lang, slug)}.pdf` : '#'}>{t.pdf}</a></p>}
          <p>{t.noAdvice}</p>
        </footer>
      </article>
      {others.length > 0 && (
        <aside className="ls-others" aria-label={t.otherPosts}>
          <h2>{t.otherPosts}</h2>
          <ul>{others.map((other) => <li key={other.id}><a href={postPath(other)}>{other.title}</a> <span className="ls-meta">{typeLabel(other.type, lang)}, {longDate(other.date, lang)}</span></li>)}</ul>
        </aside>
      )}
    </Shell>
  );
}
