import { z } from 'zod';
import { ACCENT_NAMES } from '@/lib/theme/theme-presets';

export const TITLES = ['Av.', 'Stj. Av.', 'Arb. Av.', 'Dr. Av.', 'Doç. Dr.', 'Prof. Dr.'] as const;

export const AVATAR_COLORS = {
  navy: { label: 'Lacivert', hex: '#1e3a6e' },
  teal: { label: 'Petrol', hex: '#0f5f66' },
  green: { label: 'Yeşil', hex: '#2d6545' },
  bronze: { label: 'Bronz', hex: '#855321' },
  burgundy: { label: 'Bordo', hex: '#8a2f46' },
  plum: { label: 'Mor', hex: '#6a3f8c' },
  slate: { label: 'Gri', hex: '#475569' },
} as const;
export type AvatarColor = keyof typeof AVATAR_COLORS;

/** Karşılama kartının zeminleri. Üzerindeki yazı her zaman beyazdır. */
export const COVERS = {
  gece: { label: 'Gece', background: 'linear-gradient(120deg,#0f1f3d 0%,#1e3a6e 60%,#2f5597 100%)' },
  bogaz: { label: 'Boğaz', background: 'linear-gradient(120deg,#0b3b45 0%,#0f5f66 55%,#24716f 100%)' },
  orman: { label: 'Orman', background: 'linear-gradient(120deg,#173726 0%,#2d6545 60%,#4c7247 100%)' },
  gunbatimi: { label: 'Gün batımı', background: 'linear-gradient(120deg,#4d1f3e 0%,#8a2f46 55%,#a34d2d 100%)' },
  lavanta: { label: 'Lavanta', background: 'linear-gradient(120deg,#33285c 0%,#5b438c 60%,#7f568f 100%)' },
  kahve: { label: 'Kahve', background: 'linear-gradient(120deg,#33241a 0%,#694529 60%,#855f35 100%)' },
} as const;
/** `foto`: kullanıcının kendi yüklediği kapak. */
export type Cover = keyof typeof COVERS | 'foto';

export function coverBackground(cover: Cover, version: string | null | undefined, text = false): string {
  if (cover !== 'foto') return COVERS[cover].background;
  if (!version) return COVERS.gece.background;
  const image = `url("/api/profile/avatar?kind=cover&v=${version}") center/cover`;
  // Üzerine beyaz yazı gelecekse açık renkli fotoğraf da okunur kalsın.
  return text ? `linear-gradient(rgb(8 14 28 / .62),rgb(8 14 28 / .62)),${image}` : image;
}

/** Kartvizit görünümleri: zemin, yazı ve ince çizgi rengi. */
export const CARD_STYLES = {
  lacivert: { label: 'Lacivert', paper: '#101c38', ink: '#f7f3e8', line: '#cba65c' },
  fildisi: { label: 'Fildişi', paper: '#f7f2e6', ink: '#1d2738', line: '#8a6526' },
  komur: { label: 'Kömür', paper: '#18191c', ink: '#f1f1f1', line: '#b7bcc4' },
  zumrut: { label: 'Zümrüt', paper: '#0d352d', ink: '#f5f1e4', line: '#cba65c' },
  bordo: { label: 'Bordo', paper: '#4a1626', ink: '#f8efe6', line: '#d3aa73' },
} as const;
export type CardStyle = keyof typeof CARD_STYLES;

export const PRESENCES = {
  durusma: { label: 'Duruşmada', color: '#b42318' },
  toplanti: { label: 'Toplantıda', color: '#b25e09' },
  odak: { label: 'Odaklanıyor', color: '#6a3f8c' },
  izin: { label: 'İzinde', color: '#475569' },
} as const;
export type PresenceState = keyof typeof PRESENCES;

