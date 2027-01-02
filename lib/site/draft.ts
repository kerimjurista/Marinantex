import { z } from 'zod';
import type { BusinessCard, Personalization } from '@/lib/personalization/settings';
import { linkedinHref, mailHref, phoneHref, siteContentSchema, whatsappHref, type SiteContent } from './content';
import { DESIGNS } from './designs';
import { EXTRA_ID, EXTRA_KINDS, extraKey, JOB_TYPES, LANG, MAX_EXTRA_TEXT, MAX_EXTRAS, MAX_JOBS, MENU_ITEM, MENU_KEYS, webHref } from './extras';
import { todayKey } from '@/lib/date';
import { titleLabel, type Lang } from './words';

export const MAX_AREAS = 16;
export const MAX_ABOUT = 6000;
export const MAX_CAREER = 3000;
export const MAX_VERSIONS = 10;

// Görünmeyen denetim karakterleri atılır; paragraf ayırdığı için satır sonu kalır.
const clean = (value: string) => value.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n]/gu, '').trim();
const long = (max: number) => z.string().max(max).transform(clean).default('');
const text = (max: number) => z.string().max(max).transform((value) => clean(value).replace(/\n+/g, ' ')).default('');

/** Arabuluculuk unvanı burada yoktur: Reklam Yasağı Yönetmeliği avukatlık ve akademik unvana izin verir. */
export const SITE_TITLES = ['Avukat', 'Av.', 'Dr. Av.', 'Doç. Dr.', 'Prof. Dr.', 'Stj. Av.'] as const;

export const SITE_FIELDS = {
  photo: 'Fotoğraf', bar: 'Baro', registry: 'Baro sicil no', start: 'Mesleğe başlama yılı', school: 'Üniversite', languages: 'Yabancı dil',
  city: 'İlçe ve il', address: 'Açık adres', phone: 'Telefon', email: 'E-posta', kep: 'KEP', whatsapp: 'WhatsApp', linkedin: 'LinkedIn', about: 'Hakkımda', areas: 'Faaliyet alanları', career: 'Kariyer',
} as const;
export type SiteField = keyof typeof SITE_FIELDS;
const FIELD_KEYS = Object.keys(SITE_FIELDS) as [SiteField, ...SiteField[]];

