'use client';

import { useEffect, useRef, type PointerEvent, type Ref } from 'react';
import { Logo } from '@/components/brand/Logo';
import { cn } from '@/lib/utils';

const HOLD_MS = 420;

interface AssistantBubbleProps {
  x: number;
  y: number;
  size: number;
  motion: boolean;
  isOpen: boolean;
  buttonRef: Ref<HTMLButtonElement>;
  onMove: (x: number, y: number) => void;
  onDrop: () => void;
  onToggle: () => void;
  onHold: (rect: DOMRect) => void;
}

export function AssistantBubble({ x, y, size, motion, isOpen, buttonRef, onMove, onDrop, onToggle, onHold }: AssistantBubbleProps) {
  const drag = useRef<{ id: number; startX: number; startY: number; x: number; y: number; moved: boolean; held: boolean; pinned: boolean } | null>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function down(event: PointerEvent<HTMLButtonElement>) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const target = event.currentTarget;
    try {
      target.setPointerCapture(event.pointerId);
    } catch {}
    // Telefonda yeri sabittir (bkz. globals.css .lex-bubble); sürükleme yalnız geniş ekranda.
    drag.current = {
      id: event.pointerId, startX: event.clientX, startY: event.clientY, x, y,
      moved: false, held: false, pinned: window.innerWidth < 768,
    };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (!drag.current || drag.current.moved) return;
      drag.current.held = true;
      onHold(target.getBoundingClientRect());
    }, HOLD_MS);
  }

  function move(event: PointerEvent<HTMLButtonElement>) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId || current.held) return;
    const dx = event.clientX - current.startX;
    const dy = event.clientY - current.startY;
    // Parmak dokunurken birkaç piksel kayar; bunu sürükleme sayarsak dokunuş boşa gider.
    if (!current.moved && Math.hypot(dx, dy) < (event.pointerType === 'mouse' ? 4 : 12)) return;
    window.clearTimeout(timer.current);
    current.moved = true;
    if (!current.pinned) onMove(current.x + dx, current.y + dy);
  }

  function end(event: PointerEvent<HTMLButtonElement>, cancelled: boolean) {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    window.clearTimeout(timer.current);
    drag.current = null;
    if (current.moved) {
      if (!current.pinned) onDrop();
    } else if (!current.held && !cancelled) onToggle();
  }

  return (
    <div className={cn('lex-bubble fixed z-40 print:hidden', isOpen && 'hidden')} style={{ left: x, top: y }}>
      <button
        ref={buttonRef}
        type="button"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={(event) => end(event, false)}
        onPointerCancel={(event) => end(event, true)}
        onContextMenu={(event) => event.preventDefault()}
        // Klavye ve ekran okuyucu tıklaması; fare ve parmak yukarıda işlenir.
        onClick={(event) => {
          if (event.detail === 0) onToggle();
        }}
        title="Asistan · basılı tutunca hızlı işlemler"
        aria-label="Asistanı aç"
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className={cn(
          // Zemin her temada açık renktir; koyu yeşil ahtapot koyu temada ve yazıların üstünde kaybolmasın.
          'relative grid touch-none select-none place-items-center rounded-full border border-[#1a4447]/20 bg-[#f4faf8] shadow-lg transition-transform duration-200',
          'cursor-grab hover:scale-[1.04] active:scale-[0.97] active:cursor-grabbing motion-reduce:transition-none',
          'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)]',
        )}
        style={{ width: size, height: size }}
      >
        <Logo
          alt=""
          iconOnly
          width={Math.round(size * 0.7)}
          height={Math.round(size * 0.7)}
          className={cn('pointer-events-none', motion && 'animate-[pulse_4s_ease-in-out_infinite] motion-reduce:animate-none')}
        />
      </button>
    </div>
  );
}
