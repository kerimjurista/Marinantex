'use client';

import Link from 'next/link';
import type { Route } from 'next';
import { usePathname } from 'next/navigation';
import { MyAvatar } from '@/components/personalization/user-avatar';

const LINKS = [
  { href: '/portal', label: 'Dosyalarım' },
  { href: '/portal/messages', label: 'Mesajlar' },
  { href: '/portal/profile', label: 'Profilim' },
];

export function PortalNav() {
  const pathname = usePathname() ?? '';
  return (
    <nav aria-label="Portal" className="flex flex-wrap items-center gap-1 text-sm">
      {LINKS.map(({ href, label }) => {
        const current = href === '/portal' ? pathname === href || pathname.startsWith('/portal/cases/') : pathname === href;
        return (
          <Link
            key={href}
            href={href as Route}
            aria-current={current ? 'page' : undefined}
            className={
              'flex min-h-10 items-center gap-2 rounded-lg px-2 sm:px-3 ' +
              (current ? 'bg-[var(--surface)] font-semibold text-[var(--text)]' : 'text-[var(--main-muted,var(--secondary))] hover:underline')
            }
          >
            {href === '/portal/profile' && (
              <span className="hidden sm:inline-flex">
                <MyAvatar size={24} />
              </span>
            )}
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
