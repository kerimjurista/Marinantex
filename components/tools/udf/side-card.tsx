'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { X, type LucideIcon } from 'lucide-react';

const FLOATING = 'fixed bottom-10 right-4 z-[200] max-h-[min(36rem,calc(100dvh-8rem))] w-[min(29rem,calc(100vw-2rem))] rounded-xl border shadow-[0_12px_40px_rgba(15,23,42,0.28)]';
const DOCKED = 'w-[22rem] shrink-0 border-l max-md:h-[45%] max-md:w-full max-md:border-l-0 max-md:border-t';

/** Sağ altta açılan, belgeyi kapatmayan kart. `docked` ise sayfanın yanında, dar ekranda altında durur ve metni örtmez. */
export function SideCard({ title, icon: Icon, close, footer, docked = false, children }: { title: string; icon: LucideIcon; close: () => void; footer?: ReactNode; docked?: boolean; children: ReactNode }) {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !window.document.querySelector('dialog[open], [role=menu]')) closeRef.current();
    };
    window.document.addEventListener('keydown', onKey);
    return () => window.document.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div
      role="dialog"
      aria-label={title}
      data-docked={docked || undefined}
      className={`flex flex-col border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--text)] ${docked ? DOCKED : FLOATING}`}
    >
      <header className="flex items-center gap-2 border-b border-[var(--border)] px-4 py-2.5">
        <Icon className="h-4 w-4 shrink-0" aria-hidden />
        <h2 className="min-w-0 flex-1 truncate font-semibold">{title}</h2>
        <button type="button" aria-label="Kartı kapat" onClick={close}>
          <X className="h-4 w-4" />
        </button>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">{children}</div>
      {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] px-4 py-2.5">{footer}</footer>}
    </div>
  );
}
