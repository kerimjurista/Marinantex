'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';

// Geri alınması zor işlemler için onay: odak "Vazgeç"te başlar, kapanınca açan düğmeye döner.
export function ConfirmDialog({ title, action, destructive = true, cancelLabel = 'Vazgeç', extra, cancel, confirm, children }: {
  title: string;
  action: string;
  destructive?: boolean;
  cancelLabel?: string;
  /** Vazgeç ile onay arasındaki düğme. */
  extra?: ReactNode;
  cancel: () => void;
  confirm: () => void;
  children: ReactNode;
}) {
  const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement));
  useEffect(
    () => () => {
      requestAnimationFrame(() => {
        if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
      });
    },
    [opener],
  );
  // Sayfa bölümlerinin kendi düğme ve başlık stilleri pencereye bulaşmasın.
  return createPortal(
    <WorkspaceDialog label={title} close={cancel}>
      <div
        className={`w-full ${extra ? 'max-w-lg' : 'max-w-md'} rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-[var(--text)]`}
        onKeyDown={(event) => {
          // Esc yalnızca bu pencereyi kapatsın, arkadaki paneli değil.
          if (event.key === 'Escape') event.stopPropagation();
        }}
      >
        <h2 className="text-lg font-semibold">{title}</h2>
        <div className="my-4 space-y-3 text-sm">{children}</div>
        <div className="flex flex-wrap justify-end gap-3">
          <Button type="button" autoFocus variant="outline" onClick={cancel}>{cancelLabel}</Button>
          {extra}
          <Button type="button" variant={destructive ? 'destructive' : 'default'} onClick={confirm}>{action}</Button>
        </div>
      </div>
    </WorkspaceDialog>,
    document.querySelector('.lex-workspace') ?? document.body,
  );
}
