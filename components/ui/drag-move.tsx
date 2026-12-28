'use client';

import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { GripVertical } from 'lucide-react';

/** Bırakılacak yer: `data-drop` değeri ve imlecin o alanın alt yarısında olup olmadığı. */
export type DropSpot = { key: string; lower: boolean };

const EDGE = 64;

/**
 * Kayıtları fareyle taşır. Bırakma yerleri `data-drop` ile işaretlenir.
 * Dokunmatik ekranda kaydırma bozulmasın diye sürükleme başlamaz; orada ve klavyede MoveGrip kullanılır.
 */
export function useDragMove<T>({ describe, onDrop }: {
  /** İmlecin yanındaki etiket. Yer uygun değilse null döner ve bırakma yok sayılır. */
  describe: (item: T, spot: DropSpot) => string | null;
  onDrop: (item: T, spot: DropSpot) => void;
}) {
  const [drag, setDrag] = useState<{ item: T; title: string; spot: DropSpot | null } | null>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const position = useRef({ x: 0, y: 0 });
  const handlers = useRef({ describe, onDrop });
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => {
    handlers.current = { describe, onDrop };
  });
  useEffect(() => () => stop.current?.(), []);

  const place = useCallback((node: HTMLDivElement | null) => {
    ghost.current = node;
    if (node) node.style.transform = `translate(${position.current.x + 14}px, ${position.current.y + 14}px)`;
  }, []);

  const start = (item: T, title: string) => (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0 || event.pointerType === 'touch' || event.ctrlKey) return;
    const source = event.currentTarget;
    const control = (event.target as Element).closest('a,button,input,select,textarea,label');
    // Satırdaki bağlantı ve düğmeler kendi işini yapar; tutamak ve kaydın kendi düğmesi sürüklenir.
    if (control && control !== source && !control.hasAttribute('data-drag-from')) return;
    stop.current?.();

    const from = { x: event.clientX, y: event.clientY };
    let spot: DropSpot | null = null;
    let active = false;
    let frame = 0;
    const page = document.documentElement.style;
    const before = { select: page.userSelect, cursor: page.cursor };
    const sideways = source.closest('.overflow-x-auto');

    const look = () => {
      const { x, y } = position.current;
      const target = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop]');
      let next: DropSpot | null = null;
      if (target) {
        const box = target.getBoundingClientRect();
        next = { key: target.dataset.drop!, lower: y > box.top + box.height / 2 };
        if (handlers.current.describe(item, next) === null) next = null;
      }
      if (next?.key !== spot?.key || next?.lower !== spot?.lower) {
        spot = next;
        setDrag({ item, title, spot });
      }
      return target;
    };
    const scroll = () => {
      const { x, y } = position.current;
      if (!look()?.hasAttribute('data-drop-fixed')) {
        const step = (value: number, end: number) => (value < EDGE ? value - EDGE : value > end - EDGE ? value - end + EDGE : 0) / 5;
        window.scrollBy({ top: step(y, window.innerHeight), behavior: 'instant' });
        if (sideways) {
          const box = sideways.getBoundingClientRect();
          sideways.scrollLeft += step(x - box.left, box.width);
        }
      }
      frame = requestAnimationFrame(scroll);
    };
    const move = (next: PointerEvent) => {
      if (next.pointerId !== event.pointerId) return;
      if (!next.buttons) return finish();
      position.current = { x: next.clientX, y: next.clientY };
      if (!active) {
        if (Math.hypot(next.clientX - from.x, next.clientY - from.y) < 6) return;
        active = true;
        window.getSelection()?.removeAllRanges();
        page.userSelect = 'none';
        page.cursor = 'grabbing';
        setDrag({ item, title, spot: null });
        frame = requestAnimationFrame(scroll);
      }
      if (ghost.current) place(ghost.current);
      look();
    };
    const finish = () => {
      stop.current = null;
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', drop);
      window.removeEventListener('pointercancel', finish);
      window.removeEventListener('blur', finish);
      window.removeEventListener('keydown', escape, true);
      if (!active) return;
      page.userSelect = before.select;
      page.cursor = before.cursor;
      setDrag(null);
      // Bırakma, altta kalan düğmeye tıklama sayılmasın.
      const swallow = (click: Event) => {
        click.preventDefault();
        click.stopPropagation();
      };
      window.addEventListener('click', swallow, true);
      setTimeout(() => window.removeEventListener('click', swallow, true), 0);
    };
    const drop = (next: PointerEvent) => {
      if (next.pointerId !== event.pointerId) return;
      position.current = { x: next.clientX, y: next.clientY };
      if (active) look();
      const target = active ? spot : null;
      finish();
      if (target) handlers.current.onDrop(item, target);
    };
    const escape = (key: KeyboardEvent) => {
      if (key.key !== 'Escape' || !active) return;
      key.preventDefault();
      key.stopPropagation();
      finish();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', drop);
    window.addEventListener('pointercancel', finish);
    window.addEventListener('blur', finish);
    window.addEventListener('keydown', escape, true);
    stop.current = finish;
  };

  const label = drag?.spot ? describe(drag.item, drag.spot) : null;
  const preview: ReactNode = drag && (
    <Floating>
      <div ref={place} aria-hidden="true" className="drag-ghost">
        <b>{drag.title}</b>
        <span>{label ?? 'Taşımak için uygun bir yere bırakın · Vazgeçmek için Esc'}</span>
      </div>
    </Floating>
  );

  return { item: drag?.item ?? null, spot: drag?.spot ?? null, start, preview };
}

