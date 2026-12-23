'use client';

import { useEffect, useRef, type KeyboardEvent } from 'react';
import { CalendarPlus, ListTodo, MessageCircle, NotebookPen } from 'lucide-react';
import type { OfficeActionKind } from '@/lib/assistant/office-actions';

const ITEMS = [
  { key: 'task', label: 'Görev ekle', icon: ListTodo },
  { key: 'event', label: 'Duruşma veya etkinlik ekle', icon: CalendarPlus },
  { key: 'note', label: 'Dosya notu ekle', icon: NotebookPen },
  { key: 'chat', label: 'Hukuk sohbeti', icon: MessageCircle },
] as const;

interface AssistantCommandWheelProps {
  anchor: DOMRect;
  onSelect: (key: OfficeActionKind | 'chat') => void;
  onClose: () => void;
}

/** Ahtapota basılı tutunca yanında açılan kısa menü; ahtapot hangi köşedeyse ekranın içine doğru açılır. */
export function AssistantCommandWheel({ anchor, onSelect, onClose }: AssistantCommandWheelProps) {
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => menu.current?.querySelector('button')?.focus(), []);

  function keys(event: KeyboardEvent) {
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      onClose();
      return;
    }
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const buttons = [...(menu.current?.querySelectorAll('button') ?? [])];
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    buttons[(index + step + buttons.length) % buttons.length]?.focus();
  }

  const right = anchor.left + anchor.width / 2 > window.innerWidth / 2;
  const below = anchor.top + anchor.height / 2 < window.innerHeight / 2;

  return (
    <div className="fixed inset-0 z-[60] print:hidden" onPointerDown={onClose} role="presentation">
      <div
        ref={menu}
        role="menu"
        aria-label="Hızlı işlemler"
        onKeyDown={keys}
        onPointerDown={(event) => event.stopPropagation()}
        className="absolute grid w-64 max-w-[calc(100vw-24px)] gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 text-[var(--text)] shadow-xl"
        style={{
          ...(right ? { right: Math.max(12, window.innerWidth - anchor.right) } : { left: Math.max(12, anchor.left) }),
          ...(below ? { top: anchor.bottom + 8 } : { bottom: window.innerHeight - anchor.top + 8 }),
        }}
      >
        {ITEMS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            role="menuitem"
            onClick={() => onSelect(key)}
            className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-left text-sm font-medium hover:bg-[var(--bg)] focus-visible:bg-[var(--bg)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--primary)]"
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}
