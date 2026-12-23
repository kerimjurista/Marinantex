'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Pencere kapanınca odağı açan düğmeye verir; düğme kalktıysa (ör. satır silindi) odak sayfa içeriğinde kalır. */
export function useReturnFocus() {
  // autoFocus pencere açılmadan odağı taşır; açan düğme bu yüzden ilk çizimde saklanır.
  const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement));
  useEffect(
    () => () => {
      requestAnimationFrame(() => {
        if (document.querySelector('dialog[open]')) return;
        const target =
          opener instanceof HTMLElement && opener !== document.body && opener.isConnected
            ? opener
            : document.getElementById('icerik');
        const active = document.activeElement;
        if (!active || active === document.body) target?.focus({ preventScroll: target !== opener });
      });
    },
    [opener],
  );
}

export function WorkspaceDialog({ label, close, busy, children }: {
  label: string;
  close: () => void;
  busy?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useReturnFocus();
  useEffect(() => {
    const dialog = ref.current!;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    // Odak alttaki düğmeye gitse de pencere başlığından görünür.
    dialog.scrollTop = 0;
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
      className="m-auto !outline-none max-h-[90vh] w-fit max-w-[96vw] overflow-y-auto overscroll-contain rounded-2xl border-0 bg-transparent p-0 text-[var(--text)] backdrop:bg-black/45 open:grid open:w-[min(96vw,56rem)] open:justify-items-center"
    >
      {children}
    </dialog>
  );
}
