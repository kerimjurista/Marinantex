'use client';

import { usePathname } from 'next/navigation';
import { useGuest, WorkspaceLink } from '@/components/guest/context';

import { logoutAndRedirectAction } from '@/app/(auth)/actions';
import { Button } from '@/components/ui/button';
import { CommandPaletteTrigger } from '@/components/ui/command-palette';

import { cn } from '@/lib/utils';

const ROUTE_MAP: Record<string, string> = {
  '/editor': 'Belgeler',
  '/dashboard': 'Genel bakış',
  '/dashboard/tasks': 'Görevler',
  '/dashboard/calendar': 'Takvim',
  '/dashboard/news': 'Haberler',
  '/tools/dilekce-sihirbazi': 'Dilekçe Sihirbazı',
  '/tools/udf': 'UDF Editörü',
  '/tools/sure-hesaplayici': 'Süre Hesaplayıcı',
  '/dashboard/cases': 'Dosyalar',
  '/dashboard/mail': 'E-posta',
  '/mail': 'E-posta',
  '/dashboard/clients': 'Müvekkiller',
  '/dashboard/portal-demo': 'Müvekkil Demo',
  '/dashboard/time-billing': 'Zaman ve Tahsilat',
  '/dashboard/lounge': 'Lounge',
  '/dashboard/profile': 'Profil',
  '/dashboard/settings': 'Ayarlar',
  '/dashboard/invites': 'Davetler',
  '/dashboard/corpus': 'Kaynak havuzu',
  '/office': 'Ofisim',
  '/tools/hukuk-ai': 'Noblerai',
  '/tools/arac-sihirbazi': 'Araç Sihirbazı',
  // '/tools/senecea': 'Sohbet',
  '/tools/kaynak-ictihat-arama': 'Kaynak / İçtihat Arama',
  '/tools/calculator/interest': 'Faiz Hesaplayıcı',
  '/tools/calculator/smm': 'SMM Aracı',
  '/tools/calculator/execution': 'İcra masrafı',
  '/portal': 'Müvekkil Portalı',
  '/portal/cases': 'Dosya Detayı',
  '/portal/documents': 'Portal Belgeler',
  '/portal/search': 'Portal Arama',
};

function useBreadcrumbs(): { label: string; href: string }[] {
  const pathname = usePathname();
  const guest = useGuest();
  const safePathname = guest?.path ?? pathname ?? '/dashboard';
  const segments = safePathname.split('/').filter(Boolean);
  const crumbs: { label: string; href: string }[] = [];

  let accumulated = '';
  for (const seg of segments) {
    accumulated += `/${seg}`;
    const label = ROUTE_MAP[accumulated];
    if (label) {
      crumbs.push({ label, href: accumulated });
    }
  }
  return crumbs;
}

export function DashboardHeader() {
  const guest = useGuest();
  const breadcrumbs = useBreadcrumbs();
  const currentTitle = breadcrumbs.at(-1)?.label ?? 'Panel';
  // Dosya detayında sayfanın H1'i dosya adıdır; üst çubuk konumu gösterir.
  const caseId = guest?.path.match(/^\/dashboard\/cases\/([^/]+)$/)?.[1];
  const caseFile = caseId
    ? guest?.files().find((f) => f.id === decodeURIComponent(caseId) || f.caseCode === decodeURIComponent(caseId))
    : undefined;

  return (
    <header
      className={cn(
        'app-glass-topbar sticky top-0 z-20 border-b border-[var(--main-border,var(--border))] px-4 py-3 max-md:pl-14 md:px-6',
        'bg-[color-mix(in_srgb,var(--main-surface-0,var(--surface)),transparent_4%)] backdrop-blur-[var(--blur-heavy)]',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          {caseFile ? (
            <nav aria-label="Konum" className="truncate text-xl font-semibold leading-tight tracking-[-0.01em] text-[var(--main-text,var(--text))]">
              <WorkspaceLink href="/dashboard/cases" className="hover:underline">
                Dosyalar
              </WorkspaceLink>
              <span aria-hidden="true" className="px-2 text-[var(--main-muted,var(--secondary))]">
                /
              </span>
              <span aria-current="page">{caseFile.title}</span>
            </nav>
          ) : (
            <h1 className="truncate text-xl font-semibold leading-tight tracking-[-0.01em] text-[var(--main-text,var(--text))]">
              {currentTitle}
            </h1>
          )}
        </div>

        <div className="flex flex-shrink-0 items-center gap-2">
          <div className="hidden sm:block">
            <CommandPaletteTrigger />
          </div>
          {guest && !guest.signedIn ? (
            <a className="login-action" href="/login?switch=1">
              Giriş Yap
            </a>
          ) : (
            <form action={logoutAndRedirectAction}>
              <Button type="submit" variant="outline" size="sm">
                Çıkış yap
              </Button>
            </form>
          )}
        </div>
      </div>
    </header>
  );
}
