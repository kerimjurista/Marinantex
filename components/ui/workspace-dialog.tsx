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

export function WorkspaceDialog({ label, close, busy, keepInput, children }: {
  label: string;
  close: () => void;
  busy?: boolean;
  /** Alanlara yazıldıysa Esc pencereyi hemen kapatmaz, önce sorar. */
  keepInput?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const typed = useRef(false);
  const [leaving, setLeaving] = useState(false);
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
      onInput={() => {
        typed.current = true;
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (busy || leaving) return;
        if (keepInput && typed.current) setLeaving(true);
        else close();
      }}
      className="m-auto !outline-none max-h-[90vh] w-fit max-w-[96vw] overflow-y-auto overscroll-contain rounded-2xl border-0 bg-transparent p-0 text-[var(--text)] backdrop:bg-black/45 open:grid open:w-[min(96vw,56rem)] open:justify-items-center"
    >
      {children}
      {leaving && (
        <LeaveQuestion
          stay={() => setLeaving(false)}
          leave={() => {
            setLeaving(false);
            close();
          }}
        />
      )}
    </dialog>
  );
}

function LeaveQuestion({ stay, leave }: { stay: () => void; leave: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const field = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      // Yazmaya kaldığı alandan devam eder.
      if (field instanceof HTMLElement && field.isConnected) field.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label="Yazdıklarınız silinsin mi?"
      onCancel={(event) => {
        event.preventDefault();
        stay();
      }}
      // İçteki pencerenin tuşları, alttaki formun kısayollarını çalıştırmasın.
      onKeyDown={(event) => event.stopPropagation()}
      className="m-auto w-[min(92vw,26rem)] rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-[var(--text)] backdrop:bg-black/45"
    >
      <h2 className="text-lg font-semibold">Yazdıklarınız silinsin mi?</h2>
      <p className="my-4 text-sm">Pencereyi kapatırsanız kaydetmediğiniz bilgiler silinir.</p>
      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" autoFocus onClick={stay} className="min-h-11 rounded-lg border border-[var(--border)] px-4 text-sm font-semibold">Yazmaya devam et</button>
        <button type="button" onClick={leave} className="min-h-11 rounded-lg bg-[var(--error)] px-4 text-sm font-semibold text-white">Sil ve kapat</button>
      </div>
    </dialog>
  );
}
