import { plainName, type SiteDraft } from './draft';
import { findPage, type FoundPage } from './words';

/** Avukat siteleri uygulamadan ayrı bir alan adında durur. middleware.ts içindeki eşleşme de bu adı yazar. */
export const SITE_DOMAIN = 'lexlieu.com';
export const siteUrl = (address: string) => `https://${address}.${SITE_DOMAIN}`;

const ADDRESS = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;
const RESERVED = new Set(['www', 'api', 'app', 'mail', 'admin', 'yonetim', 'destek', 'lexlieu', 'noblerai', 'cdn', 'static', 'ftp', 'smtp', 'imap', 'pop', 'dev', 'test', 'staging', 'blog', 'panel', 'giris', 'login', 'auth', 'baro', 'tbb', 'uyap']);

/** `ad.lexlieu.com` için `ad`; ana adres için boş metin; başka bir sunucu adı için null. */
export function siteHost(host: string | null | undefined): string | null {
  const name = (host ?? '').toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  if (name === SITE_DOMAIN || name === 'www.' + SITE_DOMAIN) return '';
  if (!name.endsWith('.' + SITE_DOMAIN)) return null;
  const label = name.slice(0, -SITE_DOMAIN.length - 1);
  // Geçersiz ad da site sunucusudur: uygulama sayfalarına düşmemeli.
  return ADDRESS.test(label) && !label.startsWith('xn--') ? label : '-';
}

/** Avukatın kendi adresi (www dahil): `adaer.av.tr`; başka bir sunucu adı için null. */
export function ownHost(host: string | null | undefined): { name: string; www: boolean } | null {
  const full = (host ?? '').toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  if (!full.endsWith('.av.tr')) return null;
  const name = full.replace(/^www\.(?=[^.]+\.av\.tr$)/, '');
  return { name: /^[a-z0-9][a-z0-9-]*[a-z0-9]\.av\.tr$/.test(name) ? name : '-', www: name !== full };
}