export const PHOTO_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export const siteDraftSchema = z.object({
  kind: z.enum(['avukat', 'buro']).default('avukat'),
  title: z.enum(SITE_TITLES).default('Avukat'),
  name: text(90),
  office: text(90),
  bar: text(60),
  registry: text(20),
  start: text(4),
  school: text(90),
  languages: text(90),
  city: text(60),
  address: text(240),
  phone: text(30),
  email: text(120),
  kep: text(120),
  whatsapp: text(30),
  linkedin: text(200),
  about: long(MAX_ABOUT),
  career: long(MAX_CAREER),
  /** Açık pozisyonlar. Son başvuru günü geçen ilan siteden kendiliğinden kalkar. */
  jobs: z.array(z.object({ title: text(90), type: z.enum(['', ...JOB_TYPES]).catch(''), place: text(60), text: long(1500), until: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/).catch(''), lang: LANG.catch('tr') })).max(MAX_JOBS).default([]),
  careerMail: text(120),
  /** Avukatın eklediği sayfa, ana sayfa bölümü ve bağlantılar. */
  extras: z.array(z.object({
    id: z.string().regex(EXTRA_ID), kind: z.enum(EXTRA_KINDS), lang: LANG.catch('tr'), title: text(60), slug: z.string().regex(/^[a-z0-9-]{0,90}$/).catch(''), text: long(MAX_EXTRA_TEXT),
    image: z.string().regex(PHOTO_ID).nullable().catch(null), href: text(300), on: z.boolean().catch(true),
  })).max(MAX_EXTRAS).default([]),
  /** Menüde ve ana sayfada sıra, menüde yazmayanlar, hazır bölümlerin yeni adları. Adlar yalnız Türkçe sürümde geçerlidir. */
  menu: z.object({
    order: z.array(z.string().regex(MENU_ITEM)).max(20).default([]), quiet: z.array(z.string().regex(MENU_ITEM)).max(20).default([]),
    names: z.partialRecord(z.enum(MENU_KEYS), text(40)).default({}),
  }).prefault({}),
  /** `enName` boşsa alan İngilizce sürümde görünmez. */
  areas: z.array(z.object({ name: text(60), text: text(220), enName: text(60), enText: text(220) })).max(MAX_AREAS).default([]),
  /** `profil`: profil fotoğrafı neyse o. Sürüm kaydedilirken o günkü fotoğrafın kopyası alınır. */
  photo: z.union([z.literal('profil'), z.string().regex(PHOTO_ID)]).nullable().default(null),
  /** Tasarımın giriş görselinin yerine geçen geniş fotoğraf. */
  scene: z.string().regex(PHOTO_ID).nullable().default(null),
  /** Yazılı olduğu hâlde sitede gösterilmeyen bilgiler. */
  hidden: z.array(z.enum(FIELD_KEYS)).max(FIELD_KEYS.length).default([]),
  /** Sitede iletişim formu açık. */
  form: z.boolean().default(false),
  /** Sitede e-bülten aboneliği açık. */
  newsletter: z.boolean().default(false),
  /** İngilizce sürüm. Metinleri avukat yazar, boş bırakılan bölüm o sürümde yer almaz. */
  en: z.object({ on: z.boolean().default(false), about: long(MAX_ABOUT), school: text(90), languages: text(90), career: long(MAX_CAREER) }).prefault({}),
  design: z.string().refine((key) => DESIGNS.some((design) => design.key === key)).catch(DESIGNS[0].key),
  palette: z.number().int().min(0).max(2).catch(0),
});
export type SiteDraft = z.infer<typeof siteDraftSchema>;

/** Kayıttan okur; tanınmayan bir alan yalnız kendisi boşalır, yazılanların gerisi korunur. */
export function readDraft(value: unknown): SiteDraft | null {
  if (!value || typeof value !== 'object') return null;
  const whole = siteDraftSchema.safeParse(value);
  if (whole.success) return whole.data;
  const kept: Record<string, unknown> = {};
  for (const [key, schema] of Object.entries(siteDraftSchema.shape)) {
    const field = (schema as z.ZodTypeAny).safeParse((value as Record<string, unknown>)[key]);
    if (field.success) kept[key] = field.data;
  }
  return siteDraftSchema.parse(kept);
}

/** Yayındaki sürüm. `fromProfile`: fotoğrafı profilden kopyalanmış. */
export type LiveCopy = { site: SiteDraft; fromProfile: boolean };
export function liveCopy(value: unknown): LiveCopy | null {
  const site = readDraft(value);
  return site && { site, fromProfile: (value as { fromProfile?: unknown }).fromProfile === true };
}
/** Taslakta ziyaretçinin henüz görmediği bir değişiklik var mı. */
export function unpublished(draft: SiteDraft, { site, fromProfile }: LiveCopy): boolean {
  const plain = (value: SiteDraft) => {
    const { photo, hidden, ...rest } = siteDraftSchema.parse(value);
    return JSON.stringify([rest, [...hidden].sort(), hidden.includes('photo') ? null : photo]);
  };
  return plain(draft) !== plain(site) && !(fromProfile && draft.photo === 'profil' && plain({ ...draft, photo: site.photo }) === plain(site));
}

export type ProfileSource = {
  name: string;
  email: string | null;
  title: Personalization['title'];
  about: string;
  card: BusinessCard;
  office: string;
  hasPhoto: boolean;
};

