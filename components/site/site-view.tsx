import type { CSSProperties } from 'react';
import { arrange, extraKey } from '@/lib/site/extras';
import { fullName, hasCareer, phoneHref, titleScale, type SiteContent, type SitePost } from '@/lib/site/content';
import { sitePage, words } from '@/lib/site/words';
import { colors, designOf, fontStack, PALETTES, type Section } from '@/lib/site/designs';
import { contactRows, ContactRows, Cover, Facts, has, heading, homePosts, LangLink, menu, MenuLinks, Meta, OwnImage, Photo, Rich, type SiteProps } from './parts';
import { coverPictures } from './covers';
import { HEROES } from './heroes';
import { Pic, Portrait, premium, scenePlace } from './premium';
import './site-fonts.css';
import './site.css';
import './site-premium.css';

function Nav(props: SiteProps) {
  const t = words(props.content.lang);
  const items = menu(props);
  const links = <MenuLinks items={items} />;
  return (
    <nav className={`ls-nav nav-${props.design.nav}`} aria-label={t.siteMenu}>
      <a className="ls-brand" href={`#${props.prefix}top`}><span lang="tr">{fullName(props.content)}</span></a>
      {items.length > 0 && <div className="ls-links">{links}</div>}
      {items.length > 0 && <details><summary>{t.menu}</summary><div>{links}</div></details>}
    </nav>
  );
}

function About({ content, design }: SiteProps) {
  const picture = premium(design.key)?.about;
  return (
    <div className={`about-${design.about}`}>
      <div className="ls-prose">{content.about.map((text, at) => <p key={at}>{text}</p>)}</div>
      <Facts content={content} />
      {picture && <div className="ls-aside"><Portrait content={content} name={picture} own={scenePlace(design.key, content) === 'about' ? content.scene : null} /></div>}
    </div>
  );
}

function Areas({ content, design }: SiteProps) {
  return (
    <ul className={`areas-${design.areas}`}>
      {content.areas.map(({ name, text }, at) => <li key={at}><h3>{name}</h3>{text && <p>{text}</p>}</li>)}
    </ul>
  );
}

/** Yazı listesi; ana sayfada ve yayınlar sayfasında aynıdır. `even`: ilk yazı büyütülmez. */
export function PostList({ posts, design, covers, postHref, heading: Heading = 'h3', even = false }: Pick<SiteProps, 'design' | 'covers' | 'postHref'> & { posts: readonly SitePost[]; heading?: 'h2' | 'h3'; even?: boolean }) {
  const view = even && design.posts === 'lead' ? 'cards' : design.posts;
  const pictures = view === 'cards' || view === 'lead';
  return (
    <ul className={`posts-${view}`}>
      {posts.map((post) => (
        <li key={post.id}>
          {pictures && <Cover post={post} covers={covers} />}
          <Meta post={post} />
          <Heading className="ls-h3"><a href={postHref(post)}>{post.title}</a></Heading>
          {post.summary && <p>{post.summary}</p>}
        </li>
      ))}
    </ul>
  );
}
const Posts = (props: SiteProps) => (
  <>
    <PostList {...props} posts={homePosts(props.content)} />
    {props.allPosts && <p className="ls-all"><a href={props.allPosts}>{words(props.content.lang).allPosts}</a></p>}
  </>
);

const Team = ({ content, prefix }: SiteProps) => (
  <ul className="ls-team">
    {content.team.map(({ slug, name, role, photo }, at) => <li key={at}><Photo src={photo} name={name} beside /><h3>{slug ? <a href={prefix ? `#${prefix}team` : sitePage('team', content.lang, slug)}>{name}</a> : name}</h3>{role && <p>{role}</p>}</li>)}
  </ul>
);
const VIEWS = { about: About, areas: Areas, posts: Posts, team: Team } satisfies Record<Section, (props: SiteProps) => unknown>;

function Contact(props: SiteProps) {
  const { content, design, prefix } = props;
  if (!contactRows(content).length) return null;
  const href = phoneHref(content.phone);
  const picture = premium(design.key)?.contact;
  return (
    <section id={`${prefix}contact`} className={`ls-contact contact-${design.contact}`}>
      <div>
        <h2>{heading(content, 'contact')}</h2>
        {content.phone && <p className="ls-phone">{href ? <a href={href}>{content.phone}</a> : content.phone}</p>}
        {content.form && <p className="ls-write"><a href={prefix ? `#${prefix}contact` : sitePage('contact', content.lang)}>{words(content.lang).write}</a></p>}
      </div>
      <ContactRows content={content} withPhone={false} />
      {picture && <div className="ls-aside"><Pic name={picture} /></div>}
    </section>
  );
}

