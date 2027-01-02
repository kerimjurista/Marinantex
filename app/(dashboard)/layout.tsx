'use client';

import { RecordContent } from '@/components/guest/workspace';
import { WorkspaceLink } from '@/components/guest/context';
import type { Route } from 'next';
import { Suspense } from 'react';
import { usePathname } from 'next/navigation';
import { DashboardHeader } from '@/components/layout/dashboard-header';
import { DashboardSidebar } from '@/components/layout/dashboard-sidebar';

import { CommandPalette } from '@/components/ui/command-palette';
import { cn } from '@/lib/utils';

const QUICK_PAGES = [
  ['/dashboard', 'Özet'],
  ['/dashboard/calendar', 'Takvim'],
  ['/dashboard/tasks', 'Görevler'],
  ['/tools/hukuk-ai', 'Noblerai'],
] as const;

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const safePathname = pathname ?? '';
  const isMailWorkspaceRoute =
    safePathname === '/mail' ||
    safePathname.startsWith('/mail/') ||
    safePathname === '/dashboard/mail' ||
    safePathname.startsWith('/dashboard/mail/');
  const isSeneceaRoute =
    safePathname === '/tools/senecea' ||
    safePathname.startsWith('/tools/senecea/') ||
    safePathname === '/tools/senecea1' ||
    safePathname.startsWith('/tools/senecea1/');
  const isLoungeRoute = safePathname === '/dashboard/lounge' || safePathname.startsWith('/dashboard/lounge/');
  // Belge editörü ekranın tamamını kullanır; menü düğmesinin yerini kendi üst çubuğunda bırakır.
  const isDocumentRoute = safePathname === '/tools/udf';
  const isImmersiveRoute = isSeneceaRoute || isLoungeRoute || isDocumentRoute;

  if (isMailWorkspaceRoute) {
    return (
      <div className="min-h-screen w-full bg-white">
        <main className="min-h-screen w-full bg-white">{children}</main>
      </div>
    );
  }

  return (
    <div className="app-glass-shell lex-workspace flex min-h-screen">
      <a href="#icerik" className="skip-link">İçeriğe geç</a>
      {/* Global Ctrl+K command palette — tüm dashboard sayfalarında aktif */}
      <CommandPalette />

      <Suspense fallback={<div className="hidden w-[var(--sidebar-width)] md:block" />}>
        <DashboardSidebar />
      </Suspense>

      <div className={cn('app-main-pane flex min-w-0 flex-1 flex-col', isImmersiveRoute && !isDocumentRoute && 'max-md:pt-14')}>
        {isImmersiveRoute ? (
          <main id="icerik" tabIndex={-1} className={cn('app-main-content flex min-h-0 flex-1 p-0', isDocumentRoute && '!p-0')}>
            <div className="h-full min-h-0 w-full">{children}</div>
          </main>
        ) : (
          <>
            <DashboardHeader />
            <main id="icerik" tabIndex={-1} className="app-main-content min-w-0 flex-1 space-y-6 p-3 sm:p-4 md:p-6 lg:p-7 !pb-28">
              <div className="mx-auto w-full max-w-[1400px]">
                <RecordContent>{children}</RecordContent>
              </div>
            </main>
          </>
        )}
      </div>
      {!isImmersiveRoute && (
        <nav aria-label="Hızlı gezinme" className="quick-nav fixed inset-x-0 bottom-0 z-20 flex border-t bg-[var(--surface)] pb-[env(safe-area-inset-bottom)] pr-16 text-xs md:hidden print:hidden">
          {QUICK_PAGES.map(([href, label]) => (
            <WorkspaceLink key={href} href={href as Route} aria-current={safePathname === href ? 'page' : undefined}>{label}</WorkspaceLink>
          ))}
        </nav>
      )}
    </div>
  );
}
