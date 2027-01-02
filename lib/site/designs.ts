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
  ladin: { label: 'Ladin', bg: '#fbfaf6', fg: '#19211e', ac: '#1f4d3d', dk: '#0f261f' },
  deniz: { label: 'Derin mavi', bg: '#ffffff', fg: '#131b29', ac: '#1f3b6b', dk: '#0b1a31' },
  visne: { label: 'Vişne', bg: '#fbf8f4', fg: '#24181a', ac: '#6f1f2e', dk: '#2e0e16' },
  traverten: { label: 'Traverten', bg: '#f5f0e7', fg: '#262019', ac: '#6a4d28', dk: '#2a2219' },
  kemik: { label: 'Kemik', bg: '#f8f7f4', fg: '#17181a', ac: '#3a4046', dk: '#16181b' },
  gol: { label: 'Göl', bg: '#f5f6f3', fg: '#14201f', ac: '#1d5551', dk: '#0e2523' },
  sedef: { label: 'Sedef', bg: '#fafaf8', fg: '#20242a', ac: '#465660', dk: '#252b30' },
  bakir: { label: 'Bakır', bg: '#fbf9f5', fg: '#201c1a', ac: '#8f4325', dk: '#1e1815' },
  tutun: { label: 'Tütün', bg: '#faf6ee', fg: '#2a1f16', ac: '#74501f', dk: '#1c120b' },
  grafit: { label: 'Grafit', bg: '#f4f4f1', fg: '#191a1c', ac: '#33373c', dk: '#141517' },
  geceyarisi: { label: 'Gece mavisi', bg: '#ffffff', fg: '#10161f', ac: '#1c4a7d', dk: '#0a111c' },
  gunbatimi: { label: 'Gün batımı', bg: '#fdfaf5', fg: '#221d1a', ac: '#9a4327', dk: '#2b1d18' },
  celik: { label: 'Çelik', bg: '#f7f9fa', fg: '#131c22', ac: '#1d5268', dk: '#0d222d' },
  murdum: { label: 'Mürdüm', bg: '#faf8f7', fg: '#241c22', ac: '#5e2b45', dk: '#2a1320' },
  buz: { label: 'Buz', bg: '#f5f8f9', fg: '#15222a', ac: '#2b5a72', dk: '#12262f' },
  ozalit: { label: 'Ozalit', bg: '#f6f8fb', fg: '#101a33', ac: '#1f46a8', dk: '#0d1d4a' },
  gazete: { label: 'Gazete', bg: '#f6f2e8', fg: '#1a1815', ac: '#7f2119', dk: '#1a1815' },
  kapak: { label: 'Kapak', bg: '#fbfaf8', fg: '#15161c', ac: '#24409a', dk: '#101735' },
  mese: { label: 'Meşe', bg: '#f9f6f0', fg: '#221c15', ac: '#7a4b1f', dk: '#21180f' },
  parsomen: { label: 'Parşömen', bg: '#f8f4eb', fg: '#241b18', ac: '#7b2029', dk: '#351012' },
  studyo: { label: 'Stüdyo', bg: '#12151b', fg: '#eef0f3', ac: '#e9b36a', dk: '#0a0c10' },
  bogazici: { label: 'Boğaziçi', bg: '#f7fafb', fg: '#10202b', ac: '#14597a', dk: '#0b2a3d' },
  imbat: { label: 'İmbat', bg: '#fdf9f4', fg: '#27211d', ac: '#a0472a', dk: '#1f3238' },
  saritas: { label: 'Sarı taş', bg: '#fcf7ef', fg: '#2a2018', ac: '#8f4b1c', dk: '#33221a' },
  zeytindali: { label: 'Zeytin dalı', bg: '#f7f6f1', fg: '#24271d', ac: '#55602f', dk: '#262b1a' },
  tasyesil: { label: 'Taş yeşili', bg: '#f5f6f2', fg: '#1d2420', ac: '#4c6150', dk: '#1f2b25' },
  rihtim: { label: 'Rıhtım', bg: '#f7f8f8', fg: '#141d21', ac: '#a63f1d', dk: '#15252b' },
  balat: { label: 'Balat', bg: '#fdf8f1', fg: '#20211f', ac: '#0f6579', dk: '#12333c' },
  deri: { label: 'Deri', bg: '#f9f6f2', fg: '#231c17', ac: '#8a4826', dk: '#1a1411' },
  kabartma: { label: 'Kabartma', bg: '#f5f7f4', fg: '#14231f', ac: '#2d6156', dk: '#15312c' },
  iznik: { label: 'İznik', bg: '#fdfcf8', fg: '#141c30', ac: '#1d3f94', dk: '#10204d' },
  lamba: { label: 'Lamba', bg: '#0e1511', fg: '#f3ecdd', ac: '#e6bd76', dk: '#080d0a' },
  adacayi: { label: 'Adaçayı', bg: '#f6f6f0', fg: '#1f251e', ac: '#47573a', dk: '#212a1e' },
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
    ['cinar', 'Çınar', 'avukat', 'Solda ad, sağda deri ciltli kitaplık', 'line', 'hfye', 'two grid cards band', 'kaynak', 'manrope', 400, 'ladin deniz visne'],
    ['revak', 'Revak', 'avukat', 'Kemer içinde güneşli revak, üstünde büyük ad', 'center', 'hfye', 'big cols rows plain', 'cormorant', 'figtree', 500, 'traverten adacayi visne'],
    ['sutun', 'Sütun', 'buro', 'Tam ekran sütunlu galeri, üstünde büro adı', 'line', 'hefy', 'two open lead band', 'marcellus', 'inter', 400, 'deniz traverten ladin'],
    ['kunye', 'Künye', 'avukat', 'Koyu zeminde altın çerçeve ve baş harfler', 'none', 'fhye', 'plain words table card', 'cinzel', 'kaynak', 500, 'visne deniz ladin'],
    ['mermer', 'Mermer', 'buro', 'Mermer üstünde çok büyük ad', 'line', 'hfey', 'plain side rows huge', 'bodoni', 'inter', 500, 'kemik ladin visne'],
    ['avlu', 'Avlu', 'buro', 'Havuzlu avlu, üstüne binen ad kartı', 'center', 'fhey', 'two boxes cards plain', 'playfair', 'figtree', 500, 'adacayi traverten deniz'],
    ['paraf', 'Paraf', 'avukat', 'Solda çalışma masası, sağda imzalı mektup', 'none', 'fye', 'plain side quotes card', 'newsreader', 'newsreader', 400, 'kemik visne deniz'],
  ],
  Yalın: [
    ['kursun', 'Kurşun', 'avukat', 'Çok büyük soyadı ve siyah beyaz yapı', 'line', 'hfye', 'big words table huge', 'archivo', 'archivo', 800, 'siyah deniz visne'],
    ['satir', 'Satır', 'avukat', 'Solda satır satır bilgiler, sağda Themis heykeli', 'none', 'fye', 'plain rows rows band', 'inter', 'inter', 500, 'gol kemik visne'],
    ['pencere', 'Pencere', 'avukat', 'Bembeyaz odada aralık kapı ve geniş boşluk', 'line', 'hfye', 'big table quotes band', 'figtree', 'figtree', 400, 'sedef deniz ladin'],
    ['cizgi', 'Çizgi', 'buro', 'İnce çizgilerle ayrılmış üç sütun, ortada cam koridor', 'boxed', 'fhey', 'two boxes cards band', 'caslon', 'manrope', 400, 'bakir deniz ladin'],
    ['kart', 'Kart', 'avukat', 'Eski kitapların önünde büyük bir kartvizit', 'none', 'hfye', 'two grid rows band', 'marcellus', 'manrope', 400, 'tutun ladin visne'],
    ['liste', 'Liste', 'buro', 'Solda büro, sağda büyük satırlarla faaliyet alanları', 'line', 'hey', 'facts rows table huge', 'fraunces', 'figtree', 400, 'grafit traverten ladin'],
    ['kenar', 'Kenar', 'avukat', 'Koyu sol sütunda ad ve menü, sağda kitaplık', 'none', 'hfye', 'plain table rows band', 'manrope', 'manrope', 500, 'deniz ladin visne'],
  ],
  Kurumsal: [
    ['kule', 'Kule', 'buro', 'Gökdelenlerin üstünde büyük büro adı', 'line', 'hfey', 'two grid lead band', 'figtree', 'figtree', 500, 'geceyarisi grafit gol'],
    ['meydan', 'Meydan', 'buro', 'Üstte büro adı, altında boydan boya Galata manzarası', 'line', 'fehy', 'two cols cards band', 'manrope', 'inter', 500, 'gunbatimi deniz gol'],
    ['atlas', 'Atlas', 'buro', 'Solda büro adı, sağda cam yapı, altında alanlar tablosu', 'line', 'hey', 'two table table band', 'newsreader', 'inter', 400, 'celik geceyarisi ladin'],
    ['mozaik', 'Mozaik', 'buro', 'Ad, ofis fotoğrafları, menü ve iletişim ayrı karelerde', 'none', 'hfey', 'big grid cards band', 'bricolage', 'figtree', 500, 'petrol adacayi bakir'],
    ['ortak', 'Ortak', 'buro', 'Toplantı odasının önünde yan yana avukat portreleri', 'center', 'fhy', 'two side rows band', 'marcellus', 'figtree', 400, 'murdum deniz ladin'],
    ['merdiven', 'Merdiven', 'buro', 'Basamaklı beyaz yapı ve basamak gibi kayan alanlar', 'line', 'hey', 'two rows cards huge', 'archivo', 'inter', 500, 'buz grafit gunbatimi'],
    ['pafta', 'Pafta', 'buro', 'Mimari ölçü çizgileri, tuğla yapı ve köşede künye', 'boxed', 'hfey', 'two table table band', 'space', 'inter', 500, 'ozalit grafit gol'],
  ],
  'Yazı ağırlıklı': [
    ['manset', 'Manşet', 'avukat', 'Gazete ön sayfası, en yeni yazı manşette', 'none', 'fhe', 'plain words table band', 'playfair', 'kaynak', 700, 'gazete kemik adacayi'],
    ['sahaf', 'Sahaf', 'avukat', 'Açık kitap: solda eski kütüphane, sağda ad ve içindekiler', 'none', 'hfye', 'two rows rows band', 'cormorant', 'newsreader', 500, 'tutun ladin visne'],
    ['dergi', 'Dergi', 'buro', 'Dergi açılış sayfası: büyük başlık, kapak fotoğrafı, yazı başlıkları', 'none', 'yfhe', 'big words lead huge', 'bodoni', 'figtree', 500, 'kapak visne ladin'],
    ['arsiv', 'Arşiv', 'buro', 'Solda eski kartotek dolabı, sağda yıllara göre yayın listesi', 'line', 'fhe', 'two side table band', 'barlow', 'inter', 600, 'mese grafit celik'],
    ['derkenar', 'Derkenar', 'avukat', 'Kitap sayfası gibi metin, kenarda kısa notlar', 'none', 'fye', 'plain side quotes band', 'newsreader', 'newsreader', 400, 'traverten kemik visne'],
    ['cilt', 'Cilt', 'buro', 'Yüz yıllık kitap sırtları, üstünde yaldızlı etikette ad', 'line', 'hfey', 'two rows cards band', 'caslon', 'kaynak', 400, 'parsomen deniz ladin'],
    ['ekran', 'Ekran', 'avukat', 'Karanlık kayıt stüdyosu, önde son video ve yazılar', 'line', 'hfe', 'two grid cards band', 'syne', 'inter', 600, 'studyo gece fener'],
  ],
  'Şehir ve doğa': [
    ['bogaz', 'Boğaz', 'iki', 'Köprü ve vapurlarla boydan boya Boğaz', 'line', 'hfye', 'two grid cards band', 'fraunces', 'manrope', 400, 'bogazici deniz gunbatimi'],
    ['kordon', 'Kordon', 'iki', 'İzmir: Kordon, Saat Kulesi ve körfez yan yana', 'center', 'fhye', 'big boxes rows band', 'figtree', 'figtree', 500, 'imbat bogazici zeytindali'],
    ['kale', 'Kale', 'iki', 'Mardin kalesi ve taş evler, gökyüzünde ad', 'line', 'hyfe', 'two side lead band', 'marcellus', 'kaynak', 400, 'saritas traverten zeytindali'],
    ['zeytinlik', 'Zeytinlik', 'avukat', 'Açık gökyüzünde tek başına zeytin ağacı', 'line', 'hfye', 'big open quotes band', 'cormorant', 'figtree', 500, 'zeytindali traverten ladin'],
    ['yayla', 'Yayla', 'avukat', 'Sisin içinden çıkan Karadeniz yaylası', 'line', 'hfye', 'two rows cards band', 'marcellus', 'figtree', 400, 'sis tasyesil grafit'],
    ['liman', 'Liman', 'buro', 'Yukarıdan yük gemisi ve vinçler', 'line', 'fhey', 'two table cards band', 'barlow', 'inter', 600, 'rihtim deniz celik'],
    ['cumba', 'Cumba', 'avukat', 'Balat’ın cumbalı evleri, üç ayrı pencere gibi', 'line', 'hfye', 'plain cols rows band', 'caslon', 'figtree', 400, 'balat asi zeytindali'],
  ],
  Çağdaş: [
    ['afis', 'Afiş', 'avukat', 'Tek renkli dev afiş, ad sayfa boyunca', 'line', 'hfye', 'big words lead huge', 'archivo', 'archivo', 800, 'kirmizi kobalt zeytin'],
    ['capraz', 'Çapraz', 'avukat', 'Eğik kesilmiş sütunlu adliye fotoğrafı', 'line', 'hfye', 'two boxes cards band', 'syne', 'figtree', 600, 'deniz visne ladin'],
    ['portre', 'Portre', 'avukat', 'Koyu sahnede tam boy fotoğraf, ad üstüne biner', 'line', 'hfye', 'big side rows band', 'playfair', 'manrope', 400, 'deri grafit ladin'],
    ['dosya', 'Dosya', 'buro', 'Bağlanmış dosyaların önünde sekmeli klasör', 'none', 'hfey', 'facts open table band', 'slab', 'manrope', 500, 'kraft klasor antrasit'],
    ['harita', 'Harita', 'iki', 'Kabartma harita, önünde adres kartı', 'line', 'fhye', 'two grid rows band', 'space', 'space', 500, 'kabartma celik gunbatimi'],
    ['cini', 'Çini', 'iki', 'İki yanda İznik çinisi pano, ortada ad', 'center', 'hfye', 'plain cols cards band', 'cormorant', 'figtree', 500, 'iznik turkuaz visne'],
    ['fener', 'Fener', 'avukat', 'Karanlıkta yeşil banker lambası', 'line', 'hfye', 'big open quotes band', 'caslon', 'inter', 400, 'lamba fener gece'],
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

/** Ana sayfa dışındaki sayfaların renk ve yazı tipi. */
export const siteStyle = (key: string, palette: number) => {
  const design = designOf(key);
  const tones = colors(PALETTES[design.palettes[palette] ?? design.palettes[0]]);
  return { ...Object.fromEntries(Object.entries(tones).map(([name, value]) => [`--${name}`, value])), '--head': fontStack(design.head), '--body': fontStack(design.body), '--w': design.weight, '--z': 1 };
};
