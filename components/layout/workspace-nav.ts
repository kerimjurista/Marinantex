import {
  LayoutDashboard,
  Briefcase,
  CalendarDays,
  CheckSquare,
  Users,
  Wallet,
  FileText,
  Building2,
  Newspaper,
  PenTool,
  FileSignature,
  FileType,
  Search,
  CalendarClock,
  UserCircle2,
  Settings,
  UserPlus,
} from 'lucide-react';
import { aracSihirbaziNavItems } from '@/lib/arac-sihirbazi/nav-item';
export const NAV_GROUPS = [
  {
    label: 'Çalışma Alanı',
    items: [
      { href: '/dashboard', label: 'Genel bakış', icon: LayoutDashboard },
      { href: '/dashboard/cases', label: 'Dosyalar', icon: Briefcase },
      { href: '/dashboard/calendar', label: 'Takvim', icon: CalendarDays },
      { href: '/dashboard/tasks', label: 'Görevler', icon: CheckSquare },
      { href: '/dashboard/clients', label: 'Müvekkiller', icon: Users },
      { href: '/dashboard/time-billing', label: 'Zaman ve Tahsilat', icon: Wallet },
      { href: '/office?tab=notifications', label: 'Ofisim', icon: Building2 },
      { href: '/dashboard/news', label: 'Haberler', icon: Newspaper },
      { href: '/tools/hukuk-ai', label: 'Noblerai', icon: PenTool },
      { href: '/tools/dilekce-sihirbazi', label: 'Dilekçe Sihirbazı', icon: FileSignature },
      ...aracSihirbaziNavItems,
      { href: '/tools/sure-hesaplayici', label: 'Süre Hesaplayıcı', icon: CalendarClock },
      { href: '/tools/udf', label: 'UDF Editörü', icon: FileType },
      { href: '/tools/kaynak-ictihat-arama', label: 'Kaynak / İçtihat Arama', icon: Search },
    ],
  },
  {
    label: 'Yönetim',
    items: [
      { href: '/dashboard/profile', label: 'Profil', icon: UserCircle2 },
      { href: '/dashboard/settings', label: 'Ayarlar', icon: Settings },
      { href: '/dashboard/invites', label: 'Davetler', icon: UserPlus },
    ],
  },
] as const;
