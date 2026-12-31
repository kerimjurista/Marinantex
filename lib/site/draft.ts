import { z } from 'zod';
import type { BusinessCard, Personalization } from '@/lib/personalization/settings';
import { mailHref, phoneHref, siteContentSchema, type SiteContent } from './content';
import { DESIGNS } from './designs';

/** Siteler ziyaretçiye açılana kadar "Yayınla" yalnız sürüm kaydeder; ekran bunu açıkça söyler. */
export const SITE_OPEN = false;
export const MAX_AREAS = 16;
export const MAX_ABOUT = 6000;
export const MAX_VERSIONS = 10;

// Görünmeyen denetim karakterleri atılır; paragraf ayırdığı için satır sonu kalır.
const clean = (value: string) => value.replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n]/gu, '').trim();
const text = (max: number) => z.string().max(max).transform((value) => clean(value).replace(/\n+/g, ' ')).default('');

/** Arabuluculuk unvanı burada yoktur: Reklam Yasağı Yönetmeliği avukatlık ve akademik unvana izin verir. */
export const SITE_TITLES = ['Avukat', 'Av.', 'Dr. Av.', 'Doç. Dr.', 'Prof. Dr.', 'Stj. Av.'] as const;

export const SITE_FIELDS = {
  photo: 'Fotoğraf', bar: 'Baro', registry: 'Baro sicil no', start: 'Mesleğe başlama yılı', school: 'Üniversite', languages: 'Yabancı dil',
  city: 'İlçe ve il', address: 'Açık adres', phone: 'Telefon', email: 'E-posta', kep: 'KEP', about: 'Hakkımda', areas: 'Faaliyet alanları',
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
  about: z.string().max(MAX_ABOUT).transform(clean).default(''),
  areas: z.array(z.object({ name: text(60), text: text(220) })).max(MAX_AREAS).default([]),
  /** `profil`: profil fotoğrafı neyse o. Sürüm kaydedilirken o günkü fotoğrafın kopyası alınır. */
  photo: z.union([z.literal('profil'), z.string().regex(PHOTO_ID)]).nullable().default(null),
  /** Yazılı olduğu hâlde sitede gösterilmeyen bilgiler. */
  hidden: z.array(z.enum(FIELD_KEYS)).max(FIELD_KEYS.length).default([]),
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

/** Taslağı tasarımların okuduğu bilgiye çevirir. Gizlenen bilgi sayfanın kaynağına da yazılmaz. */
export function draftContent(draft: SiteDraft, profilePhoto: string | null = null): SiteContent {
  const pick = (field: Exclude<SiteField, 'photo' | 'about' | 'areas'>) => (shows(draft, field) ? draft[field].trim() : '');
  const photo = !shows(draft, 'photo') || !draft.photo ? null : draft.photo === 'profil' ? profilePhoto : `/api/site/photo?id=${draft.photo}`;
  const name = draft.name.trim() || 'Adınız Soyadınız';
  const office = draft.kind === 'buro';
  return siteContentSchema.parse({
    kind: draft.kind,
    name: office ? draft.office.trim() || 'Büronuzun adı' : name,
    title: draft.title,
    bar: pick('bar'), registry: pick('registry'), start: pick('start'), school: pick('school'), languages: pick('languages'),
    city: pick('city'), address: pick('address'), phone: pick('phone'), email: pick('email'), kep: pick('kep'),
    photo,
    about: shows(draft, 'about') ? draft.about.split(/\n+/).map((part) => part.trim()).filter(Boolean).slice(0, 80) : [],
    areas: shows(draft, 'areas') ? draft.areas.map((area) => ({ name: area.name.trim(), text: area.text.trim() })).filter((area) => area.name) : [],
    team: office ? [{ name: `${draft.title === 'Avukat' ? 'Av.' : draft.title} ${name}`, role: '', photo }] : [],
  });
}

export type DraftProblem = { field: SiteField | 'name' | 'office'; text: string };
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
  const reach = (['phone', 'email', 'address'] as const).some((field) => draft[field].trim() && shows(draft, field));
  if (!reach) add('phone', 'Ziyaretçinin size ulaşması için telefon, e-posta veya adresten en az biri görünmeli.');
  return list;
}

export const COMMON_AREAS = [
  'Aile hukuku', 'İş hukuku', 'Kira hukuku', 'Miras hukuku', 'Ceza hukuku', 'İcra ve iflas hukuku', 'Ticaret hukuku', 'Gayrimenkul hukuku',
  'Tüketici hukuku', 'İdare hukuku', 'Vergi hukuku', 'Sigorta hukuku', 'Sağlık hukuku', 'Bilişim hukuku', 'Kişisel verilerin korunması',
  'Fikri mülkiyet hukuku', 'Yabancılar hukuku', 'Sözleşmeler hukuku',
] as const;
