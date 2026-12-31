import { z } from 'zod';
import { todayKey } from '@/lib/date';
import { checkText, type AdFinding } from './ad-check';
import { addressWords } from './address';
import { longDate, POST_TYPES, type SitePost } from './content';
import { AREAS_EN, PHOTO_ID, type SiteDraft } from './draft';
import { LANGS, type Lang } from './words';
import { bodyText, isEmptyBody, safeLink, type Body } from './post-body';

export const MAX_POSTS = 200;
const clean = (value: string) => value.replace(/[^\P{Cc}\n]/gu, '').replace(/\s+/g, ' ');
const text = (max: number) => z.string().max(max).transform(clean).default('');

/** Takvimde olmayan gün (30 Şubat gibi) kabul edilmez. */
export const realDate = (value: string) => /^20\d{2}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

export const postDraftSchema = z.object({
  /** Yazının dili; yazı yalnız o dildeki sayfalarda görünür. */
  lang: z.enum(LANGS).default('tr'),
  type: z.enum(POST_TYPES).default('Makale'),
  title: text(180),
  summary: text(400),
  area: text(60),
  author: text(90),
  /** Ekranda silinmiş tarih boş kalabilir; yayınlarken zorunludur. */
  date: z.string().refine((value) => !value || realDate(value)).default(''),
  cover: z.string().regex(PHOTO_ID).nullable().default(null),
  video: z.string().max(300).transform((value) => value.trim()).default(''),
  /** Etkinliğin zamanı ve yeri. */
  event: text(160),
});
export type PostDraft = z.infer<typeof postDraftSchema>;
export const newPost = (author: string): PostDraft => postDraftSchema.parse({ author: author.slice(0, 90), date: todayKey() });
export const readPost = (value: unknown): PostDraft | null => {
  const read = postDraftSchema.safeParse(value);
  return read.success ? read.data : null;
};

export type PostRow = {
  id: string;
  slug: string | null;
  draft: PostDraft;
  live: PostDraft | null;
  /** Yayındakinden sonra taslak değişti. */
  changed: boolean;
  updatedAt: string;
};

export const videoLink = (value: string) => {
  const link = safeLink(value);
  return link?.startsWith('https://') ? link : null;
};
export const videoHost = (link: string) => new URL(link).hostname.replace(/^www\./, '');

export type PostProblem = { field: 'title' | 'date' | 'video' | 'body'; text: string };
export function postProblems(post: PostDraft, body: Body): PostProblem[] {
  const problems: PostProblem[] = [];
  if (addressWords(post.title).join('').length < 3) problems.push({ field: 'title', text: 'Yazıya bir başlık verin.' });
  if (!post.date) problems.push({ field: 'date', text: 'Yayın tarihini seçin.' });
  if (post.type === 'Video' && !videoLink(post.video)) problems.push({ field: 'video', text: 'Videonun https ile başlayan adresini yazın.' });
  if (post.type !== 'Video' && isEmptyBody(body)) problems.push({ field: 'body', text: 'Yazının metni boş.' });
  return problems;
}

/** Adres başlıktan üretilir; aynı başlık yinelenirse sona sayı gelir. */
export function postSlug(title: string, taken: ReadonlySet<string>): string {
  const base = addressWords(title).join('-').slice(0, 80).replace(/-+$/, '') || 'yazi';
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (!taken.has(slug)) return slug;
  }
}
/** Arama büyük küçük harfe ve Türkçe harflere takılmaz: "isci" yazan "işçi" geçen yazıyı da bulur. */
export const searchText = (post: PostDraft, body: Body) => addressWords([post.title, post.summary, post.area, post.author, post.event, bodyText(body)].join(' ')).join(' ').slice(0, 1_000_000);

export const toSitePost = (id: string, post: PostDraft, imagePath: string): SitePost => ({
  id, lang: post.lang, type: post.type, title: post.title.trim(), summary: post.summary.trim(), area: post.area.trim(), author: post.author.trim(), date: post.date,
  cover: post.cover ? imagePath + post.cover : null,
});

/** Alanın öteki dildeki adı; karşılığı yoksa boş kalır, Türkçe ad İngilizce sayfaya düşmez. */
export const areaIn = (area: string, lang: Lang, areas: SiteDraft['areas']) =>
  lang === 'tr' ? area : (areas.find(({ name }) => name.trim() === area.trim())?.enName.trim() || AREAS_EN[area.trim()] || '');
export const postsIn = (posts: readonly SitePost[], lang: Lang, areas: SiteDraft['areas']): SitePost[] =>
  posts.filter((post) => post.lang === lang).map((post) => ({ ...post, area: areaIn(post.area, lang, areas) }));

