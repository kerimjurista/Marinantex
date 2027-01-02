'use client';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';

/** "⋯" menüsü. Seçimle, Esc ile veya dışarı tıklanınca kapanır; data-keep-open taşıyan düğme menüyü açık tutar. */
export function Menu({ label, className = '', disabled, children }: { label: string; className?: string; disabled?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const list = box.current?.querySelector('.hai-menu-items');
    list?.querySelector<HTMLElement>(':is(button,a):not(:disabled)')?.focus({ preventScroll: true });
    list?.scrollIntoView({ block: 'nearest' });
    const outside = (event: Event) => {
      if (event.target instanceof Node && !box.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [open]);
  const close = () => {
    trigger.current?.focus();
    setOpen(false);
  };
  return (
    <div
      ref={box}
      className={'hai-menu ' + className}
      onKeyDown={(event) => {
        if (!open || event.key !== 'Escape') return;
        event.stopPropagation();
        close();
      }}
    >
      <button ref={trigger} type="button" className="hai-menu-open" title={label} aria-label={label} aria-expanded={open} aria-controls={open ? id : undefined} disabled={disabled} onClick={() => setOpen(!open)}>
        <MoreHorizontal aria-hidden="true" />
      </button>
      {open && (
        <div
          id={id}
          className="hai-menu-items"
          // Odak önce düğmeye döner; seçilen işlem pencere açarsa kapanınca odak yine buraya gelir.
          onClickCapture={(event) => {
            const item = event.target instanceof Element ? event.target.closest('button,a') : null;
            if (item && !item.hasAttribute('data-keep-open')) trigger.current?.focus();
          }}
          onClick={(event) => {
            const item = event.target instanceof Element ? event.target.closest('button,a') : null;
            if (item && !item.hasAttribute('data-keep-open')) setOpen(false);
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}
