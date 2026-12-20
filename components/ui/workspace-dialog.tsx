'use client';

import { useEffect, useRef, type ReactNode } from 'react';

export function WorkspaceDialog({ label, close, busy, children }: {
  label: string;
  close: () => void;
  busy?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
      }}
      className="m-auto max-h-[90vh] w-fit max-w-[96vw] overflow-y-auto overscroll-contain rounded-2xl border-0 bg-transparent p-0 backdrop:bg-black/45 open:grid open:w-[min(96vw,56rem)] open:justify-items-center"
    >
      {children}
    </dialog>
  );
}