export type PostState = { kind: 'taslak' | 'ileri' | 'yayinda'; label: string };
export function postState({ live, changed }: Pick<PostRow, 'live' | 'changed'>, today = todayKey()): PostState {
  if (!live) return { kind: 'taslak', label: 'Taslak' };
  const tail = changed ? ', taslakta yayınlanmamış değişiklik var' : '';
  return live.date > today ? { kind: 'ileri', label: `${longDate(live.date)} günü yayınlanacak${tail}` } : { kind: 'yayinda', label: `Yayında${tail}` };
}

/** T.C. kimlik numarasının son iki hanesi ilk dokuzundan hesaplanır; rastgele on bir haneli sayı uyarı çıkarmaz. */
function isIdentityNumber(digits: string): boolean {
  const d = [...digits].map(Number);
  if (d.length !== 11 || !d[0]) return false;
  const odd = d[0] + d[2] + d[4] + d[6] + d[8];
  const even = d[1] + d[3] + d[5] + d[7];
  return (((odd * 7 - even) % 10) + 10) % 10 === d[9] && (odd + even + d[9]) % 10 === d[10];
}
const PRIVATE: [kind: string, pattern: RegExp, real?: (found: string) => boolean][] = [
  ['T.C. kimlik numarası', /(?<!\d)\d{11}(?!\d)/g, isIdentityNumber],
  ['IBAN', /(?<![A-Z0-9])TR\d{2}(?: ?\d{4}){5} ?\d{2}(?!\d)/gi],
  ['Telefon numarası', /(?<!\d)(?:\+90|0)? ?\(?5\d{2}\)? ?\d{3} ?\d{2} ?\d{2}(?!\d)/g],
  ['E-posta adresi', /[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/gi],
  ['Dosya numarası', /(?<!\d)(?:19|20)\d{2}\/\d+ (?:esas|e\.)(?!\p{L})/giu],
];
export type PostFinding = AdFinding & { label: string };
/** Belgeden gelen yazıda müvekkilin bilgisi kalmış olabilir. Emsal kararın esas numarası da burada görünür, karar avukatındır. */
function checkPrivate(value: string): AdFinding[] {
  return PRIVATE.flatMap(([kind, pattern, real]) =>
    [...value.matchAll(pattern)].filter(([found]) => !real || real(found)).map(([found]) => ({ found: found.trim(), kind, advice: 'Müvekkilinizle veya bir başkasıyla ilgiliyse yayınlamadan önce çıkarın.' })));
}
export function checkPost(post: PostDraft, body: Body): PostFinding[] {
  const parts: [string, string][] = [['Başlık', post.title], ['Özet', post.summary], ['Etkinlik bilgisi', post.event], ['Metin', bodyText(body)]];
  const seen = new Set<string>();
  return parts.flatMap(([label, value]) => [...checkText(value), ...checkPrivate(value)].map((finding) => ({ ...finding, label })))
    .filter(({ label, found }) => { const key = label + found.toLocaleLowerCase('tr'); return !seen.has(key) && Boolean(seen.add(key)); });
}

/** Ziyaretçinin o gün göreceği yazılar. */
export const shownPosts = (rows: readonly PostRow[], imagePath: string, today = todayKey()): SitePost[] =>
  rows.flatMap(({ slug, live }) => (slug && live && live.date <= today ? [toSitePost(slug, live, imagePath)] : []));

export const PAGE_SIZE = 12;
export type PostQuery = { q: string; type: string; area: string; year: string; page: number };
export function readQuery(params: URLSearchParams): PostQuery {
  const get = (key: string, max: number) => clean(params.get(key) ?? '').trim().slice(0, max);
  const page = Number(get('sayfa', 4));
  return { q: get('q', 80), type: get('tur', 30), area: get('alan', 60), year: get('yil', 4), page: Number.isInteger(page) && page > 0 ? page : 1 };
}
export function queryString({ q, type, area, year, page }: PostQuery): string {
  const params = new URLSearchParams();
  for (const [key, value] of [['q', q], ['tur', type], ['alan', area], ['yil', year], ['sayfa', page > 1 ? String(page) : '']] as const) if (value) params.set(key, value);
  const text = params.toString();
  return text ? '?' + text : '';
}
export const searchWords = (q: string) => [...new Set(addressWords(q))].slice(0, 8);
export const matches = (post: SitePost, { type, area, year }: PostQuery) => (!type || post.type === type) && (!area || post.area === area) && (!year || post.date.startsWith(year));
