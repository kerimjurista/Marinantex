import { z } from 'zod';
import { extraContent, jobContent, MENU_ITEM, type MenuKey } from './extras';
import { barLabel, LANGS, words, type Lang } from './words';

const line = (max: number) => z.string().trim().max(max);
/** Resim yalnız sitenin kendi içinden gelir; dış adres ve `javascript:` gibi protokoller kabul edilmez. */
const ownImage = z.string().regex(/^\/(?![/\\])[\w\-./?=&%]+$/).max(300);

export const POST_TYPES = ['Makale', 'Hukuki gelişme', 'Bülten', 'Video', 'Etkinlik'] as const;

export const siteContentSchema = z.object({
  lang: z.enum(LANGS).default('tr'),
  /** Büro sitesinde ad, büronun adıdır ve başına unvan gelmez. */
  kind: z.enum(['avukat', 'buro']),
  name: line(90).min(1),
  title: line(24).default('Avukat'),
  bar: line(60).default(''),
  registry: line(20).default(''),
  start: line(4).default(''),
  school: line(90).default(''),
  languages: line(90).default(''),
  city: line(60).default(''),
  address: line(240).default(''),
  phone: line(30).default(''),
  email: line(120).default(''),
  kep: line(120).default(''),
  whatsapp: line(30).default(''),
  /** Ziyaretçi sitedeki formla mesaj yazabilir. */
  form: z.boolean().default(false),
  photo: ownImage.nullable().default(null),
  /** Avukatın kendi geniş fotoğrafı; tasarımın giriş görselinin yerine geçer. */
  scene: ownImage.nullable().default(null),
  about: z.array(line(6000)).max(80).default([]),
  areas: z.array(z.object({ name: line(60).min(1), text: line(220).default('') })).max(16).default([]),
  linkedin: line(200).default(''),
  career: z.array(line(3000)).max(60).default([]),
  /** Süresi geçmemiş açık pozisyonlar. */
  jobs: z.array(jobContent).max(8).default([]),
  /** Başvuruların gideceği adres; boşsa genel e-posta. */
  careerMail: line(120).default(''),
  /** Avukatın eklediği sayfa, bölüm ve bağlantılar. */
  extras: z.array(extraContent).max(12).default([]),
  /** Menü ve ana sayfa sırası; boşsa tasarımın kendi sırası. */
  order: z.array(z.string().regex(MENU_ITEM)).max(20).default([]),
  /** Sitede duran ama menüde yazmayanlar. */
  quiet: z.array(z.string().regex(MENU_ITEM)).max(20).default([]),
  /** Hazır bölümlere avukatın verdiği adlar. */
  names: z.record(z.string(), line(40)).default({}),
  /** Abonelik sayfası açık. */
  newsletter: z.boolean().default(false),
  /** Altta “Lexlieu ile hazırlandı” yazar. Pro üyenin sitesinde yoktur. */
  made: z.boolean().default(true),
  posts: z.array(z.object({
    /** Ziyaretçi sayfasında yazının adresi. */
    id: line(90).min(1),
    lang: z.enum(LANGS).default('tr'),
    type: z.enum(POST_TYPES),
    title: line(180).min(1),
    summary: line(400).default(''),
    area: line(60).default(''),
    author: line(90).default(''),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    cover: ownImage.nullable().default(null),
  })).max(200).default([]),
  team: z.array(z.object({
    /** Kişinin kendi sayfasının adresi; sayfası yoksa null. */
    slug: line(90).nullable().default(null),
    name: line(90).min(1), role: line(90).default(''), photo: ownImage.nullable().default(null),
  })).max(60).default([]),
});
export type SiteContent = z.infer<typeof siteContentSchema>;
export type SitePost = SiteContent['posts'][number];

/** Bölümün sitede yazan adı: avukatın verdiği ad, yoksa dilin kendi sözü. */
export function partName({ lang, kind, names }: Pick<SiteContent, 'lang' | 'kind' | 'names'>, key: MenuKey): string {
  const t = words(lang);
  const office = kind === 'buro';
  return names[key] || { about: office ? t.aboutOffice : t.about, areas: t.areas, posts: t.posts, team: office ? t.teamOffice : t.team, career: t.career, contact: t.contact }[key];
}
export const hasCareer = ({ career, jobs }: Pick<SiteContent, 'career' | 'jobs'>) => career.length > 0 || jobs.length > 0;