const LETTERS: Record<string, string> = { ı: 'i', ğ: 'g', ü: 'u', ş: 's', ö: 'o', ç: 'c', ß: 'ss', æ: 'ae', ø: 'o', ł: 'l', đ: 'd' };
export const addressWords = (text: string): string[] =>
  text.toLocaleLowerCase('tr').replace(/[ığüşöçßæøłđ]/g, (letter) => LETTERS[letter]).normalize('NFD').replace(/\p{M}/gu, '').replace(/['’]/g, '').split(/[^a-z0-9]+/).filter(Boolean);

const CITIES = new Set('adana adiyaman afyon afyonkarahisar agri aksaray amasya ankara antalya ardahan artvin aydin balikesir bartin batman bayburt bilecik bingol bitlis bolu burdur bursa canakkale cankiri corum denizli diyarbakir duzce edirne elazig erzincan erzurum eskisehir gaziantep giresun gumushane hakkari hatay igdir isparta istanbul izmir izmit kahramanmaras karabuk karaman kars kastamonu kayseri kilis kirikkale kirklareli kirsehir kocaeli konya kutahya malatya manisa maras mardin mersin mugla mus nevsehir nigde ordu osmaniye rize sakarya samsun sanliurfa siirt sinop sirnak sivas tekirdag tokat trabzon tunceli urfa usak van yalova yozgat zonguldak'.split(' '));
const TOPICS = /^(ceza|bosanma|icra|iflas|miras|kira|tazminat|trafik|gayrimenkul|ticaret|aile|vergi|idare|saglik|bilisim|sigorta|tuketici|marka|patent|yabancilar|gocmenlik|isci|velayet|nafaka|tahliye|arabulucu|danismanlik|dava)/;
const PRAISE = new Set('en iyi eniyi uzman uzmani uzmanlar lider lideri birinci bir numara numarali guvenilir hizli ucuz ucretsiz profesyonel basarili garantili kazanan online turkiye best top expert'.split(' '));

/** Büro adındaki, adreste kabul edilmeyen ilk sözcük. Avukatın kendi adında geçen sözcük (Aydın, Van gibi) serbesttir. */
export function bannedWord(office: string, own: readonly string[]): string | null {
  return addressWords(office).find((word) => !own.includes(word) && (CITIES.has(word) || PRAISE.has(word) || TOPICS.test(word))) ?? null;
}

export type Identity = Pick<SiteDraft, 'kind' | 'title' | 'name' | 'bar' | 'registry'> & { office: string };
/** Onaylanan bilgiler. Bunlardan biri değişirse site yeniden onaya gider. */
export function identityOf(draft: SiteDraft): Identity {
  const tidy = (value: string) => value.trim().replace(/\s+/g, ' ');
  return { kind: draft.kind, title: draft.title, name: tidy(draft.name), bar: tidy(draft.bar), registry: tidy(draft.registry), office: draft.kind === 'buro' ? tidy(draft.office) : '' };
}
const same = (value: string) => value.toLocaleLowerCase('tr');
export const sameIdentity = (a: Identity, b: Identity) => (Object.keys(a) as (keyof Identity)[]).every((key) => same(String(a[key])) === same(String(b[key] ?? '')));

const fits = (address: string) => ADDRESS.test(address) && !address.includes('--') && !RESERVED.has(address);
/** Onaylı addan üretilen adresler, önerilen başta. Avukat adresi serbest yazmaz; böylece şehir, dava türü ve övgü sözü giremez. */
export function addressBases(identity: Identity): string[] {
  const own = addressWords(plainName(identity.name));
  const list: string[] = [];
  if (identity.kind === 'buro' && !bannedWord(identity.office, own)) {
    const words = addressWords(identity.office);
    const short = words.filter((word) => !/^(avukatlik|burosu|buro|ofisi|ofis|ortakligi|ve)$/.test(word));
    list.push(short.join(''), short.join('-'), words.join(''));
  }
  list.push(own.join(''), own.join('-'));
  if (own.length > 2) list.push(own[0] + own[own.length - 1]);
  list.push('av-' + own.join(''));
  return [...new Set(list)].filter(fits);
}
/** Alınmış adrese sicil numarası eklenir; o da alınmışsa sıra numarası. */
export function addressChoices(identity: Identity, taken: ReadonlySet<string>): string[] {
  const free = addressBases(identity).map((base) => {
    if (!taken.has(base)) return base;
    const withNumber = `${base}-${identity.registry}`;
    for (let n = 1; n < 10; n++) {
      const next = n === 1 ? withNumber : `${withNumber}-${n}`;
      if (!taken.has(next)) return next;
    }
    return '';
  });
  return [...new Set(free)].filter(fits);
}
export type SiteStatus = {
  /** Siteler ziyaretçiye açıldı mı. Kapalıyken yalnız sürüm kaydedilir. */
  open: boolean;
  address: string | null;
  /** Ziyaretçinin gördüğü tam adres: bağlıysa avukatın kendi adresi. */
  url: string | null;
  online: boolean;
  pending: { identity: Identity; code: string } | null;
  /** Son isteğin reddedilme nedeni. */
  note: string | null;
  approved: Identity | null;
  /** Yönetici siteyi kapattıysa nedeni. */
  blocked: string | null;
  choices: string[];
  admin: boolean;
  /** Değilse ziyaretçi sitenin ücretsiz hâlini görür. */
  pro: boolean;
};

/** Yalnız middleware'in yazdığı başlık: istek gerçekten bu avukatın adresine gelmiş. */
export const SITE_HEADER = 'x-lexlieu-site';
/** Ziyaretçinin açabildiği yollar. Uygulamanın kalan hiçbir sayfası ve hizmeti avukat adresinde yoktur. */
export const sitePath = (path: string) => /^\/(robots\.txt|sitemap\.xml|paylas(-en)?\.png|foto\/[0-9a-f-]{36})$/.test(path) || findPage(path) !== null;
const FORMS: readonly FoundPage['page'][] = ['newsletter', 'confirm', 'leave', 'report', 'contact'];
/** Form gönderilebilen yerler e-bülten sayfaları, içerik bildirimi ve iletişim formudur. */
export const siteForm = (path: string) => FORMS.includes(findPage(path)?.page as FoundPage['page']);
/** Sorgusu siteye geçirilen sayfalar: yayın araması ve e-postadaki onay ile çıkış bağlantısı. */
export const siteQuery = (path: string) => { const found = findPage(path); return found !== null && ((found.page === 'posts' && !found.item) || found.page === 'confirm' || found.page === 'leave'); };
/** Ziyaretçinin IP adresi; yalnız abonelik, bildirim ve mesaj isteklerinin sayısını sınırlamak için geçirilir, saklanmaz. */
export const SITE_IP = 'x-lexlieu-ip';
/** Tasarımların yazı tipi ve görsel dosyaları. */
export const siteFont = (path: string) => /^\/(fonts\/(site|lexlieu)\/[\w.-]+\.woff2|site-foto\/[a-z]+-(800|1600)\.webp)$/.test(path);
