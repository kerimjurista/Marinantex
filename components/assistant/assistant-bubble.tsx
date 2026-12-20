'use client';

import { type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { Logo } from '@/components/brand/Logo';
import { cn } from '@/lib/utils';
import type { AssistantBubbleState } from '@/types/assistant';

interface AssistantBubbleProps {
  x: number;
  y: number;
  size: number;
  state: AssistantBubbleState;
  animationLevel: number;
  unreadCount: number;
  isOpen: boolean;
  onPointerDown: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onToggle: () => void;
}

function getStateLabel(state: AssistantBubbleState) {
  if (state === 'thinking') return 'Asistan düşünüyor';
  if (state === 'working') return 'Asistan işlem yapıyor';
  if (state === 'needs_confirmation') return 'Asistan onay bekliyor';
  if (state === 'success') return 'Asistan işlemi tamamladı';
  if (state === 'error') return 'Asistan hata verdi';
  if (state === 'listening') return 'Asistan dinliyor';
  return 'Asistan hazır';
}

export function AssistantBubble({ x, y, size, state, animationLevel, unreadCount, isOpen, onPointerDown, onToggle }: AssistantBubbleProps) {
  const label = getStateLabel(state);
  const pulse =
    animationLevel >= 3
      ? 'animate-pulse'
      : animationLevel === 2
      ? 'animate-[pulse_2.2s_ease-in-out_infinite]'
      : animationLevel === 1
      ? 'animate-[pulse_4s_ease-in-out_infinite]'
      : '';

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onToggle();
    }
  };

  return (
    <div
      className="lex-bubble fixed z-50"
      style={{
        left: `${x}px`,
        top: `${y}px`,
      }}
    >
      <button
        type="button"
        onPointerDown={onPointerDown}
        onKeyDown={handleKeyDown}
        title={label}
        aria-label={isOpen ? 'Yapay zeka asistanını kapat' : 'Yapay zeka asistanını aç'}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className={cn(
          'group relative grid touch-none place-items-center rounded-xl bg-transparent transition-transform duration-200',
          'cursor-grab active:cursor-grabbing',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--primary),white_30%)]',
          'hover:scale-[1.04] active:scale-[0.97]',
        )}
        style={{
          width: `${size}px`,
          height: `${size}px`,
        }}
      >
        <Logo alt=""
          iconOnly
          width={Math.max(40, Math.floor(size * 0.78))}
          height={Math.max(40, Math.floor(size * 0.78))}
          className={cn(
            'pointer-events-none transition-transform duration-200',
            isOpen ? 'scale-[1.07]' : 'scale-100',
            pulse,
            (state === 'thinking' || state === 'working') && 'translate-y-[-1px] scale-[1.03]',
            state === 'needs_confirmation' && 'scale-[1.04]',
          )}
        />
        {unreadCount > 0 ? (
          <span className="absolute -right-1 -top-1 inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-semibold text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        ) : null}
      </button>
    </div>
  );
}
