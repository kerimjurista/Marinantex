import {
  LayoutDashboard,
  Briefcase,
  CalendarDays,
  CheckSquare,
  Users,
  Building2,
  Newspaper,
  PenTool,
  FileType,
  Search,
  CalendarClock,
  UserCircle2,
  Settings,
  UserPlus,
  Gem,
  Trash2,
  MessagesSquare,
  Globe,
} from 'lucide-react';
import { ALWAYS_VISIBLE, type Personalization } from '@/lib/personalization/settings';
import { SOCIAL_OPEN } from '@/lib/page-routes';
import { aracSihirbaziNavItems } from '@/lib/arac-sihirbazi/nav-item';
const TRASH_HREF = '/dashboard/trash';
const SOCIAL_HREF = '/social';
/** Yalnız büro hesabında açılan sayfalar; misafirin kayıtları tarayıcı sekmesinde durur, menüsünde görünmezler. */
export const OFFICE_ONLY: readonly string[] = [TRASH_HREF, SOCIAL_HREF];
const ACCOUNT_GROUP = 'Yönetim';
export const NAV_GROUPS = [
  {
    label: 'Çalışma Alanı',
    items: [
      { href: '/dashboard', label: 'Genel bakış', icon: LayoutDashboard },
      { href: '/dashboard/cases', label: 'Dosyalar', icon: Briefcase },
      { href: '/dashboard/calendar', label: 'Takvim', icon: CalendarDays },
      { href: '/dashboard/tasks', label: 'Görevler', icon: CheckSquare },
      { href: '/dashboard/clients', label: 'Müvekkiller', icon: Users },
      { href: '/tools/sure-hesaplayici', label: 'Süre ve Tahsilat', icon: CalendarClock },
      { href: '/office?tab=notifications', label: 'Ofisim', icon: Building2 },
      { href: '/dashboard/news', label: 'Haberler', icon: Newspaper },
      ...(SOCIAL_OPEN ? [{ href: SOCIAL_HREF, label: 'LexWoow', icon: MessagesSquare } as const] : []),
      { href: '/dashboard/site', label: 'Web sitem', icon: Globe },
      { href: '/tools/hukuk-ai', label: 'Noblerai', icon: PenTool },
      ...aracSihirbaziNavItems,
      { href: '/tools/udf', label: 'UDF Editörü', icon: FileType },
      { href: '/tools/kaynak-ictihat-arama', label: 'Kaynak / İçtihat Arama', icon: Search },
    ],
  },
  {
    label: ACCOUNT_GROUP,
    items: [
      { href: '/dashboard/profile', label: 'Profil', icon: UserCircle2 },
      { href: '/dashboard/pro', label: 'Pro', icon: Gem },
      { href: '/dashboard/settings', label: 'Ayarlar', icon: Settings },
      { href: '/dashboard/invites', label: 'Davetler', icon: UserPlus },
      { href: TRASH_HREF, label: 'Çöp Kutusu', icon: Trash2 },
    ],
  },
] as const;

/** Kendi menü satırı olmayan sayfalar, bağlı oldukları satırla açılır. */
export const NAV_PARENTS: Record<string, string> = { '/dashboard/time-billing': '/tools/sure-hesaplayici', '/tools/dilekce-sihirbazi': '/tools/udf' };

type NavItem = (typeof NAV_GROUPS)[number]['items'][number];

/** Sabitlenen sayfalar kendi başlığıyla en üste taşınır, gizlenenler menüden çıkar. */
export function personalNav({ pinned, hidden }: Pick<Personalization, 'pinned' | 'hidden'>, office = true): { label: string; items: NavItem[] }[] {
  const all = NAV_GROUPS.flatMap((group): NavItem[] => [...group.items]).filter((item) => office || !OFFICE_ONLY.includes(item.href));
  const first = [...new Set(pinned.map((href) => NAV_PARENTS[href] ?? href))].flatMap((href) => all.filter((item) => item.href === href));
  const rest = NAV_GROUPS.map((group) => ({
    label: group.label,
    items: ([...group.items] as NavItem[]).filter((item) => all.includes(item) && !first.includes(item) && !hidden.includes(item.href)),
  }));
  return [{ label: 'Sabitlediklerim', items: first }, ...rest].filter((group) => group.items.length > 0);
}

/** Yan menüde araçlar büronun günlük sayfalarından ayrı durur. */
const TOOLS: readonly string[] = ['/tools/hukuk-ai', '/tools/arac-sihirbazi', '/tools/udf', '/tools/kaynak-ictihat-arama'];
/** Yan menünün satırları. Hesap sayfaları burada değil, alttaki hesap düğmesinde durur; sabitlenen hesap sayfası yine başa gelir. */
export const sidebarNav = (settings: Pick<Personalization, 'pinned' | 'hidden'>, office = true) =>
  personalNav(settings, office)
    .filter((group) => group.label !== ACCOUNT_GROUP)
    .flatMap((group) =>
      group.label !== NAV_GROUPS[0].label
        ? [group]
        : [
            { label: 'Büro', items: group.items.filter((item) => !TOOLS.includes(item.href)) },
            { label: 'Araçlar', items: group.items.filter((item) => TOOLS.includes(item.href)) },
          ],
    )
    .filter((group) => group.items.length > 0);

/** İkonun mürekkep rengi; aynı sayfa her yerde aynı renktedir. Renkler app/globals.css içindedir. */
export const NAV_INK: Record<string, string> = {
  '/dashboard': 'yesil',
  '/dashboard/cases': 'kehribar',
  '/dashboard/calendar': 'kiremit',
  '/dashboard/tasks': 'zeytin',
  '/dashboard/clients': 'lacivert',
  '/tools/sure-hesaplayici': 'mor',
  '/office?tab=notifications': 'petrol',
  '/dashboard/news': 'kehribar',
  '/tools/hukuk-ai': 'yesil',
  '/tools/arac-sihirbazi': 'kiremit',
  '/tools/udf': 'lacivert',
  '/tools/kaynak-ictihat-arama': 'mor',
};

/** Hesap düğmesinin sayfaları; sabitlenmiş olanlar da burada kalır, Profil ve Ayarlar gizlenemez. */
export const accountNav = ({ hidden }: Pick<Personalization, 'hidden'>, office = true): NavItem[] =>
  personalNav({ pinned: [], hidden: hidden.filter((href) => !ALWAYS_VISIBLE.includes(href)) }, office).find((group) => group.label === ACCOUNT_GROUP)?.items ?? [];
