'use client';

import type { ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { cn } from '@/lib/utils';

type Section = { id: string; label: string; content: ReactNode };

/** Açık bölüm adreste tutulur (?bolum=gorunum); menüdeki bağlantılar doğrudan bölümü açar. */
export function ProfileSections({ sections }: { sections: Section[] }) {
  const wanted = useSearchParams()?.get('bolum');
  const open = sections.find((section) => section.id === wanted) ?? sections[0];
  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <nav aria-label="Profil bölümleri" className="flex gap-1 overflow-x-auto border-b border-[var(--border)]">
        {sections.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            aria-current={id === open.id ? 'page' : undefined}
            onClick={() => {
              const url = new URL(window.location.href);
              url.searchParams.set('bolum', id);
              window.history.pushState(null, '', url);
            }}
            className={cn(
              'min-h-11 shrink-0 border-b-2 px-3 text-sm sm:px-4',
              id === open.id ? 'border-[var(--primary)] font-semibold text-[var(--text)]' : 'border-transparent text-[var(--secondary)] hover:text-[var(--text)]',
            )}
          >
            {label}
          </button>
        ))}
      </nav>
      {open.content}
    </div>
  );
}