export const fullName = ({ kind, title, name }: Pick<SiteContent, 'kind' | 'title' | 'name'>) =>
  kind === 'avukat' && title ? `${title} ${name}` : name;

/** Unvansız adın baş harfleri. "Av." gibi kısaltmalar harf olarak sayılmaz. */
export function initials(name: string): string {
  const words = name.split(/\s+/).filter((word) => word && !word.endsWith('.') && word !== 'Attorney');
  const picked = words.length > 1 ? [words[0], words[1].length > 1 && words.length === 2 ? words[1] : words[words.length - 1]] : words;
  return picked.map((word) => [...word][0].toLocaleUpperCase('tr')).join('');
}

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** Tarih metinden okunur; saat dilimi günü kaydırmaz. */
export function longDate(date: string, lang: Lang = 'tr'): string {
  const [year, month, day] = date.split('-').map(Number);
  return `${day} ${(lang === 'en' ? MONTHS_EN : MONTHS)[month - 1] ?? ''} ${year}`;
}

export const barLine = ({ bar, registry, lang = 'tr' }: Pick<SiteContent, 'bar' | 'registry'> & { lang?: Lang }) =>
  [barLabel(bar, lang), registry && `${words(lang).registryShort}\u00a0${registry}`].filter(Boolean).join(', ');

/** Yalnız rakam ve başta artı kalır; numara yoksa bağlantı da olmaz. */
export function phoneHref(phone: string): string | null {
  const digits = phone.replace(/(?!^\+)\D/g, '');
  return digits.replace('+', '').length >= 7 ? `tel:${digits}` : null;
}
/** WhatsApp'ın kendi bağlantısı. Başında ülke kodu olmayan numara Türkiye numarası sayılır. Hazır mesaj eklenmez. */
export function whatsappHref(phone: string): string | null {
  const digits = phone.replace(/\D/g, '').replace(/^00/, '');
  const full = /^\s*(\+|00)/.test(phone) ? digits : /^0?[1-9]\d{9}$/.test(digits) ? '90' + digits.slice(-10) : /^90[1-9]\d{9}$/.test(digits) ? digits : '';
  return /^[1-9]\d{7,14}$/.test(full) ? `https://wa.me/${full}` : null;
}
/** Adresi haritada arayan bağlantı; sayfaya harita gömülmez, bu yüzden ziyaretçi tıklamadan harita hizmetine hiçbir bilgi gitmez. */
export function mapHref({ address, city }: Pick<SiteContent, 'address' | 'city'>): string | null {
  if (!address) return null;
  const low = address.toLocaleLowerCase('tr');
  const rest = city.split(',').map((part) => part.trim()).filter((part) => part && !low.includes(part.toLocaleLowerCase('tr')));
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent([address, ...rest].join(', '))}`;
}
/** Yalnız LinkedIn'in kendi adresi. Ziyaretçi, avukatın adını taşıyan bir bağlantıyla başka bir siteye götürülmez. */
export function linkedinHref(value: string): string | null {
  const found = /^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/((?:in|company)\/[\p{L}\p{N}._%-]{2,120})\/?(?:[?#].*)?$/iu.exec(value.trim());
  return found ? `https://www.linkedin.com/${found[1]}` : null;
}
export const mailHref = (mail: string) => (/^[^\s@<>?&"']+@[^\s@<>?&"']+\.[^\s@<>?&"']+$/.test(mail) ? `mailto:${mail}` : null);

export function facts(content: Pick<SiteContent, 'lang' | 'bar' | 'registry' | 'start' | 'school' | 'languages'>): [string, string][] {
  const t = words(content.lang);
  const rows: [string, string][] = [
    [t.bar, barLabel(content.bar, content.lang)],
    [t.registry, content.registry],
    [t.start, content.start],
    [t.school, content.school],
    [t.languages, content.languages],
  ];
  return rows.filter(([, value]) => value);
}

export const newestFirst = (posts: readonly SitePost[]) => [...posts].sort((a, b) => b.date.localeCompare(a.date));

/** Uzun adlarda birinci başlığın küçülme payı. En uzun sözcük satıra sığar, ad ekranın tamamını kaplamaz. */
export function titleScale(name: string): number {
  const longest = Math.max(...name.split(/\s+/).map((word) => [...word].length));
  const byWord = longest > 10 ? 10 / longest : 1;
  const byLength = name.length > 34 ? 0.72 : name.length > 26 ? 0.86 : 1;
  return Math.round(Math.max(0.42, Math.min(byWord, byLength)) * 100) / 100;
}
