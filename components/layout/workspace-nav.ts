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
} from 'lucide-react';
import type { Personalization } from '@/lib/personalization/settings';
import { aracSihirbaziNavItems } from '@/lib/arac-sihirbazi/nav-item';
const TRASH_HREF = '/dashboard/trash';
const SOCIAL_HREF = '/social';
/** Yalnız büro hesabında açılan sayfalar; misafirin ve bürosuz üyenin menüsünde görünmezler. */
export const OFFICE_ONLY: readonly string[] = [TRASH_HREF, SOCIAL_HREF];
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
      { href: SOCIAL_HREF, label: 'LexWoow', icon: MessagesSquare },
      { href: '/tools/hukuk-ai', label: 'Noblerai', icon: PenTool },
      ...aracSihirbaziNavItems,
      { href: '/tools/udf', label: 'UDF Editörü', icon: FileType },
      { href: '/tools/kaynak-ictihat-arama', label: 'Kaynak / İçtihat Arama', icon: Search },
    ],
  },
  {
    label: 'Yönetim',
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