const TITLE_START = /^(?:(?:av|dr|doç|prof|stj|arb|yrd|öğr|gör)\.|avukat(?=\s))\s*/iu;
/** Ad soyad alanına "Av." diye yazanların sitesinde unvan iki kez görünmesin. */
export function plainName(name: string): string {
  let rest = name.trim().replace(/\s+/g, ' ');
  while (TITLE_START.test(rest)) rest = rest.replace(TITLE_START, '');
  return rest;
}
const siteTitle = (title: Personalization['title']): SiteDraft['title'] =>
  (SITE_TITLES as readonly string[]).includes(title) ? (title as SiteDraft['title']) : 'Avukat';

export function profileDraft({ name, email, title, about, card, office, hasPhoto }: ProfileSource): SiteDraft {
  return siteDraftSchema.parse({
    title: siteTitle(title), name: plainName(name).slice(0, 90), office: office.slice(0, 90), about,
    bar: card.bar, registry: card.registry, address: card.address, phone: card.phone, email: card.email || email || '', kep: card.kep,
    photo: hasPhoto ? 'profil' : null,
  });
}

const FROM_PROFILE = ['name', 'bar', 'registry', 'address', 'phone', 'email', 'kep'] as const;
/** Profilde dolu olup taslakta başka yazan bilgiler. */
export function profileChanges(draft: SiteDraft, source: ProfileSource): Partial<SiteDraft> {
  const fresh = profileDraft(source);
  return Object.fromEntries(FROM_PROFILE.filter((key) => fresh[key] && fresh[key] !== draft[key].trim()).map((key) => [key, fresh[key]]));
}
export const profileFieldLabel = (key: string) => (key === 'name' ? 'Ad soyad' : SITE_FIELDS[key as SiteField]);

export const shows = (draft: Pick<SiteDraft, 'hidden'>, field: SiteField) => !draft.hidden.includes(field);

export const paragraphs = (text: string) => text.split(/\n+/).map((part) => part.trim()).filter(Boolean).slice(0, 80);
/** Liste ve imzada "Avukat" yerine "Av." yazılır. */
export const shortTitle = (title: string) => (title === 'Avukat' ? 'Av.' : title);

/** Ücretsiz üyelikte yayınlanan hâl: tek tasarım, tek sayfa, Türkçe. Taslak ve kayıtlı sürüm değişmez; Pro açılınca hepsi geri gelir. */
export const FREE_DESIGN = DESIGNS[0];
export const freeDraft = (draft: SiteDraft): SiteDraft => ({ ...draft, design: FREE_DESIGN.key, palette: 0, newsletter: false, career: '', jobs: [], extras: draft.extras.filter(({ kind }) => kind !== 'sayfa'), en: { ...draft.en, on: false } });
/** Taslakta olup ücretsiz sitede görünmeyecekler. */
export function proOnly(draft: SiteDraft, { posts = 0, team = 0 }: { posts?: number; team?: number } = {}): string[] {
  const { label, palettes } = DESIGNS.find(({ key }) => key === draft.design) ?? FREE_DESIGN;
  return [
    draft.design !== FREE_DESIGN.key ? `${label} tasarımı, yerine ${FREE_DESIGN.label} açılır` : draft.palette > 0 && palettes.length > 1 ? 'seçtiğiniz renk' : '',
    posts ? 'yayınlarınız' : '', draft.kind === 'buro' && team ? 'ekibiniz' : '', (draft.career.trim() || draft.jobs.some(({ title }) => title)) && shows(draft, 'career') ? 'kariyer sayfası' : '',
    draft.extras.some(({ kind, on }) => kind === 'sayfa' && on) ? 'eklediğiniz sayfalar' : '',
    draft.newsletter ? 'e-bülten aboneliği' : '', draft.en.on ? 'İngilizce sürüm' : '',
  ].filter(Boolean);
}