/** Ekrana sabit katman. Sayfa içeriğinin dönüşümü ve kaydırması konumunu bozmasın diye çalışma alanının köküne çizilir. */
export function Floating({ children }: { children: ReactNode }) {
  const [root, setRoot] = useState<Element | null>(null);
  useEffect(() => setRoot(document.querySelector('.lex-workspace') ?? document.body), []);
  return root && createPortal(children, root);
}

/** Sürükleme tutamağı. Tıklama, dokunma ve klavye (Enter) aynı işi pencereden yapar. */
export function MoveGrip({ id, title, disabled, open, className = '' }: {
  id: string;
  title: string;
  disabled?: boolean;
  open: () => void;
  className?: string;
}) {
  return (
    <button type="button" data-grip={id} data-drag-from="" className={'move-grip ' + className} disabled={disabled}
      aria-haspopup="dialog" aria-label={'Taşı: ' + title} title="Taşı" onClick={open}>
      <GripVertical size={14} aria-hidden="true" />
    </button>
  );
}

export type MoveNotice = { text: string; error?: boolean; undo?: () => void };

/** Taşıma sonucu ve "Geri al". Kendiliğinden kapanmaz; yanlış taşıma fark edilene kadar durur. */
export function MoveNoticeBar({ notice, close }: { notice: MoveNotice | null; close: () => void }) {
  return (
    <Floating>
      <div role="status" className="move-notice">
        {notice && (
          <div data-error={notice.error || undefined}>
            <span>{notice.text}</span>
            {notice.undo && <button type="button" data-undo="" onClick={notice.undo}>Geri al</button>}
            <button type="button" aria-label="Bildirimi kapat" onClick={close}>×</button>
          </div>
        )}
      </div>
    </Floating>
  );
}

/** Kayıt yeni yerine çizilince odağı tutamağına, görünmüyorsa "Geri al"a verir. */
export function focusMoved(id: string) {
  setTimeout(() => {
    const active = document.activeElement;
    if (active && active !== document.body && active.id !== 'icerik') return;
    (document.querySelector<HTMLElement>(`[data-grip="${CSS.escape(id)}"]`) ??
      document.querySelector<HTMLElement>('[data-undo]'))?.focus({ preventScroll: true });
  }, 50);
}
