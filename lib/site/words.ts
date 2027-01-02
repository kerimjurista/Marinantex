/** Ziyaretçinin gördüğü sabit metinler. Avukatın kendi yazdıkları burada değildir, onları avukat iki dilde de kendisi yazar. */
export const LANGS = ['tr', 'en'] as const;
export type Lang = (typeof LANGS)[number];

const TR = {
  menu: 'Menü', siteMenu: 'Site menüsü', home: 'Ana sayfa', about: 'Hakkımda', aboutOffice: 'Hakkımızda', areas: 'Faaliyet alanları', posts: 'Yayınlar', team: 'Ekip', teamOffice: 'Ekibimiz', contact: 'İletişim',
  contactGo: 'İletişim bilgileri', contents: 'İçindekiler', professional: 'Mesleki bilgiler', career: 'Kariyer', newsletter: 'E-bülten',
  bar: 'Baro', registry: 'Baro sicil no', registryShort: 'Sicil\u00a0No:', start: 'Mesleğe başlama', school: 'Üniversite', languages: 'Yabancı dil',
  phone: 'Telefon', email: 'E-posta', address: 'Adres', map: 'Haritada aç', write: 'Mesaj yazın',
  allPosts: 'Tüm yayınlar', otherPosts: 'Diğer yayınlar', searchIn: 'Yazılarda ara', type: 'Tür', area: 'Alan', year: 'Yıl', all: 'Tümü', show: 'Göster', newer: 'Daha yeni', older: 'Daha eski', page: 'Sayfa', postPages: 'Yayın sayfaları',
  none: 'Aramanıza uyan yazı bulunamadı.', showAll: 'Tüm yayınları göster', empty: 'Henüz yayınlanmış bir yazı yok.',
  pdf: 'PDF olarak indir', openVideo: 'Videoyu aç', when: 'Zaman ve yer:', noAdvice: 'Bu yazı genel bilgi verir, hukuki görüş yerine geçmez.', source: 'Kaynak', notes: 'Dipnotlar', table: 'Tablo', toText: 'dipnotun metindeki yerine dön', note: 'dipnot',
  general: 'Bu sitedeki bilgiler genel niteliktedir, hukuki görüş yerine geçmez.', legal: 'Yasal uyarı', report: 'İçeriği bildir', privacy: 'Gizlilik', made: 'Lexlieu ile hazırlandı', back: 'Siteye dön',
  personPosts: 'Yazıları', allTeam: 'Tüm ekip', subscribe: 'E-bültene abone ol', subscribeText: 'Yeni yayınlar e-postanıza gelsin.', applyTo: 'Başvuru', jobs: 'Açık pozisyonlar', place: 'Yer', until: 'Son başvuru', missing: 'Bu sayfa bulunamadı', missingBack: 'Sitenin girişine dön',
};
const EN: typeof TR = {
  menu: 'Menu', siteMenu: 'Site menu', home: 'Home', about: 'About', aboutOffice: 'About us', areas: 'Practice areas', posts: 'Publications', team: 'Team', teamOffice: 'Our team', contact: 'Contact',
  contactGo: 'Contact details', contents: 'Contents', professional: 'Professional details', career: 'Careers', newsletter: 'Newsletter',
  bar: 'Bar', registry: 'Bar registration no', registryShort: 'Registration\u00a0No:', start: 'Practising since', school: 'University', languages: 'Languages',
  phone: 'Phone', email: 'Email', address: 'Address', map: 'Open in maps', write: 'Write a message',
  allPosts: 'All publications', otherPosts: 'Other publications', searchIn: 'Search publications', type: 'Type', area: 'Practice area', year: 'Year', all: 'All', show: 'Show', newer: 'Newer', older: 'Older', page: 'Page', postPages: 'Publication pages',
  none: 'No publications match your search.', showAll: 'Show all publications', empty: 'Nothing has been published yet.',
  pdf: 'Download as PDF', openVideo: 'Open the video', when: 'Time and place:', noAdvice: 'This text gives general information and is not legal advice.', source: 'Source', notes: 'Notes', table: 'Table', toText: 'back to the text', note: 'note',
  general: 'The information on this site is general and is not legal advice.', legal: 'Legal notice', report: 'Report content', privacy: 'Privacy', made: 'Made with Lexlieu', back: 'Back to the site',
  personPosts: 'Publications', allTeam: 'The whole team', subscribe: 'Subscribe to the newsletter', subscribeText: 'Receive new publications by email.', applyTo: 'Applications', jobs: 'Open positions', place: 'Location', until: 'Apply by', missing: 'Page not found', missingBack: 'Go to the home page',
};
export const words = (lang: Lang) => (lang === 'en' ? EN : TR);