/** Taslağı tasarımların okuduğu bilgiye çevirir. Gizlenen bilgi sayfanın kaynağına da yazılmaz. */
export function draftContent(draft: SiteDraft, profilePhoto: string | null = null, photoPath = '/api/site/photo?id=', lang: Lang = 'tr'): SiteContent {
  const english = lang === 'en';
  const pick = (field: Exclude<SiteField, 'photo' | 'about' | 'areas' | 'career'>) => (shows(draft, field) ? draft[field].trim() : '');
  const photo = !shows(draft, 'photo') || !draft.photo ? null : draft.photo === 'profil' ? profilePhoto : photoPath + draft.photo;
  const name = draft.name.trim() || 'Adınız Soyadınız';
  const office = draft.kind === 'buro';
  return siteContentSchema.parse({
    kind: draft.kind,
    name: office ? draft.office.trim() || 'Büronuzun adı' : name,
    lang,
    title: titleLabel(draft.title, lang),
    bar: pick('bar'), registry: pick('registry'), start: pick('start'), 
    school: pick('school') && (english ? draft.en.school.trim() : pick('school')), languages: pick('languages') && (english ? draft.en.languages.trim() : pick('languages')),
    city: pick('city'), address: pick('address'), phone: pick('phone'), email: pick('email'), kep: pick('kep'), whatsapp: pick('whatsapp'), form: draft.form,
    linkedin: pick('linkedin'),
    photo,
    scene: draft.scene && photoPath + draft.scene,
    about: shows(draft, 'about') ? paragraphs(english ? draft.en.about : draft.about) : [],
    career: shows(draft, 'career') ? paragraphs(english ? draft.en.career : draft.career) : [],
    jobs: shows(draft, 'career') ? draft.jobs.filter((job) => job.title.trim() && job.lang === lang && (!job.until || job.until >= todayKey())).map(({ title, type, place, text, until }) => ({ title, type, place, text, until })) : [],
    careerMail: draft.careerMail.trim(),
    extras: draft.extras
      .filter((extra) => extra.on && extra.lang === lang && extra.title.trim() && (extra.kind === 'baglanti' ? webHref(extra.href) : extra.text.trim() || extra.image))
      .map(({ id, kind, slug, title, text, image, href }) => ({ id, kind, slug: slug || id, title, text, image: image && photoPath + image, href: kind === 'baglanti' ? webHref(href)! : '' })),
    order: draft.menu.order, quiet: draft.menu.quiet, names: english ? {} : Object.fromEntries(Object.entries(draft.menu.names).filter(([, name]) => name)),
    newsletter: draft.newsletter,
    areas: shows(draft, 'areas') ? draft.areas.map((area) => (english ? { name: area.enName.trim(), text: area.enText.trim() } : { name: area.name.trim(), text: area.text.trim() })).filter((area) => area.name) : [],
    team: office ? [{ name: `${english ? titleLabel(draft.title, lang) : shortTitle(draft.title)} ${name}`, role: '', photo }] : [],
  });
}

