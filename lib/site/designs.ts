/**
 * Avukat sitelerinin tasarımları. Bir tasarım kendi giriş düzenini, bölüm düzenini, yazı tiplerini ve
 * renklerini taşır; içerik hepsinde aynıdır, bu yüzden tasarım değişince yazılanlar kaybolmaz.
 */
export const GROUPS = ['Klasik', 'Yalın', 'Kurumsal', 'Yazı ağırlıklı', 'Şehir ve doğa', 'Çağdaş'] as const;

/** bg zemin, fg yazı, ac vurgu (bağlantı ve düğme), dk koyu bant. Üstüne gelen yazı rengi `ink` ile hesaplanır. */
export type Palette = { label: string; bg: string; fg: string; ac: string; dk: string };
const P = {
  cam: { label: 'Çam', bg: '#ffffff', fg: '#17211d', ac: '#1f5a4a', dk: '#12342b' },
  lacivert: { label: 'Lacivert', bg: '#ffffff', fg: '#161c2b', ac: '#24478f', dk: '#101d3d' },
  bordo: { label: 'Bordo', bg: '#fffdf9', fg: '#271a1b', ac: '#8a2338', dk: '#4a1321' },
  krem: { label: 'Krem', bg: '#f8f2e4', fg: '#2a2118', ac: '#7c3f1d', dk: '#3a2415' },
  tas: { label: 'Taş', bg: '#efece5', fg: '#24231f', ac: '#5f5031', dk: '#33302a' },
  murekkep: { label: 'Mürekkep', bg: '#ffffff', fg: '#16181d', ac: '#1d3fae', dk: '#141b3a' },
  siyah: { label: 'Siyah', bg: '#ffffff', fg: '#111111', ac: '#111111', dk: '#111111' },
  petrol: { label: 'Petrol', bg: '#f3f7f7', fg: '#10262a', ac: '#0d6470', dk: '#0a3a43' },
  kiremit: { label: 'Kiremit', bg: '#fffaf5', fg: '#2a1c15', ac: '#a4401f', dk: '#57210f' },
  zeytin: { label: 'Zeytin', bg: '#f6f5ea', fg: '#23261a', ac: '#56651f', dk: '#2f3a17' },
  gece: { label: 'Gece', bg: '#0e1630', fg: '#eef1fa', ac: '#f0c674', dk: '#070c1d' },
  antrasit: { label: 'Antrasit', bg: '#f5f6f7', fg: '#1c2126', ac: '#38485a', dk: '#22282f' },
  gok: { label: 'Gök', bg: '#ffffff', fg: '#12222f', ac: '#0f6396', dk: '#0c3c5c' },
  turkuaz: { label: 'Turkuaz', bg: '#fffcf6', fg: '#13292a', ac: '#0b6d6b', dk: '#084543' },
  mor: { label: 'Mor', bg: '#ffffff', fg: '#221a33', ac: '#5d34a5', dk: '#2f1a5c' },
  kobalt: { label: 'Kobalt', bg: '#ffffff', fg: '#121a33', ac: '#1746b8', dk: '#0e2a75' },
  asi: { label: 'Aşı', bg: '#fdf6ec', fg: '#2c1a14', ac: '#9c3a27', dk: '#5c1f15' },
  fener: { label: 'Fener', bg: '#1d1510', fg: '#f6ead8', ac: '#f3b95f', dk: '#120c08' },
  turuncu: { label: 'Turuncu', bg: '#23262b', fg: '#f3f3f1', ac: '#ff9a4d', dk: '#17191d' },
  kirmizi: { label: 'Kırmızı', bg: '#f7f0e2', fg: '#17130f', ac: '#b8231b', dk: '#17130f' },
  klasor: { label: 'Klasör', bg: '#fbf4dd', fg: '#23200f', ac: '#6d5600', dk: '#23200f' },
  kraft: { label: 'Kraft', bg: '#f4ead8', fg: '#2a2116', ac: '#2e6045', dk: '#2b3a2c' },
  sis: { label: 'Sis', bg: '#eef2f0', fg: '#18231f', ac: '#2c5f4d', dk: '#16302a' },
  pas: { label: 'Pas', bg: '#f7f8fa', fg: '#151d2b', ac: '#a03f13', dk: '#16294a' },
} satisfies Record<string, Palette>;
export type PaletteKey = keyof typeof P;
export const PALETTES: Record<PaletteKey, Palette> = P;

