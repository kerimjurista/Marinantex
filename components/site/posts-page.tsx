/* eslint-disable @next/next/no-html-link-for-pages -- Ziyaretçi sayfasında betik yoktur, bağlantılar düz HTML'dir. */
import type { CSSProperties, ReactNode } from 'react';
import { barLine, fullName, longDate, POST_TYPES, type SiteContent, type SitePost } from '@/lib/site/content';
import { colors, designOf, PALETTES } from '@/lib/site/designs';
import { PAGE_SIZE, queryString, videoHost, videoLink, type PostDraft, type PostQuery } from '@/lib/site/post';
import type { Body } from '@/lib/site/post-body';
import { coverScenes } from './art';
import { contactRows } from './parts';
import { PostBody } from './post-body';
import { PostList } from './site-view';
import './site-fonts.css';
import './site.css';

type Look = { content: SiteContent; design: string; palette: number; style: CSSProperties };
export const postPath = (post: Pick<SitePost, 'id'>) => `/yayinlar/${post.id}`;

function Shell({ content, design: key, style, prefix = '', children }: Look & { prefix?: string; children: ReactNode }) {
  const { nav } = designOf(key);
  const links = [['/', 'Ana sayfa'], ['/yayinlar', 'Yayınlar'], ...(contactRows(content).length ? [['/#contact', 'İletişim']] : [])].map(([href, label]) => <a key={href} href={href}>{label}</a>);
  // Önizleme zaten sayfanın ana bölümünün içinde durur.
  const Main = prefix ? 'div' : 'main';
  return (
    <div className="ls" lang="tr" style={style}>
      <div className="ls-page" id={`${prefix}top`}>
        <header className={`ls-nav nav-${nav === 'none' ? 'line' : nav}`}>
          <a className="ls-brand" href="/"><span>{fullName(content)}</span></a>
          <nav className="ls-links" aria-label="Site menüsü">{links}</nav>
          <details><summary>Menü</summary><nav aria-label="Site menüsü">{links}</nav></details>
        </header>
        <Main className="ls-section">{children}</Main>
        <footer className="ls-foot">
          {[fullName(content), barLine(content)].filter(Boolean).join(', ')}
          <span className="ls-legal"><a href="/yasal-uyari">Yasal uyarı</a><a href="/gizlilik">Gizlilik</a><span>Lexlieu ile hazırlandı</span></span>
        </footer>
      </div>
    </div>
  );
}

const tonesOf = (key: string, palette: number) => {
  const design = designOf(key);
  return colors(PALETTES[design.palettes[palette] ?? design.palettes[0]]);
};
const unique = (values: string[]) => [...new Set(values.filter(Boolean))];

/** Bütün yayınlar. Arama ve süzme sunucuda yapılır, sayfada betik yoktur. */
export function PostsPage({ all, found, query, ...look }: Look & { all: SitePost[]; found: SitePost[]; query: PostQuery }) {
  const pages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  const page = Math.min(query.page, pages);
  const shown = found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const filtered = Boolean(query.q || query.type || query.area || query.year);
  const choice = (name: string, label: string, value: string, options: string[]) =>
    options.length > 1 || value ? (
      <label>{label}
        <select name={name} defaultValue={value}>
          <option value="">Tümü</option>
          {unique([...options, value]).map((option) => <option key={option}>{option}</option>)}
        </select>
      </label>
    ) : null;
  const link = (to: number, text: string) => <a className="ls-btn" href={`/yayinlar${queryString({ ...query, page: to })}`}>{text}</a>;
  return (
    <Shell {...look}>
      <h1 className="ls-title">Yayınlar</h1>
      {all.length > 0 && (
        <form className="ls-search" action="/yayinlar" method="get" role="search">
          <label className="q">Yazılarda ara<input type="search" name="q" defaultValue={query.q} maxLength={80} /></label>
          {choice('tur', 'Tür', query.type, POST_TYPES.filter((type) => all.some((post) => post.type === type)))}
          {choice('alan', 'Alan', query.area, unique(all.map((post) => post.area)).sort((a, b) => a.localeCompare(b, 'tr')))}
          {choice('yil', 'Yıl', query.year, unique(all.map((post) => post.date.slice(0, 4))))}
          <button className="ls-btn" type="submit">Göster</button>
        </form>
      )}
      {filtered && <p className="ls-count">{found.length ? `${found.length} yazı bulundu.` : 'Aramanıza uyan yazı bulunamadı.'} <a href="/yayinlar">Tüm yayınları göster</a></p>}
      {!all.length && <p>Henüz yayınlanmış bir yazı yok.</p>}
      {shown.length > 0 && <PostList posts={shown} design={designOf(look.design)} colors={tonesOf(look.design, look.palette)} covers={coverScenes(all)} postHref={postPath} heading="h2" even />}
      {pages > 1 && (
        <nav className="ls-pages" aria-label="Yayın sayfaları">
          {page > 1 && link(page - 1, 'Daha yeni')}
          <span>Sayfa {page} / {pages}</span>
          {page < pages && link(page + 1, 'Daha eski')}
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
  const video = post.video && videoLink(post.video);
  return (
    <Shell {...look} prefix={prefix}>
      <article className="ls-article">
        <header>
          <p className="ls-meta"><b>{post.type}</b> {post.date && <time dateTime={post.date}>{longDate(post.date)}</time>}{post.area && <span>, {post.area}</span>}</p>
          <h1>{post.title || 'Yazının başlığı'}</h1>
          {post.summary && <p className="ls-lead">{post.summary}</p>}
          {post.author && <p className="by">{post.author}</p>}
        </header>
        {post.cover && (
          // eslint-disable-next-line @next/next/no-img-element -- görsel zaten küçültülmüş olarak kendi alanımızdan gelir
          <img className="cover" src={imageSrc(post.cover)} alt="" width={1200} height={750} />
        )}
        {post.type === 'Etkinlik' && post.event && <p className="event"><strong>Zaman ve yer:</strong> {post.event}</p>}
        {video && <p><a className="ls-btn" href={video} rel="nofollow noopener noreferrer">Videoyu aç ({videoHost(video)})</a></p>}
        <PostBody body={body} imageSrc={imageSrc} prefix={prefix} />
        <footer>
          {(slug || prefix) && <p><a href={slug ? `/yayinlar/${slug}.pdf` : '#'}>PDF olarak indir</a></p>}
          <p>Bu yazı genel bilgi verir, hukuki görüş yerine geçmez.</p>
        </footer>
      </article>
      {others.length > 0 && (
        <aside className="ls-others" aria-label="Diğer yayınlar">
          <h2>Diğer yayınlar</h2>
          <ul>{others.map((other) => <li key={other.id}><a href={postPath(other)}>{other.title}</a> <span className="ls-meta">{other.type}, {longDate(other.date)}</span></li>)}</ul>
        </aside>
      )}
    </Shell>
  );
}