export type DraftProblem = { field: SiteField | 'name' | 'office' | 'en' | 'careerMail' | `x-${string}`; text: string };
/** Sürüm kaydedilmeden düzeltilmesi gerekenler. */
export function draftProblems(draft: SiteDraft, now = new Date()): DraftProblem[] {
  const list: DraftProblem[] = [];
  const add = (field: DraftProblem['field'], message: string) => list.push({ field, text: message });
  if (draft.name.trim().split(/\s+/).filter(Boolean).length < 2) add('name', 'Adınızı ve soyadınızı yazın.');
  if (draft.kind === 'buro' && draft.office.trim().length < 3) add('office', 'Büronuzun adını yazın.');
  if (!draft.bar.trim()) add('bar', 'Kayıtlı olduğunuz baroyu yazın.');
  if (!/^\d{1,8}$/.test(draft.registry.trim())) add('registry', 'Baro sicil numaranızı rakamla yazın.');
  const year = draft.start.trim();
  if (year && (!/^\d{4}$/.test(year) || Number(year) < 1940 || Number(year) > now.getFullYear())) add('start', 'Yılı dört rakamla yazın. Örnek: 2012');
  if (draft.phone.trim() && !phoneHref(draft.phone.trim())) add('phone', 'Telefon numarasını eksiksiz yazın.');
  if (draft.email.trim() && !mailHref(draft.email.trim())) add('email', 'E-posta adresini kontrol edin.');
  if (draft.kep.trim() && !mailHref(draft.kep.trim())) add('kep', 'KEP adresini kontrol edin.');
  if (draft.whatsapp.trim() && !whatsappHref(draft.whatsapp)) add('whatsapp', 'WhatsApp numarasını alan koduyla eksiksiz yazın. Örnek: 0532 000 00 00');
  if (draft.linkedin.trim() && !linkedinHref(draft.linkedin)) add('linkedin', 'LinkedIn adresini linkedin.com/in/… biçiminde yazın.');
  if (draft.careerMail.trim() && !mailHref(draft.careerMail.trim())) add('careerMail', 'Başvuru e-postasını kontrol edin.');
  for (const extra of draft.extras.filter(({ on }) => on)) {
    const key = extraKey(extra.id) as `x-${string}`;
    const named = extra.title.trim();
    if (!named) add(key, { sayfa: 'Eklediğiniz sayfaya bir başlık yazın.', bolum: 'Eklediğiniz bölüme bir başlık yazın.', baglanti: 'Eklediğiniz bağlantıya bir ad yazın.' }[extra.kind]);
    else if (extra.kind === 'baglanti' ? !webHref(extra.href) : !extra.text.trim() && !extra.image) add(key, extra.kind === 'baglanti' ? `“${named}” bağlantısının adresini yazın. Örnek: www.ornek.com` : `“${named}” boş. Metin yazın veya gizleyin.`);
    else if (/\[[^\]\n]*yazın\]/.test(extra.text)) add(key, `“${named}” metninde köşeli parantezle gösterilen yerleri doldurun.`);
  }
  if (draft.en.on && !draft.en.about.trim() && !draft.areas.some((area) => area.enName.trim())) add('en', 'İngilizce sürüm için hakkımda yazısını veya en az bir faaliyet alanını İngilizce yazın.');
  const reach = (['phone', 'email', 'address'] as const).some((field) => draft[field].trim() && shows(draft, field));
  if (!reach) add('phone', 'Ziyaretçinin size ulaşması için telefon, e-posta veya adresten en az biri görünmeli.');
  return list;
}

/** Hazır alanların İngilizce karşılıkları; avukat değiştirebilir. */
export const AREAS_EN: Record<string, string> = {
  'Aile hukuku': 'Family law', 'İş hukuku': 'Labour law', 'Kira hukuku': 'Tenancy law', 'Miras hukuku': 'Inheritance law', 'Ceza hukuku': 'Criminal law', 'İcra ve iflas hukuku': 'Enforcement and bankruptcy law',
  'Ticaret hukuku': 'Commercial law', 'Gayrimenkul hukuku': 'Real estate law', 'Tüketici hukuku': 'Consumer law', 'İdare hukuku': 'Administrative law', 'Vergi hukuku': 'Tax law', 'Sigorta hukuku': 'Insurance law',
  'Sağlık hukuku': 'Health law', 'Bilişim hukuku': 'Information technology law', 'Kişisel verilerin korunması': 'Personal data protection', 'Fikri mülkiyet hukuku': 'Intellectual property law', 'Yabancılar hukuku': 'Law on foreigners', 'Sözleşmeler hukuku': 'Contract law',
};
export const COMMON_AREAS = [
  'Aile hukuku', 'İş hukuku', 'Kira hukuku', 'Miras hukuku', 'Ceza hukuku', 'İcra ve iflas hukuku', 'Ticaret hukuku', 'Gayrimenkul hukuku',
  'Tüketici hukuku', 'İdare hukuku', 'Vergi hukuku', 'Sigorta hukuku', 'Sağlık hukuku', 'Bilişim hukuku', 'Kişisel verilerin korunması',
  'Fikri mülkiyet hukuku', 'Yabancılar hukuku', 'Sözleşmeler hukuku',
] as const;