export const WIDGETS = [
  { id: 'greeting', label: 'Karşılama kartı' },
  { id: 'priorities', label: 'Günün Öncelikleri' },
  { id: 'attention', label: 'Dikkat gerektiren işler' },
  { id: 'calendar', label: 'Takvim' },
  { id: 'quick', label: 'Hızlı işlemler' },
  { id: 'cases', label: 'Devam Eden Dosyalar' },
] as const;
export type WidgetId = (typeof WIDGETS)[number]['id'];

/** Girişten sonra açılabilecek sayfalar; bürosu olmayan üyeye de açık olanlardan seçildi. */
export const START_PAGES = [
  { href: '/dashboard', label: 'Genel bakış' },
  { href: '/dashboard/cases', label: 'Dosyalar' },
  { href: '/dashboard/calendar', label: 'Takvim' },
  { href: '/dashboard/tasks', label: 'Görevler' },
  { href: '/dashboard/clients', label: 'Müvekkiller' },
  { href: '/tools/hukuk-ai', label: 'Noblerai' },
  { href: '/tools/udf', label: 'UDF Editörü' },
] as const;
const START_HREFS = START_PAGES.map((page) => page.href) as [string, ...string[]];

export const MAX_PINNED = 6;
/** Yıldızlanan kanun ("6098") ve maddeler ("6098:Madde 344"). */
export const MAX_LAW_FAVORITES = 100;
export const MAX_TEXT_STYLES = 20;
/** Bu bağlantılar gizlenemez; gizlenirse kullanıcı ayarlarına dönemez. */
export const ALWAYS_VISIBLE = ['/dashboard', '/dashboard/profile', '/dashboard/settings'];

const keys = <T extends string>(value: Record<T, unknown>) => Object.keys(value) as [T, ...T[]];
// Satır sonu ve denetim karakteri taşıyan metin başlıklarda bozuk görünür.
const line = (max: number) => z.string().trim().max(max).regex(/^[^\p{Cc}]*$/u);
const links = (max: number) => z.array(z.string().max(80).regex(/^\/[a-z0-9/?=&-]*$/)).max(max);

export const appearanceSchema = z.object({
  theme: z.enum(['light-mode', 'dark-mode', 'young-mode', 'reading-mode']),
  followSystem: z.boolean(),
  accent: z.enum(ACCENT_NAMES),
  fontFamily: z.enum(['inter', 'system', 'legalSans', 'serif', 'modernSans', 'mono']),
  fontSize: z.enum(['small', 'medium', 'large', 'xl']),
  lineHeight: z.enum(['compact', 'normal', 'relaxed']),
  sidebarDensity: z.enum(['comfortable', 'normal', 'compact']),
  contrastLevel: z.enum(['normal', 'high']),
  reduceMotion: z.boolean(),
});
export type SavedAppearance = z.infer<typeof appearanceSchema>;

const cardSchema = z.object({
  style: z.enum(keys(CARD_STYLES)),
  phone: z.string().trim().max(30).regex(/^[\d+()\s-]*$/),
  /** Boşsa hesabın e-postası yazılır. */
  email: line(120),
  kep: line(120),
  web: line(120),
  bar: line(60),
  registry: z.string().trim().max(12).regex(/^\d*$/),
  address: line(160),
}).strict();
export type BusinessCard = z.infer<typeof cardSchema>;

const presenceSchema = z.object({
  state: z.enum(keys(PRESENCES)),
  /** Boşsa kullanıcı kaldırana kadar geçerlidir. */
  until: z.string().datetime().nullable(),
}).strict();
export type Presence = z.infer<typeof presenceSchema>;