/** `css` adı site-fonts.css içindeki aileyle aynıdır. */
export const FONTS = {
  manrope: 'Manrope', inter: 'Inter', kaynak: "'Source Serif 4'", cormorant: "'Site Cormorant'", fraunces: "'Site Fraunces'", bodoni: "'Site Bodoni'",
  newsreader: "'Site Newsreader'", archivo: "'Site Archivo'", syne: "'Site Syne'", space: "'Site Space Grotesk'", bricolage: "'Site Bricolage'",
  figtree: "'Site Figtree'", cinzel: "'Site Cinzel'", playfair: "'Site Playfair'", oswald: "'Site Oswald'", slab: "'Site Roboto Slab'",
  marcellus: "'Site Marcellus'", mono: "'Site Plex Mono'", barlow: "'Site Barlow Condensed'", caslon: "'Site Libre Caslon'",
} as const;
export type FontKey = keyof typeof FONTS;
const SANS: readonly FontKey[] = ['manrope', 'inter', 'archivo', 'syne', 'space', 'bricolage', 'figtree', 'oswald', 'barlow'];
export const fontStack = (key: FontKey) => `${FONTS[key]}, ${key === 'mono' ? 'monospace' : SANS.includes(key) ? 'Arial, sans-serif' : 'Georgia, serif'}`;

export type Section = 'about' | 'areas' | 'posts' | 'team';
export type AboutView = 'two' | 'big' | 'facts' | 'plain';
export type AreaView = 'grid' | 'rows' | 'table' | 'cols' | 'open' | 'words' | 'boxes' | 'side';
export type PostView = 'cards' | 'rows' | 'lead' | 'table' | 'quotes';
export type ContactView = 'band' | 'plain' | 'card' | 'huge';
export type NavView = 'line' | 'center' | 'dark' | 'boxed' | 'none';

export type Design = {
  key: string;
  label: string;
  group: (typeof GROUPS)[number];
  fit: 'avukat' | 'buro' | 'iki';
  note: string;
  nav: NavView;
  /** Girişten sonraki bölümler, sırasıyla. Girişin zaten gösterdiği bölüm burada yer almaz. */
  order: readonly Section[];
  about: AboutView;
  areas: AreaView;
  posts: PostView;
  contact: ContactView;
  head: FontKey;
  body: FontKey;
  weight: number;
  /** İlki tasarımın kendi rengidir. */
  palettes: readonly [PaletteKey, PaletteKey, PaletteKey];
};

type Row = [key: string, label: string, fit: Design['fit'], note: string, nav: NavView, order: string, views: string, head: FontKey, body: FontKey, weight: number, palettes: string];
const SECTIONS: Record<string, Section> = { h: 'about', f: 'areas', y: 'posts', e: 'team' };

