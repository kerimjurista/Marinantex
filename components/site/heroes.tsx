import type { JSX } from 'react';
import { barLine, fullName, initials, longDate, newestFirst } from '@/lib/site/content';
import { typeLabel, words } from '@/lib/site/words';
import { Art } from './art';
import { Pic, Portrait } from './premium';
import { ContactRows, Cover, Facts, Go, homePosts, Links, menu, Meta, Photo, Place, type SiteProps } from './parts';

/** Her tasarımın girişi. Ad her zaman sayfanın tek birinci başlığıdır. */
type Hero = (props: SiteProps) => JSX.Element;
const Name = ({ content }: SiteProps) => <h1 lang="tr">{fullName(content)}</h1>;
/** Unvan küçük, ad büyük yazılır; ikisi tek başlıktır. */
const Title = ({ content: { kind, title, name } }: SiteProps) => <h1 lang="tr">{kind === 'avukat' && title && <><span className="ti">{title}</span> </>}<span className="na">{name}</span></h1>;
const Lead = ({ content }: SiteProps) => (content.about[0] ? <p className="ls-lead">{content.about[0]}</p> : null);
const areaNames = ({ content }: SiteProps) => content.areas.map(({ name }) => name);

export const HEROES: Record<string, Hero> = {
  cinar: (p) => <><div className="t"><Title {...p} /><Place content={p.content} /><Go {...p} /></div><div className="shot"><Pic name="library" first /></div></>,
  revak: (p) => <><div className="arch"><Pic name="arcade" first /></div><div className="t"><Title {...p} /><div className="low"><Place content={p.content} /><Go {...p} /></div></div></>,
  sutun: (p) => <><Pic name="colonnade" first /><div className="t"><Title {...p} /><div className="low"><Place content={p.content} /><Go {...p} /></div></div></>,
  kunye: (p) => <><Pic name="library" first /><div className="frame"><span className="seal" aria-hidden="true">{initials(p.content.name)}</span><Title {...p} /><Place content={p.content} /><Links {...p} /></div></>,
  mermer: (p) => <><Pic name="marble" first /><Title {...p} /><div className="low"><Place content={p.content} /><Go {...p} /></div></>,
  avlu: (p) => <><Pic name="courtyard" first /><div className="t"><Title {...p} /><Place content={p.content} /><Go {...p} /></div></>,
  paraf: (p) => <><div className="shot"><Portrait content={p.content} name="desk" first /></div><div className="paper"><div className="top"><Title {...p} /><Links {...p} /></div><div className="letter" id={`${p.prefix}about`}>{p.content.about.map((text, at) => <p key={at}>{text}</p>)}{p.content.kind === 'avukat' && p.content.about.length > 0 && <p className="sign" aria-hidden="true">{p.content.name}</p>}<Facts content={p.content} /></div></div></>,

  kursun: (p) => { const words = p.content.name.split(/\s+/); const big = p.content.kind === 'avukat' && words.length > 1 ? words[words.length - 1] : p.content.name; return <><h1 lang="tr" aria-label={fullName(p.content)}><span aria-hidden="true" className={big.length > 12 ? 'big wrap' : 'big'} style={{ '--n': Math.max(big.length, 4) } as object}>{big}</span></h1><div className="shot"><Pic name="facade" first /></div><div className="row">{big !== fullName(p.content) && <p>{fullName(p.content)}</p>}<Place content={p.content} /><Go {...p} /></div></>; },
  satir: (p) => <><Name {...p} /><Links {...p} /><div id={`${p.prefix}about`}><Facts content={p.content} /><div className="body">{p.content.about.map((text, at) => <p key={at}>{text}</p>)}</div></div></>,
  pencere: (p) => <><Name {...p} /><div className="low"><div><Place content={p.content} /><Go {...p} /></div>{p.content.photo ? <Photo src={p.content.photo} name={fullName(p.content)} /> : <span className="ls-photo"><Art scene="desk" colors={p.colors} /></span>}</div></>,
  cizgi: (p) => <><div><Name {...p} /></div><div><Lead {...p} /></div><div><Place content={p.content} /><Go {...p} /></div></>,
  kart: (p) => <><div className="card"><Name {...p} /><Place content={p.content} /><ContactRows content={p.content} /></div><Links {...p} /></>,
  liste: (p) => <><div className="t"><Name {...p} /><Place content={p.content} /></div>{p.content.areas.length > 0 && <ul id={`${p.prefix}areas`}>{p.content.areas.map(({ name, text }, at) => <li key={at}><h2>{name}</h2>{text && <p>{text}</p>}</li>)}</ul>}</>,
  kenar: (p) => <><Name {...p} /><Place content={p.content} /><Links {...p} /><ContactRows content={p.content} /></>,

  kule: (p) => <><Art scene="skyline" colors={p.colors} at="xMidYMax" /><div className="t"><Name {...p} /><Place content={p.content} /><Go {...p} /></div></>,
  meydan: (p) => <><Art scene="city" colors={p.colors} /><div className="t"><Name {...p} /><div><Lead {...p} /><Go {...p} /></div></div></>,
  atlas: (p) => <><div className="t"><Name {...p} /><Place content={p.content} /></div>{p.content.areas.length > 0 && <table id={`${p.prefix}areas`}><caption>{words(p.content.lang).areas}</caption><tbody>{p.content.areas.map(({ name, text }, at) => <tr key={at}><th scope="row">{name}</th><td>{text}</td></tr>)}</tbody></table>}</>,
  mozaik: (p) => <><div className="a"><Name {...p} /><Place content={p.content} /></div><div className="b"><Art scene="houses" colors={p.colors} /></div><div className="c"><Links {...p} /></div>{p.content.areas.length > 0 && <div className="d"><ul>{areaNames(p).map((name, at) => <li key={at}>{name}</li>)}</ul></div>}<div className="e"><Photo src={p.content.photo ?? p.content.team[0]?.photo ?? null} name={p.content.photo ? fullName(p.content) : p.content.team[0]?.name ?? p.content.name} /></div><div className="g"><ContactRows content={p.content} /></div></>,
  ortak: (p) => { const people = p.content.team.length ? p.content.team : [{ name: fullName(p.content), role: '', photo: p.content.photo }]; return <><div className="t"><Name {...p} /><Place content={p.content} /></div><ul id={`${p.prefix}team`}>{people.map(({ name, role, photo }, at) => <li key={at}><Photo src={photo} name={name} beside /><h2>{name}</h2>{role && <p>{role}</p>}</li>)}</ul></>; },
  merdiven: (p) => <><div className="t"><Name {...p} /><Place content={p.content} /></div>{p.content.areas.length > 0 && <ol id={`${p.prefix}areas`}>{p.content.areas.map(({ name, text }, at) => <li key={at} style={{ '--i': at % 6 } as object}><h2>{name}</h2>{text && <p>{text}</p>}</li>)}</ol>}</>,
  pafta: (p) => <><Art scene="plan" colors={{ ...p.colors, ac: p.colors.dk }} at="xMaxYMid" /><div className="t"><Name {...p} /><Go {...p} /></div>{(barLine(p.content) || p.content.city) && <div className="stamp"><Place content={p.content} /></div>}</>,

  manset: (p) => { const [first, ...rest] = homePosts(p.content); return <><div className="strip"><span>{barLine(p.content)}</span><span>{p.content.city}</span><span>{p.content.phone}</span></div><Name {...p} /><Links {...p} /><div className="page" id={`${p.prefix}posts`}>{first ? <article><h2><a href={p.postHref(first)}>{first.title}</a></h2><Cover post={first} colors={p.colors} covers={p.covers} /><Meta post={first} /><p className="ls-lead">{first.summary}</p></article> : <article><Art scene="library" colors={p.colors} /><Lead {...p} /></article>}{rest.length > 0 && <div className="more">{rest.map((post) => <article key={post.id}><h3><a href={p.postHref(post)}>{post.title}</a></h3><Meta post={post} /><p>{post.summary}</p></article>)}</div>}</div></>; },
  sahaf: (p) => <div className="book"><div className="left"><Name {...p} /><Place content={p.content} /></div>{menu(p).length > 0 && <div className="right"><h2>{words(p.content.lang).contents}</h2><ol>{menu(p).map(({ href, label }) => <li key={href}><a href={href}>{label}</a>{href.endsWith('areas') && <span>{areaNames(p).join(', ')}</span>}</li>)}</ol></div>}</div>,
  dergi: (p) => <><Links {...p} /><Name {...p} /><Art scene="courtyard" colors={p.colors} />{p.content.posts.length > 0 && <ul>{homePosts(p.content).slice(0, 3).map((post) => <li key={post.id}><a href={p.postHref(post)}>{post.title}</a><Meta post={post} /></li>)}</ul>}</>,
  arsiv: (p) => { const years = new Map<string, typeof p.content.posts>(); for (const post of newestFirst(p.content.posts).slice(0, 12)) years.set(post.date.slice(0, 4), [...(years.get(post.date.slice(0, 4)) ?? []), post]); return <><div className="t"><Name {...p} /><Place content={p.content} /><Go {...p} /></div><div className="years" id={`${p.prefix}posts`}>{[...years].map(([year, posts]) => <section key={year}><h2>{year}</h2><ul>{posts.map((post) => <li key={post.id}><a href={p.postHref(post)}>{post.title}</a><span>{typeLabel(post.type, post.lang)}, {longDate(post.date, post.lang).replace(/ \d{4}$/, '')}</span></li>)}</ul></section>)}</div></>; },
  derkenar: (p) => <><Links {...p} /><div className="sheet" id={`${p.prefix}about`}><div className="t"><Name {...p} />{p.content.about.map((text, at) => <p key={at}>{text}</p>)}</div><div className="side" role="group" aria-label={words(p.content.lang).professional}><Facts content={p.content} /></div></div></>,
  cilt: (p) => <><div className="t"><Name {...p} /><Place content={p.content} /></div>{p.content.areas.length > 0 && <ul className="shelf">{areaNames(p).slice(0, 12).map((name, at) => <li key={at} style={{ '--h': [0, 9, 3, 12, 5, 1][at % 6], '--g': at % 4 } as object}><a href={`#${p.prefix}areas`}>{name}</a></li>)}</ul>}</>,
  ekran: (p) => { const posts = homePosts(p.content); const first = posts.find(({ type }) => type === 'Video') ?? posts[0]; const rest = posts.filter((post) => post !== first); return <><div className="t"><Name {...p} /><Place content={p.content} /></div><div className="stage" id={`${p.prefix}posts`}>{first ? <article><Cover post={first} colors={p.colors} covers={p.covers} /><h2><a href={p.postHref(first)}>{first.title}</a></h2><Meta post={first} /></article> : <article><span className="ls-cover"><Art scene="desk" colors={p.colors} /></span></article>}{rest.length > 0 && <ul>{rest.map((post) => <li key={post.id}><Cover post={post} colors={p.colors} covers={p.covers} /><div><h3><a href={p.postHref(post)}>{post.title}</a></h3><Meta post={post} /></div></li>)}</ul>}</div></>; },

  bogaz: (p) => <><div className="t"><Name {...p} /><div><Place content={p.content} /><Go {...p} /></div></div><Art scene="bridge" colors={p.colors} at="xMidYMax" /></>,
  kordon: (p) => <><Name {...p} /><Place content={p.content} /><Art scene="shore" colors={p.colors} /><Go {...p} /></>,
  kale: (p) => <><Art scene="castle" colors={p.colors} /><div className="t"><Name {...p} /><Place content={p.content} /><Go {...p} /></div></>,
  zeytinlik: (p) => <><Art scene="olive" colors={p.colors} /><div className="t"><Name {...p} /><Place content={p.content} /><Links {...p} /></div></>,
  yayla: (p) => <><Art scene="mountains" colors={p.colors} at="xMidYMax" /><div className="t"><Name {...p} /><Place content={p.content} /><Go {...p} /></div></>,
  liman: (p) => <><Art scene="harbour" colors={p.colors} /><div className="t"><Name {...p} /><Place content={p.content} /><Go {...p} /></div></>,
  cumba: (p) => <><Name {...p} /><Place content={p.content} /><Art scene="houses" colors={p.colors} /></>,

  afis: (p) => <><svg viewBox="0 0 1200 800" preserveAspectRatio="xMaxYMid slice" aria-hidden="true"><path d="M620 0h580v400H620z" fill={p.colors.dk} /><circle cx="910" cy="400" r="290" fill={p.colors.ac} /><path d="M620 400a290 290 0 0 0 290 290V400z" fill={p.colors.fg} /><path d="M910 400h290v400H910z" fill="#e0a93b" /><path d="M910 400h290a290 290 0 0 1-290 290z" fill={p.colors.bg} /></svg><div className="t"><Name {...p} /><Place content={p.content} /><Go {...p} /></div></>,
  capraz: (p) => <><div className="t"><Name {...p} /><Place content={p.content} /><Go {...p} /></div><div className="cut">{p.content.photo ? <Photo src={p.content.photo} name={fullName(p.content)} /> : <Art scene="city" colors={p.colors} />}</div></>,
  portre: (p) => <><div className="t"><h1 lang="tr"><span>{fullName(p.content)}</span></h1><Place content={p.content} /><Go {...p} /></div><Photo src={p.content.photo} name={fullName(p.content)} /></>,
  dosya: (p) => <><Links {...p} /><div className="folder"><div className="sheet"><Name {...p} /><Place content={p.content} /><ContactRows content={p.content} /></div></div></>,
  harita: (p) => <><Art scene="map" colors={p.colors} /><div className="t"><Name {...p} /><Place content={p.content} /><ContactRows content={p.content} /></div></>,
  cini: (p) => <><div className="band"><Art scene="tiles" colors={p.colors} /></div><div className="t"><Name {...p} /><Place content={p.content} /><Go {...p} /></div><div className="band"><Art scene="tiles" colors={p.colors} /></div></>,
  fener: (p) => <><svg className="lamp" viewBox="0 0 200 180" aria-hidden="true"><path d="M97 0h6v60h-6z" fill={p.colors.ac} /><path d="M60 60h80l34 70H26z" fill={p.colors.ac} /><path d="M26 130h148v8H26z" fill={p.colors.fg} /></svg><div className="t"><Name {...p} /><Place content={p.content} /><Go {...p} /></div></>,
};
