'use client';

import type { ReactNode } from 'react';
import { FileDrop } from '@/components/ui/file-drop';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';

export function DialogFrame({ title, close, busy, wide, keepInput, onFiles, children }: {
  title: string;
  close: () => void;
  busy?: boolean;
  wide?: boolean;
  keepInput?: boolean;
  /** Pencereye bırakılan dosyalar. */
  onFiles?: (files: File[]) => void;
  children: ReactNode;
}) {
  return (
    <WorkspaceDialog label={title} close={close} busy={busy} keepInput={keepInput}>
      <div className={`${wide ? 'w-[min(94vw,52rem)]' : 'w-[min(92vw,34rem)]'} rounded-2xl bg-[var(--surface)] p-5 text-[var(--text)]`}>
        <FileDrop disabled={busy || !onFiles} onFiles={(files) => onFiles?.(files)} className="space-y-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          {children}
        </FileDrop>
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
