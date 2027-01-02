import { fullName, type SiteContent } from '@/lib/site/content';
import { Photo } from './parts';

/** Gerçekçi görselle kurulan tasarımlar. İlk 10 görsel bizim ürettiğimiz bilgisayar görüntüsüdür; `themis` ve sonrası Unsplash fotoğrafıdır (kaynak: docs/site-foto-kaynak.md). */
export const PICTURES = ['library', 'colonnade', 'marble', 'arcade', 'desk', 'facade', 'courtyard', 'room', 'paper', 'stairs', 'themis', 'doors', 'corridor', 'antique', 'loft', 'lounge', 'towers', 'galata', 'boardroom', 'shelves', 'signing', 'glass', 'skyline', 'atrium', 'rotunda', 'glassroom', 'meeting', 'steps', 'cube', 'brick', 'plan', 'busts', 'ink', 'curve', 'bulbs', 'drawers', 'archive', 'pages', 'spines', 'tome', 'studio', 'bridge', 'karakoy', 'promenade', 'clock', 'bay', 'boats', 'mardin', 'stone', 'olive', 'branch', 'yayla', 'pokut', 'ship', 'port', 'balat', 'konak', 'red', 'redwin', 'row', 'front', 'armchair', 'tufted', 'files', 'cabinet', 'coast', 'relief', 'tile', 'harem', 'lamp', 'brass'] as const;
export type Picture = (typeof PICTURES)[number];
type Look = { about: Picture | null; contact: Picture | null };
const LOOKS: Record<string, Look> = {
  cinar: { about: 'desk', contact: null },
  revak: { about: 'stairs', contact: 'desk' },
  sutun: { about: 'room', contact: 'facade' },
  kunye: { about: 'paper', contact: null },
  mermer: { about: 'stairs', contact: null },
  avlu: { about: 'arcade', contact: null },
  paraf: { about: null, contact: null },
  kursun: { about: 'room', contact: null },
  satir: { about: null, contact: null },
  pencere: { about: 'lounge', contact: null },
  cizgi: { about: 'stairs', contact: null },
  kart: { about: 'signing', contact: null },
  liste: { about: null, contact: null },
  kenar: { about: 'shelves', contact: null },
  kule: { about: 'boardroom', contact: null },
  meydan: { about: 'arcade', contact: null },
  atlas: { about: 'skyline', contact: null },
  mozaik: { about: null, contact: null },
  ortak: { about: 'meeting', contact: null },
  merdiven: { about: 'cube', contact: null },
  pafta: { about: 'plan', contact: null },
  manset: { about: null, contact: null },
  sahaf: { about: 'ink', contact: null },
  dergi: { about: 'bulbs', contact: null },
  arsiv: { about: 'archive', contact: null },
  derkenar: { about: null, contact: null },
  cilt: { about: 'tome', contact: null },
  ekran: { about: null, contact: null },
  bogaz: { about: 'karakoy', contact: null },
  kordon: { about: 'boats', contact: null },
  kale: { about: 'stone', contact: null },
  zeytinlik: { about: 'branch', contact: null },
  yayla: { about: 'yayla', contact: null },
  liman: { about: 'port', contact: null },
  cumba: { about: 'konak', contact: null },
  afis: { about: 'redwin', contact: null },
  capraz: { about: 'front', contact: null },
  portre: { about: 'tufted', contact: null },
  dosya: { about: 'cabinet', contact: null },
  harita: { about: 'relief', contact: null },
  cini: { about: 'harem', contact: null },
  fener: { about: 'brass', contact: null },
};
export const premium = (key: string): Look | null => (Object.hasOwn(LOOKS, key) ? LOOKS[key] : null);

const src = (name: Picture, width: 800 | 1600) => `/site-foto/${name}-${width}.webp`;
/** Görsel süstür, ekran okuyucuya gizlidir. `first`: sayfanın ilk görünen resmi, beklemeden yüklenir. */
export const Pic = ({ name, own = null, first = false, sizes = first ? '(max-width: 760px) 60vw, 100vw' : '(max-width: 760px) 60vw, 50vw', className = '' }: { name: Picture; /** Avukatın kendi fotoğrafı; varsa tasarımın görseli yerine durur. */ own?: string | null; first?: boolean; sizes?: string; className?: string }) => (
  // eslint-disable-next-line @next/next/no-img-element -- küçültülmüş sabit dosya; avukat sitesinde betik yoktur
  <img className={`ls-pic ${own ? 'own' : ''} ${className}`} {...(own ? { src: own } : { src: src(name, 800), srcSet: `${src(name, 800)} 800w, ${src(name, 1600)} 1600w`, sizes })} width={1600} height={1000} alt="" decoding="async" {...(first ? { fetchPriority: 'high' as const } : { loading: 'lazy' as const })} />
);

/** Avukatın fotoğrafı varsa o, yoksa tasarımın görseli. */
export const Portrait = ({ content, name, own, first, sizes }: { content: SiteContent; name: Picture; own?: string | null; first?: boolean; sizes?: string }) =>
  content.photo && content.kind === 'avukat' ? <Photo src={content.photo} name={fullName(content)} /> : <Pic name={name} own={own} first={first} sizes={sizes} />;

/** Girişinde avukatın portresi duran tasarımlar; portre varsa geniş fotoğrafa yer kalmaz. */
const PORTRAIT_HERO = ['paraf', 'satir', 'sahaf', 'derkenar', 'capraz', 'portre'];
/** Avukatın geniş fotoğrafının bu tasarımda durduğu yer; yoksa null. */
export function scenePlace(key: string, { kind, photo, posts }: Pick<SiteContent, 'kind' | 'photo' | 'posts'>): 'hero' | 'about' | null {
  const portrait = kind === 'avukat' && Boolean(photo);
  if (key === 'kenar') return portrait ? null : 'about';
  if (key === 'manset') return posts.length ? null : 'hero';
  return PORTRAIT_HERO.includes(key) && portrait ? null : 'hero';
}
