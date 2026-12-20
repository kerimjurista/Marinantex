'use client';

import { RecordContent } from '@/components/guest/workspace';
import { Suspense } from 'react';
import { usePathname } from 'next/navigation';
import { DashboardHeader } from '@/components/layout/dashboard-header';
import { DashboardSidebar } from '@/components/layout/dashboard-sidebar';

import { CommandPalette } from '@/components/ui/command-palette';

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
  const isImmersiveRoute = isSeneceaRoute || isLoungeRoute;

  if (isMailWorkspaceRoute) {
    return (
      <div className="min-h-screen w-full bg-white">
        <main className="min-h-screen w-full bg-white">{children}</main>
      </div>
    );
  }

  return (
    <div className="app-glass-shell lex-workspace flex min-h-screen">
      {/* Global Ctrl+K command palette — tüm dashboard sayfalarında aktif */}
      <CommandPalette />

      <Suspense fallback={<div className="hidden w-[280px] md:block" />}>
        <DashboardSidebar />
      </Suspense>

      <div className="app-main-pane max-md:pt-14 flex min-w-0 flex-1 flex-col">
        {isImmersiveRoute ? (
          <main className="app-main-content flex min-h-0 flex-1 p-0">
            <div className="h-full min-h-0 w-full">{children}</div>
          </main>
        ) : (
          <>
            <DashboardHeader />
            <main className="app-main-content min-w-0 flex-1 space-y-6 p-3 sm:p-4 md:p-6 lg:p-7 !pb-28">
              <div className="mx-auto w-full max-w-[1400px]">
                <RecordContent>{children}</RecordContent>
              </div>
            </main>
          </>
        )}
      </div>
    </div>
  );
}
