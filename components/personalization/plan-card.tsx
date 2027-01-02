import type { ReactNode } from 'react';
import { WorkspaceLink } from '@/components/guest/context';

export function PlanCard({ title, children, invite = true, pro = false }: { title: string; children: ReactNode; invite?: boolean; pro?: boolean }) {
  return (
    <section aria-label="Planım" className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm">
      <div className="min-w-0 flex-1 basis-64">
        <h2 className="text-lg font-semibold">{title}</h2>
        <div className="mt-1 text-sm">{children}</div>
      </div>
      {invite && (
        <WorkspaceLink href="/dashboard/pro" className="rounded-lg border border-[var(--border)] px-4 py-2 text-sm font-semibold">
          {pro ? 'Üyeliği yönet' : 'Pro’yu incele'}
        </WorkspaceLink>
      )}
    </section>
  );
}