const TYPES: Record<string, string> = { Makale: 'Article', 'Hukuki gelişme': 'Legal update', Bülten: 'Bulletin', Video: 'Video', Etkinlik: 'Event' };
export const typeLabel = (type: string, lang: Lang) => (lang === 'en' ? (TYPES[type] ?? type) : type);

/** Unvanın karşılığı. Yönetmeliğin izin verdiği avukatlık ve akademik unvanların dışına çıkmaz. */
const TITLES: Record<string, string> = { Avukat: 'Attorney', 'Av.': 'Attorney', 'Dr. Av.': 'Attorney Dr.', 'Doç. Dr.': 'Assoc. Prof.', 'Prof. Dr.': 'Prof.', 'Stj. Av.': 'Trainee Attorney' };
export const titleLabel = (title: string, lang: Lang) => (lang === 'en' ? (TITLES[title] ?? title) : title);

/** "İstanbul 2 No’lu Barosu" → "Istanbul No. 2 Bar Association". Tanınmayan yazılış olduğu gibi kalır. */
export function barLabel(bar: string, lang: Lang): string {
  const found = lang === 'en' && /^(.+?)(?: (\d) ?no[’'.]?lu)? barosu(?: başkanlığı)?$/iu.exec(bar.trim());
  if (!found) return bar;
  return `${found[1].replace(/İ/g, 'I')}${found[2] ? ` No. ${found[2]}` : ''} Bar Association`;
}

type Page = 'home' | 'posts' | 'team' | 'legal' | 'privacy' | 'career' | 'newsletter' | 'confirm' | 'leave' | 'report' | 'contact' | 'page';
const PATHS: Record<Page, [tr: string, en: string]> = {
  home: ['/', '/en'], posts: ['/yayinlar', '/en/publications'], team: ['/ekip', '/en/team'], legal: ['/yasal-uyari', '/en/legal-notice'], privacy: ['/gizlilik', '/en/privacy'], career: ['/kariyer', '/en/careers'],
  newsletter: ['/bulten', '/en/newsletter'], confirm: ['/bulten/onay', '/en/newsletter/confirm'], leave: ['/bulten/cik', '/en/newsletter/leave'], report: ['/bildir', '/en/report'], contact: ['/iletisim', '/en/contact'], page: ['/sayfa', '/en/page'],
};
export const sitePage = (page: Page, lang: Lang, item = '') => PATHS[page][lang === 'en' ? 1 : 0] + (item && `/${item}`);
/** Ana sayfadaki bir bölümün adresi: `/#contact`, `/en#contact`. */
export const homePart = (part: string, lang: Lang) => `${sitePage('home', lang)}#${part}`;
export type FoundPage = { page: Page; lang: Lang; item: string };
/** Ziyaretçinin istediği yolu sayfaya çevirir; bilinmeyen yol null döner. */
export function findPage(path: string): FoundPage | null {
  const clean = path.replace(/\/$/, '') || '/';
  for (const page of Object.keys(PATHS) as Page[])
    for (const lang of LANGS) {
      const base = sitePage(page, lang);
      if (clean === base) return page === 'team' || page === 'page' ? null : { page, lang, item: '' };
      if ((page === 'posts' || page === 'team' || page === 'page') && clean.startsWith(base + '/')) {
        const item = clean.slice(base.length + 1);
        if ((page === 'posts' ? /^[a-z0-9-]{1,90}(\.pdf)?$/ : /^[a-z0-9-]{1,90}$/).test(item)) return { page, lang, item };
      }
    }
  return null;
}
