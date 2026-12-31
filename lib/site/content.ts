import { z } from 'zod';

const line = (max: number) => z.string().trim().max(max);
/** Resim yalnız sitenin kendi içinden gelir; dış adres ve `javascript:` gibi protokoller kabul edilmez. */
const ownImage = z.string().regex(/^\/(?![/\\])[\w\-./?=&%]+$/).max(300);

export const POST_TYPES = ['Makale', 'Hukuki gelişme', 'Bülten', 'Video', 'Etkinlik'] as const;

export const siteContentSchema = z.object({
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
  photo: ownImage.nullable().default(null),
  about: z.array(line(6000)).max(80).default([]),
  areas: z.array(z.object({ name: line(60).min(1), text: line(220).default('') })).max(16).default([]),
  posts: z.array(z.object({
    /** Ziyaretçi sayfasında yazının adresi. */
    id: line(90).min(1),
    type: z.enum(POST_TYPES),
    title: line(180).min(1),
    summary: line(400).default(''),
    area: line(60).default(''),
    author: line(90).default(''),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    cover: ownImage.nullable().default(null),
  })).max(200).default([]),
  team: z.array(z.object({ name: line(90).min(1), role: line(90).default(''), photo: ownImage.nullable().default(null) })).max(60).default([]),
});
export type SiteContent = z.infer<typeof siteContentSchema>;
export type SitePost = SiteContent['posts'][number];

export const fullName = ({ kind, title, name }: Pick<SiteContent, 'kind' | 'title' | 'name'>) =>
  kind === 'avukat' && title ? `${title} ${name}` : name;

/** Unvansız adın baş harfleri. "Av." gibi kısaltmalar harf olarak sayılmaz. */
export function initials(name: string): string {
  const words = name.split(/\s+/).filter((word) => word && !word.endsWith('.'));
  const picked = words.length > 1 ? [words[0], words[1].length > 1 && words.length === 2 ? words[1] : words[words.length - 1]] : words;
  return picked.map((word) => [...word][0].toLocaleUpperCase('tr')).join('');
}

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
/** Tarih metinden okunur; saat dilimi günü kaydırmaz. */
export function longDate(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  return `${day} ${MONTHS[month - 1] ?? ''} ${year}`;
}

export const barLine = ({ bar, registry }: Pick<SiteContent, 'bar' | 'registry'>) =>
  [bar, registry && `Sicil\u00a0No:\u00a0${registry}`].filter(Boolean).join(', ');

/** Yalnız rakam ve başta artı kalır; numara yoksa bağlantı da olmaz. */
export function phoneHref(phone: string): string | null {
  const digits = phone.replace(/(?!^\+)\D/g, '');
  return digits.replace('+', '').length >= 7 ? `tel:${digits}` : null;
}
export const mailHref = (mail: string) => (/^[^\s@<>?&"']+@[^\s@<>?&"']+\.[^\s@<>?&"']+$/.test(mail) ? `mailto:${mail}` : null);

export function facts(content: SiteContent): [string, string][] {
  const rows: [string, string][] = [
    ['Baro', content.bar],
    ['Baro sicil no', content.registry],
    ['Mesleğe başlama', content.start],
    ['Üniversite', content.school],
    ['Yabancı dil', content.languages],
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
