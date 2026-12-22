'use client';

import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { clampToPage, type Size } from '../engine/geometry';
import type { FreePosition } from '../engine/stamp-layout';
import { messages } from '../messages';
import type { StageView } from './stamp-stage';

const t = messages.options.stamp;
const MIN_WIDTH = 20;
const ARROWS: Record<string, readonly [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export interface PlacementBoxProps {
  view: StageView;
  /** Punto; sayfanın sol üst köşesine göre. */
  position: FreePosition;
  size: Size;
  label: string;
  selected: boolean;
  onSelect?: () => void;
  onMove: (position: FreePosition) => void;
  /** Verilirse köşede boyutlandırma tutamacı çıkar; oran her zaman korunur. */
  resize?: { label: string; onResize: (width: number) => void };
  children: ReactNode;
}

/** Önizlemede sürüklenen kutu. Fare, dokunma ve klavye (1 punto adım) ile taşınır. */
export function PlacementBox({ view, position, size, label, selected, onSelect, onMove, resize, children }: PlacementBoxProps) {
  const start = useRef<{ x: number; y: number; left: number; top: number; width: number } | null>(null);
  const [announcement, setAnnouncement] = useState('');
  // Kayıtlı konum başka boyuttaki sayfadan gelmiş olabilir; motor da aynı şekilde içeri alır.
  const { left, top } = clampToPage(position, size, view);
  const aspect = size.height / size.width;

  function begin(event: PointerEvent<HTMLElement>) {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    start.current = { x: event.clientX, y: event.clientY, left, top, width: size.width };
    onSelect?.();
  }

  function end() {
    start.current = null;
  }

  function drag(event: PointerEvent<HTMLElement>) {
    const from = start.current;
    if (!from) return;
    onMove(clampToPage({ left: from.left + (event.clientX - from.x) / view.scale, top: from.top + (event.clientY - from.y) / view.scale }, size, view));
  }

  function resizeTo(width: number) {
    const max = Math.min(view.width - left, (view.height - top) / aspect);
    const next = Math.max(Math.min(MIN_WIDTH, max), Math.min(max, width));
    resize?.onResize(next);
    return next;
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    const direction = ARROWS[event.key];
    if (!direction) return;
    event.preventDefault();
    const step = event.shiftKey ? 10 : 1;
    const next = clampToPage({ left: left + direction[0] * step, top: top + direction[1] * step }, size, view);
    onMove(next);
    setAnnouncement(t.placed(Math.round(next.left), Math.round(next.top)));
  }

  return (
    <div
      className="absolute"
      style={{ left: left * view.scale, top: top * view.scale, width: size.width * view.scale, height: size.height * view.scale }}
    >
      <div
        role="group"
        tabIndex={0}
        aria-label={label}
        data-placement
        onFocus={onSelect}
        onPointerDown={begin}
        onPointerMove={drag}
        onPointerUp={end}
        onPointerCancel={end}
        onKeyDown={onKeyDown}
        className={cn(
          'h-full w-full cursor-move touch-none select-none outline outline-1 outline-offset-2 focus-visible:outline-2',
          selected ? 'outline-[var(--primary)]' : 'outline-dashed outline-slate-400',
        )}
      >
        {children}
      </div>
      {resize ? (
        <button
          type="button"
          aria-label={resize.label}
          data-resize
          onPointerDown={begin}
          onPointerMove={(event) => {
            const from = start.current;
            if (!from) return;
            // Köşe, parmağın yatay ya da dikey ilerlediği yönden hangisi fazlaysa onu izler.
            const delta = Math.max(event.clientX - from.x, (event.clientY - from.y) / aspect) / view.scale;
            resizeTo(from.width + delta);
          }}
          onPointerUp={end}
          onPointerCancel={end}
          onKeyDown={(event) => {
            const direction = ARROWS[event.key];
            if (!direction) return;
            event.preventDefault();
            const next = resizeTo(size.width + (direction[0] + direction[1]) * (event.shiftKey ? 10 : 1));
            setAnnouncement(t.sized(Math.round(next)));
          }}
          className="absolute -bottom-[22px] -right-[22px] flex h-11 w-11 cursor-nwse-resize touch-none items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--primary)]"
        >
          <span className="h-3.5 w-3.5 rounded-sm border-2 border-white bg-[var(--primary)] shadow" aria-hidden />
        </button>
      ) : null}
      <span className="sr-only" aria-live="polite">
        {announcement}
      </span>
    </div>
  );
}