const px = z.string().max(16).regex(/^-?\d+(\.\d+)?px$/).nullable().optional();
/** UDF editöründe kişinin değiştirdiği veya eklediği metin türü. */
const textStyleSchema = z.object({
  id: z.string().max(40).regex(/^[\w-]+$/),
  label: z.string().trim().min(1).max(40),
  level: z.number().int().min(1).max(6).optional(),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
  underline: z.boolean().optional(),
  fontSize: z.number().min(1).max(200).optional(),
  color: z.string().max(40).regex(/^[#\w(),.% ]+$/).optional(),
  fontFamily: z.string().max(120).regex(/^[\p{L}\d ,"'-]+$/u).optional(),
  block: z.object({
    textAlign: z.enum(['left', 'center', 'right', 'justify']).nullable().optional(),
    lineHeight: z.string().max(8).regex(/^\d+(\.\d+)?$/).nullable().optional(),
    marginTop: px,
    marginBottom: px,
    marginLeft: px,
    marginRight: px,
    textIndent: px,
    tabStops: z.string().max(200).regex(/^[\d.:,]+$/).nullable().optional(),
  }).strict(),
}).strict();
export type SavedTextStyle = z.infer<typeof textStyleSchema>;

const fields = {
  card: cardSchema,
  presence: presenceSchema.nullable(),
  title: z.enum(['', ...TITLES]),
  displayName: line(40),
  about: line(160),
  avatarColor: z.enum(keys(AVATAR_COLORS)),
  cover: z.enum([...keys(COVERS), 'foto']),
  startPage: z.enum(START_HREFS),
  pinned: links(MAX_PINNED),
  hidden: links(40),
  lawFavorites: z.array(z.string().max(40).regex(/^\d{1,5}(?::[\p{L}\d ()/-]{1,30})?$/u)).max(MAX_LAW_FAVORITES),
  textStyles: z.array(textStyleSchema).max(MAX_TEXT_STYLES),
  hiddenWidgets: z.array(z.enum(WIDGETS.map((item) => item.id) as [WidgetId, ...WidgetId[]])).max(WIDGETS.length),
  appearance: appearanceSchema,
};

export const personalizationPatch = z.object(fields).partial().strict();
export type PersonalizationPatch = z.infer<typeof personalizationPatch>;
export type Personalization = Required<Omit<PersonalizationPatch, 'appearance'>> & { appearance?: SavedAppearance };

export const DEFAULT_PERSONALIZATION: Personalization = {
  title: '',
  displayName: '',
  about: '',
  avatarColor: 'navy',
  cover: 'gece',
  startPage: '/dashboard',
  pinned: [],
  hidden: [],
  lawFavorites: [],
  textStyles: [],
  hiddenWidgets: [],
  card: { style: 'lacivert', phone: '', email: '', kep: '', web: '', bar: '', registry: '', address: '' },
  presence: null,
};

/** Süresi dolan durum artık gösterilmez. */
export function activePresence(presence: Presence | null | undefined, now = Date.now()): Presence | null {
  return presence && (!presence.until || Date.parse(presence.until) > now) ? presence : null;
}

/** Kayıttan okur. Tanınmayan bir alan yalnız kendisi varsayılana döner, diğerleri korunur. */
export function readPersonalization(value: unknown): Personalization {
  const source = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  const result: Record<string, unknown> = { ...DEFAULT_PERSONALIZATION };
  for (const [key, schema] of Object.entries(fields)) {
    const parsed = schema.safeParse(source[key]);
    if (parsed.success) result[key] = parsed.data;
  }
  return result as Personalization;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? [parts[0], parts.at(-1)!] : parts;
  return letters.map((part) => [...part][0]).join('').toLocaleUpperCase('tr-TR') || '?';
}

/** Hitap adı yazılmadıysa ad soyadın son kelimesi (soyadı) dışındaki kısmı kullanılır. */
export function callName(settings: Pick<Personalization, 'displayName'>, fullName: string): string {
  if (settings.displayName) return settings.displayName;
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  return (parts.length > 1 ? parts.slice(0, -1) : parts).join(' ');
}

export function greeting(hour: number): string {
  if (hour >= 5 && hour < 12) return 'Günaydın';
  if (hour >= 12 && hour < 18) return 'İyi günler';
  return 'İyi akşamlar';
}
