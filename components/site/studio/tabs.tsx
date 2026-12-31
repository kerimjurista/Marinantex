'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

const TABS = [['/dashboard/site', 'Site'], ['/dashboard/site/yayinlar', 'Yayınlar']] as const;

export function SiteTabs() {
  const path = usePathname();
  return (
    <nav aria-label="Web sitem bölümleri" className="flex gap-1 border-b border-[var(--border)]">
      {TABS.map(([href, label]) => (
        <Link key={href} href={href as Route} aria-current={path === href ? 'page' : undefined}
          className={cn('-mb-px inline-flex min-h-11 items-center border-b-2 px-4 text-sm font-semibold', path === href ? 'border-[var(--primary)]' : 'border-transparent text-[var(--secondary)]')}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