/** Sıra kodu: h hakkımda, f faaliyet alanları, y yayınlar, e ekip. */
const rows: Record<Design['group'], Row[]> = {
  Klasik: [
    ['cinar', 'Çınar', 'avukat', 'Solda ad, sağda kitaplık ve lamba', 'line', 'hfye', 'two grid cards band', 'kaynak', 'manrope', 400, 'cam lacivert bordo'],
    ['revak', 'Revak', 'avukat', 'Kemerli pencere içinde fotoğraf', 'center', 'hfye', 'big cols rows plain', 'cormorant', 'figtree', 500, 'tas zeytin bordo'],
    ['sutun', 'Sütun', 'buro', 'Adliye sütunları arasında faaliyet alanları', 'line', 'hefy', 'two open lead band', 'marcellus', 'inter', 400, 'lacivert tas cam'],
    ['kunye', 'Künye', 'avukat', 'Çerçeve içinde ad ve sicil', 'none', 'fhye', 'plain words table card', 'cinzel', 'kaynak', 500, 'bordo krem lacivert'],
    ['mermer', 'Mermer', 'buro', 'Tam genişlikte ad, altında ince çizgili bilgiler', 'line', 'hfey', 'plain side rows huge', 'bodoni', 'inter', 500, 'antrasit cam bordo'],
    ['avlu', 'Avlu', 'buro', 'Avlu çizimi üstünde ortalanmış ad', 'center', 'fhey', 'two boxes cards plain', 'playfair', 'figtree', 500, 'zeytin kiremit tas'],
    ['paraf', 'Paraf', 'avukat', 'Antetli kâğıt üstünde kısa tanıtım yazısı', 'none', 'fye', 'plain side quotes card', 'newsreader', 'newsreader', 400, 'murekkep bordo cam'],
  ],
  Yalın: [
    ['kursun', 'Kurşun', 'avukat', 'Yalnızca çok büyük soyadı', 'line', 'hfye', 'big words table huge', 'archivo', 'archivo', 800, 'siyah kobalt kiremit'],
    ['satir', 'Satır', 'avukat', 'Bütün bilgiler tek sütunda, satır satır', 'none', 'fye', 'plain rows rows plain', 'inter', 'inter', 500, 'antrasit siyah petrol'],
    ['pencere', 'Pencere', 'avukat', 'Üstte geniş boşluk, altta küçük fotoğraf', 'line', 'hfye', 'big table quotes plain', 'figtree', 'figtree', 400, 'petrol antrasit mor'],
    ['cizgi', 'Çizgi', 'buro', 'İnce çizgilerle ayrılmış üç sütun', 'boxed', 'feyh', 'two cols cards plain', 'caslon', 'manrope', 400, 'kiremit lacivert cam'],
    ['kart', 'Kart', 'avukat', 'Ortada büyük bir kartvizit', 'none', 'hfye', 'two boxes cards card', 'marcellus', 'manrope', 400, 'cam lacivert bordo'],
    ['liste', 'Liste', 'buro', 'Faaliyet alanları büyük satırlar hâlinde', 'line', 'hey', 'facts rows table band', 'fraunces', 'figtree', 400, 'krem siyah zeytin'],
    ['kenar', 'Kenar', 'avukat', 'Sabit sol sütunda ad ve menü', 'none', 'hfye', 'plain table rows plain', 'manrope', 'manrope', 600, 'lacivert cam bordo'],
  ],
  Kurumsal: [
    ['kule', 'Kule', 'buro', 'Gece şehir manzarası üstünde büro adı', 'dark', 'hfey', 'two grid cards band', 'figtree', 'figtree', 500, 'gok lacivert petrol'],
    ['meydan', 'Meydan', 'buro', 'Üstte geniş şehir bandı, altta iki sütun', 'line', 'fehy', 'facts cols lead band', 'manrope', 'inter', 500, 'gok kiremit cam'],
    ['atlas', 'Atlas', 'buro', 'Koyu menü, alanlar tablo düzeninde', 'dark', 'hey', 'two table table band', 'slab', 'inter', 400, 'lacivert antrasit cam'],
    ['mozaik', 'Mozaik', 'buro', 'Ad, fotoğraf, alanlar ve iletişim ayrı karelerde', 'none', 'hfey', 'big open cards plain', 'bricolage', 'figtree', 600, 'petrol zeytin asi'],
    ['ortak', 'Ortak', 'buro', 'Avukatların fotoğrafları yan yana', 'center', 'fhy', 'two side rows band', 'cormorant', 'inter', 600, 'antrasit bordo cam'],
    ['merdiven', 'Merdiven', 'buro', 'Basamak gibi kayan bloklar', 'line', 'hey', 'two rows cards huge', 'space', 'inter', 500, 'cam kobalt kiremit'],
    ['pafta', 'Pafta', 'buro', 'Mimari çizim çizgileri üstünde ad', 'boxed', 'hfey', 'facts table table card', 'mono', 'inter', 400, 'kobalt siyah petrol'],
  ],
  'Yazı ağırlıklı': [
    ['manset', 'Manşet', 'avukat', 'Gazete ön sayfası, en yeni yazı manşette', 'none', 'fhe', 'plain words table plain', 'playfair', 'kaynak', 700, 'krem siyah tas'],
    ['sahaf', 'Sahaf', 'avukat', 'Açık kitap, sağ sayfada içindekiler', 'none', 'hfye', 'plain rows rows card', 'cormorant', 'newsreader', 600, 'krem bordo zeytin'],
    ['dergi', 'Dergi', 'buro', 'Büyük kapak ve üstünde yazı başlıkları', 'none', 'yfhe', 'big words lead huge', 'bodoni', 'figtree', 700, 'asi kobalt zeytin'],
    ['arsiv', 'Arşiv', 'buro', 'Yıllara göre dizilmiş yayın listesi', 'line', 'fhe', 'two side table band', 'barlow', 'inter', 600, 'klasor antrasit petrol'],
    ['derkenar', 'Derkenar', 'avukat', 'Metin ortada, kısa notlar kenarda', 'none', 'fye', 'plain side quotes plain', 'newsreader', 'newsreader', 500, 'kirmizi murekkep cam'],
    ['cilt', 'Cilt', 'buro', 'Kitap sırtları, her biri bir alan', 'line', 'hfey', 'two rows cards band', 'marcellus', 'kaynak', 400, 'bordo cam lacivert'],
    ['ekran', 'Ekran', 'avukat', 'Yayın önde, listesi yanında', 'line', 'hfe', 'two grid cards plain', 'syne', 'inter', 700, 'turuncu gece fener'],
  ],
  'Şehir ve doğa': [
    ['bogaz', 'Boğaz', 'iki', 'Köprü ve vapur çizimi', 'line', 'hfye', 'two grid cards band', 'fraunces', 'manrope', 500, 'gok turkuaz lacivert'],
    ['kordon', 'Kordon', 'iki', 'Sahil ve saat kulesi', 'center', 'fhye', 'big boxes rows band', 'bricolage', 'bricolage', 600, 'turkuaz kiremit gok'],
    ['kale', 'Kale', 'iki', 'Tepede kale ve eski evler', 'line', 'hyfe', 'facts side lead plain', 'slab', 'kaynak', 500, 'kiremit tas zeytin'],
    ['zeytinlik', 'Zeytinlik', 'avukat', 'Zeytin ağaçları ve taş duvar', 'none', 'hfye', 'big open quotes plain', 'fraunces', 'figtree', 400, 'zeytin tas cam'],
    ['yayla', 'Yayla', 'avukat', 'Sisli dağlar ve çam ormanı', 'dark', 'hfye', 'two rows cards huge', 'marcellus', 'figtree', 400, 'sis petrol antrasit'],
    ['liman', 'Liman', 'buro', 'Vinçler ve gemiler', 'line', 'fhey', 'two table cards band', 'oswald', 'inter', 500, 'pas lacivert petrol'],
    ['cumba', 'Cumba', 'avukat', 'Cumbalı eski ev cepheleri', 'center', 'hfye', 'plain cols rows card', 'caslon', 'figtree', 400, 'asi turkuaz zeytin'],
  ],
  Çağdaş: [
    ['afis', 'Afiş', 'avukat', 'Büyük geometrik şekillerle afiş görünümü', 'line', 'hfye', 'big words lead huge', 'archivo', 'archivo', 900, 'kirmizi kobalt zeytin'],
    ['capraz', 'Çapraz', 'avukat', 'Eğik kesilmiş fotoğraf', 'line', 'hfye', 'two boxes cards band', 'syne', 'figtree', 700, 'mor petrol kiremit'],
    ['portre', 'Portre', 'avukat', 'Fotoğraf tam boy, ad üstüne biner', 'line', 'hfye', 'big side rows plain', 'playfair', 'manrope', 500, 'antrasit bordo cam'],
    ['dosya', 'Dosya', 'buro', 'Klasör sekmeleri menü yerine geçer', 'none', 'hfey', 'facts open table card', 'mono', 'manrope', 400, 'kraft klasor antrasit'],
    ['harita', 'Harita', 'iki', 'Çizim harita ve adres', 'line', 'fhye', 'two grid rows plain', 'space', 'space', 500, 'sis gok kiremit'],
    ['cini', 'Çini', 'iki', 'Çini deseninden geniş bir şerit', 'center', 'hfye', 'plain cols cards band', 'cormorant', 'figtree', 600, 'kobalt turkuaz bordo'],
    ['fener', 'Fener', 'avukat', 'Koyu sayfada tek ışık altında ad', 'line', 'hfye', 'big open quotes card', 'caslon', 'inter', 400, 'fener gece turuncu'],
  ],
};

