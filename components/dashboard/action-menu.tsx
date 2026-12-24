'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** Seyrek kullanılan işlemleri tek düğmede toplar. Dışarı tıklama, Esc veya seçimle kapanır. */
export function ActionMenu({ label, trigger, className, solid = false, beside = false, disabled, children }: {
  label: string;
  trigger: ReactNode;
  className?: string;
  /** Ekranın asıl işlemi için dolu düğme. */
  solid?: boolean;
  /** Geniş ekranda menü düğmenin soluna açılır; sağ kenardaki yüzen düğme üstüne binmez. */
  beside?: boolean;
  disabled?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    list.current?.scrollIntoView({ block: 'nearest' });
    const onPointer = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div
      ref={box}
      className="relative"
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button ref={button} type="button" aria-label={label} aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)} className={cn(solid ? solidButton : quietButton, className)}>
        {trigger}
      </button>
      {open && (
        <div
          ref={list}
          // Seçilen işlem pencere açarsa, pencere kapanınca odak bu düğmeye döner.
          onClickCapture={() => button.current?.focus()}
          onClick={() => setOpen(false)}
          className={cn(
            'absolute right-0 top-full z-30 mt-1 grid w-max min-w-52 max-w-[80vw] scroll-mb-24 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1.5 text-sm text-[var(--text)] shadow-[0_12px_32px_#0003]',
            beside && 'sm:right-full sm:top-0 sm:mr-2 sm:mt-0',
          )}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export const quietButton =
  'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--text)] hover:bg-[color-mix(in_srgb,var(--surface),var(--primary)_10%)] disabled:opacity-60';
export const solidButton =
  'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg border border-transparent bg-[var(--ink-accent,#1a4447)] px-4 text-sm font-semibold text-white hover:bg-[var(--ink-accent,#1a4447)] hover:brightness-110 disabled:opacity-60';
export const menuItem =
  'flex min-h-10 w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left hover:bg-[color-mix(in_srgb,var(--surface),var(--primary)_10%)] disabled:opacity-60';
export const field =
  'min-h-10 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--text)]';
export const panel = 'rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-[var(--text)] sm:p-5';
export const muted = 'text-[color-mix(in_srgb,var(--text)_72%,var(--surface))]';
