'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

const TABS = [['/dashboard/site', 'Site'], ['/dashboard/site/mesajlar', 'Mesajlar'], ['/dashboard/site/yayinlar', 'Yayınlar'], ['/dashboard/site/ekip', 'Ekip'], ['/dashboard/site/bulten', 'E-bülten']] as const;

export function SiteTabs() {
  const path = usePathname();
  return (
    <nav aria-label="Web sitem bölümleri" className="flex gap-1 overflow-x-auto border-b border-[var(--border)]">
      {TABS.map(([href, label]) => (
        <Link key={href} href={href as Route} aria-current={path === href ? 'page' : undefined}
          className={cn('inline-flex min-h-11 shrink-0 items-center border-b-2 px-3 text-sm font-semibold sm:px-4', path === href ? 'border-[var(--primary)]' : 'border-transparent text-[var(--secondary)]')}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
