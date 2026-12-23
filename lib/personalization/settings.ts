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
export type Cover = keyof typeof COVERS;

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

const fields = {
  title: z.enum(['', ...TITLES]),
  displayName: line(40),
  about: line(160),
  avatarColor: z.enum(keys(AVATAR_COLORS)),
  cover: z.enum(keys(COVERS)),
  startPage: z.enum(START_HREFS),
  pinned: links(MAX_PINNED),
  hidden: links(40),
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
  hiddenWidgets: [],
};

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
