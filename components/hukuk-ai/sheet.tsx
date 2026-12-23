import { useEffect, useRef, type ReactNode } from 'react';
import { useReturnFocus } from '@/components/ui/workspace-dialog';

/** Noblerai pencereleri: Esc ile kapanır, odak açan düğmeye döner. */
export function Sheet({ title, close, busy, wide, side, children }: { title: string; close: () => void; busy?: boolean; wide?: boolean; side?: boolean; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useReturnFocus();
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className={'noblerai-dialog hai-sheet' + (wide ? ' noblerai-pdf' : '') + (side ? ' hai-side' : '')}
      aria-labelledby="hai-sheet-title"
      onKeyDown={(event) => event.key === 'Escape' && event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
    >
      <h2 id="hai-sheet-title">{title}</h2>
      {children}
    </dialog>
  );
}
