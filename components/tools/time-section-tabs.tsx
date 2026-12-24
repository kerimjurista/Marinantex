'use client';

import type { Route } from 'next';
import { useSearchParams } from 'next/navigation';
import { WorkspaceLink } from '@/components/guest/context';
import { cn } from '@/lib/utils';

const TABS = [
  { id: 'sure', href: '/tools/sure-hesaplayici', label: 'Süre Hesaplayıcı' },
  { id: 'tahsilat', href: '/dashboard/time-billing', label: 'Çalışma ve Tahsilat' },
] as const;

/** Süre ve Tahsilat bölümünün iki sayfası; açık dosya seçimi sekmeler arasında korunur. */
export function TimeSectionTabs({ current }: { current: (typeof TABS)[number]['id'] }) {
  const caseId = useSearchParams()?.get('caseId');
  const query = caseId ? '?caseId=' + encodeURIComponent(caseId) : '';
  return (
    <nav aria-label="Süre ve Tahsilat" className="mb-4 flex gap-1 border-b border-[var(--main-border,var(--border))]">
      {TABS.map((tab) => (
        <WorkspaceLink
          key={tab.id}
          href={(tab.href + query) as Route}
          aria-current={tab.id === current ? 'page' : undefined}
          className={cn(
            '-mb-px inline-flex min-h-[44px] items-center border-b-2 px-3 text-sm',
            tab.id === current
              ? 'border-[var(--primary)] font-semibold text-[var(--main-text,var(--text))]'
              : 'border-transparent text-[var(--main-muted,var(--secondary))] hover:text-[var(--main-text,var(--text))]',
          )}
        >
          {tab.label}
        </WorkspaceLink>
      ))}
    </nav>
  );
}
