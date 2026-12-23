'use client';

import type { ReactNode } from 'react';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';

export function DialogFrame({ title, close, busy, wide, children }: {
  title: string;
  close: () => void;
  busy?: boolean;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <WorkspaceDialog label={title} close={close} busy={busy}>
      <div className={`${wide ? 'w-[min(94vw,52rem)]' : 'w-[min(92vw,34rem)]'} space-y-4 rounded-2xl bg-[var(--surface)] p-5 text-[var(--text)]`}>
        <h2 className="text-lg font-semibold">{title}</h2>
        {children}
      </div>
    </WorkspaceDialog>
  );
}

export function DialogError({ children }: { children: string }) {
  return children ? (
    <p role="alert" className="text-sm text-red-700 dark:text-red-400">
      {children}
    </p>
  ) : null;
}
