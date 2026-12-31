import type { CSSProperties } from 'react';
import { fullName, phoneHref, titleScale, type SiteContent, type SitePost } from '@/lib/site/content';
import { colors, designOf, fontStack, PALETTES, type Section } from '@/lib/site/designs';
import { contactRows, ContactRows, Cover, Facts, has, heading, homePosts, menu, Meta, Photo, type SiteProps } from './parts';
import { coverScenes } from './art';
import { HEROES } from './heroes';
import './site-fonts.css';
import './site.css';

function Nav(props: SiteProps) {
  const links = menu(props).map(({ href, label }) => <a key={href} href={href}>{label}</a>);
  return (
    <div className={`ls-nav nav-${props.design.nav}`}>
      <a className="ls-brand" href={`#${props.prefix}top`}><span>{fullName(props.content)}</span></a>
      {links.length > 0 && <nav className="ls-links" aria-label="Site menüsü">{links}</nav>}
      {links.length > 0 && <details><summary>Menü</summary><nav aria-label="Site menüsü">{links}</nav></details>}
    </div>
  );
}

function About({ content, design }: SiteProps) {
  return (
    <div className={`about-${design.about}`}>
      <div className="ls-prose">{content.about.map((text, at) => <p key={at}>{text}</p>)}</div>
      <Facts content={content} />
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
export function PostList({ posts, design, colors: tones, covers, postHref, heading: Heading = 'h3', even = false }: Pick<SiteProps, 'design' | 'colors' | 'covers' | 'postHref'> & { posts: readonly SitePost[]; heading?: 'h2' | 'h3'; even?: boolean }) {
  const view = even && design.posts === 'lead' ? 'cards' : design.posts;
  const pictures = view === 'cards' || view === 'lead';
  return (
    <ul className={`posts-${view}`}>
      {posts.map((post) => (
        <li key={post.id}>
          {pictures && <Cover post={post} colors={tones} covers={covers} />}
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
    {props.allPosts && <p className="ls-all"><a href={props.allPosts}>Tüm yayınlar</a></p>}
  </>
);

const Team = ({ content }: SiteProps) => (
  <ul className="ls-team">
    {content.team.map(({ name, role, photo }, at) => <li key={at}><Photo src={photo} name={name} beside /><h3>{name}</h3>{role && <p>{role}</p>}</li>)}
  </ul>
);
const VIEWS = { about: About, areas: Areas, posts: Posts, team: Team } satisfies Record<Section, (props: SiteProps) => unknown>;

function Contact(props: SiteProps) {
  const { content, design, prefix } = props;
  if (!contactRows(content).length) return null;
  const href = phoneHref(content.phone);
  return (
    <section id={`${prefix}contact`} className={`ls-contact contact-${design.contact}`}>
      <div>
        <h2>İletişim</h2>
        {content.phone && <p className="ls-phone">{href ? <a href={href}>{content.phone}</a> : content.phone}</p>}
      </div>
      <ContactRows content={content} withPhone={false} />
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
  /** Bütün yayınların durduğu sayfa. */
  allPosts?: string;
};

/** Bir avukatın sitesi. Hem yayındaki sayfada hem önizlemede aynı bileşen çalışır; düzen, durduğu kutunun genişliğine göre değişir. */
export function SiteView({ content, design: key, palette = 0, prefix = '', postHref, allPosts, live = false }: SiteViewProps) {
  const design = designOf(key);
  const tones = colors(PALETTES[design.palettes[palette] ?? design.palettes[0]]);
  const props: SiteProps = { content, design, colors: tones, prefix, covers: coverScenes(content.posts), allPosts, postHref: postHref ?? (() => `#${prefix}posts`) };
  const Hero = HEROES[design.key];
  // Önizleme zaten sayfanın ana bölümünün içinde durur.
  const Main = prefix ? 'div' : 'main';
  const style = {
    ...Object.fromEntries(Object.entries(tones).map(([name, value]) => [`--${name}`, value])),
    '--head': fontStack(design.head), '--body': fontStack(design.body), '--w': design.weight, '--z': titleScale(fullName(content)),
  } as CSSProperties;
  const sections = design.order.filter((section) => has(content, section));
  return (
    <div className="ls" lang="tr" style={style}>
      <div className={`ls-page d-${design.key}${titleScale(fullName(content)) < 0.85 ? ' long' : ''}`} id={`${prefix}top`}>
        {design.nav !== 'none' && <Nav {...props} />}
        <header className={`ls-hero h-${design.key}`}><Hero {...props} /></header>
        <Main className="ls-main">
          {sections.map((section, at) => {
            const View = VIEWS[section];
            return (
              <section key={section} id={`${prefix}${section}`} className={`ls-section s-${section}${at % 2 ? ' odd' : ''}`}>
                <h2>{heading(content, section)}</h2>
                <View {...props} />
              </section>
            );
          })}
          <Contact {...props} />
        </Main>
        <footer className="ls-foot">Bu sitedeki bilgiler genel niteliktedir, hukuki görüş yerine geçmez.
          <span className="ls-legal">
            {(['Yasal uyarı', 'Gizlilik'] as const).map((label) => (live ? <a key={label} href={label === 'Gizlilik' ? '/gizlilik' : '/yasal-uyari'}>{label}</a> : <span key={label}>{label}</span>))}
            <span>Lexlieu ile hazırlandı</span>
          </span>
        </footer>
      </div>
    </div>
  );
}