export type SiteViewProps = {
  /** Ziyaretçiye açık sayfa: altta yasal sayfaların bağlantıları durur. */
  live?: boolean;
  content: SiteContent;
  design: string;
  /** 0 tasarımın kendi rengi, 1 ve 2 öteki seçenekler. */
  palette?: number;
  prefix?: string;
  postHref?: (post: SitePost) => string;
  /** Aynı sayfanın öteki dildeki adresi. */
  alternate?: string;
  /** Bütün yayınların durduğu sayfa. */
  allPosts?: string;
};

/** Bir avukatın sitesi. Hem yayındaki sayfada hem önizlemede aynı bileşen çalışır; düzen, durduğu kutunun genişliğine göre değişir. */
export function SiteView({ content, design: key, palette = 0, prefix = '', postHref, allPosts, alternate, live = false }: SiteViewProps) {
  const design = designOf(key);
  const tones = colors(PALETTES[design.palettes[palette] ?? design.palettes[0]]);
  const props: SiteProps = { content, design, prefix, covers: coverPictures(content.posts), allPosts, postHref: postHref ?? (() => `#${prefix}posts`) };
  const Hero = HEROES[design.key];
  // Önizleme zaten sayfanın ana bölümünün içinde durur.
  const Main = prefix ? 'div' : 'main';
  const style = {
    ...Object.fromEntries(Object.entries(tones).map(([name, value]) => [`--${name}`, value])),
    '--head': fontStack(design.head), '--body': fontStack(design.body), '--w': design.weight, '--z': titleScale(fullName(content)), '--l': Math.max(6, ...fullName(content).split(/\s+/).map((word) => word.length)),
  } as CSSProperties;
  const t = words(content.lang);
  // Önizlemede bağlantılar bir yere götürmez.
  const link = (page: 'legal' | 'privacy' | 'report' | 'career' | 'newsletter', label: string) => (live ? <a key={page} href={sitePage(page, content.lang)}>{label}</a> : <span key={page}>{label}</span>);
  // Kendi bölümleri tasarımın bölümlerinden sonra gelir; avukat sırayı değiştirdiyse onun sırası geçerlidir.
  const own = content.extras.filter(({ kind }) => kind === 'bolum');
  const sections = arrange<Section | (typeof own)[number]>([...design.order.filter((section) => has(content, section)), ...own], (part) => (typeof part === 'string' ? part : extraKey(part.id)), content.order);
  return (
    <div className="ls" lang={content.lang} style={style}>
      <LangLink content={content} href={alternate} />
      <div className={`ls-page d-${design.key}${premium(design.key) ? ` pro p-${design.key}` : ''}${titleScale(fullName(content)) < 0.85 ? ' long' : ''}`} id={`${prefix}top`}>
        {design.nav !== 'none' && <Nav {...props} />}
        <header className={`ls-hero h-${design.key}`}><Hero {...props} /></header>
        <Main className="ls-main">
          {sections.map((section, at) => {
            if (typeof section !== 'string')
              return (
                <section key={section.id} id={`${prefix}${extraKey(section.id)}`} className={`ls-section s-own${at % 2 ? ' odd' : ''}`}>
                  <h2>{section.title}</h2>
                  <div><OwnImage src={section.image} /><Rich text={section.text} /></div>
                </section>
              );
            const View = VIEWS[section];
            return (
              <section key={section} id={`${prefix}${section}`} className={`ls-section s-${section}${at % 2 ? ' odd' : ''}`}>
                <h2>{heading(content, section)}</h2>
                <View {...props} />
              </section>
            );
          })}
          {content.newsletter && (
            <section className="ls-newsletter">
              <div><h2>{t.newsletter}</h2><p>{t.subscribeText}</p></div>
              <a className="ls-btn" href={prefix ? `#${prefix}top` : sitePage('newsletter', content.lang)}>{t.subscribe}</a>
            </section>
          )}
          <Contact {...props} />
        </Main>
        <footer className="ls-foot">{t.general}
          <span className="ls-legal">
            {link('legal', t.legal)}
            {link('privacy', t.privacy)}
            {hasCareer(content) && link('career', heading(content, 'career'))}
            {/* Menüden çıkarılan sayfa ulaşılmaz kalmasın. */}
            {content.extras.filter(({ id, kind }) => kind === 'sayfa' && content.quiet.includes(extraKey(id))).map(({ id, slug, title }) => (live ? <a key={id} href={sitePage('page', content.lang, slug)}>{title}</a> : <span key={id}>{title}</span>))}
            {link('report', t.report)}
            {content.made && <span>{t.made}</span>}
          </span>
        </footer>
      </div>
    </div>
  );
}