export const DESIGNS: readonly Design[] = GROUPS.flatMap((group) =>
  rows[group].map(([key, label, fit, note, nav, order, views, head, body, weight, palettes]) => {
    const [about, areas, posts, contact] = views.split(' ') as [AboutView, AreaView, PostView, ContactView];
    return { key, label, group, fit, note, nav, order: [...order].map((code) => SECTIONS[code]), about, areas, posts, contact, head, body, weight, palettes: palettes.split(' ') as unknown as Design['palettes'] };
  }),
);
const byKey = new Map(DESIGNS.map((design) => [design.key, design]));
/** Kaldırılmış ya da bozuk bir tasarım adı siteyi düşürmez, ilk tasarım açılır. */
export const designOf = (key: string | null | undefined): Design => byKey.get(key ?? '') ?? DESIGNS[0];

const channel = (value: number) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const rgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map((value) => channel(value / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};
export const mix = (a: string, b: string, share: number) =>
  '#' + rgb(a).map((value, at) => Math.round(value * share + rgb(b)[at] * (1 - share)).toString(16).padStart(2, '0')).join('');
/** Zeminin üstünde okunan yazı rengi. */
export const ink = (ground: string) => (contrast(ground, '#ffffff') >= contrast(ground, '#14161a') ? '#ffffff' : '#14161a');

export function colors({ bg, fg, ac, dk }: Palette) {
  return { bg, fg, ac, dk, on: ink(ac), ondk: ink(dk), mut: mix(fg, bg, 0.72), soft: mix(ac, bg, 0.09), ln: mix(fg, bg, 0.2) };
}
export type Colors = ReturnType<typeof colors>;
