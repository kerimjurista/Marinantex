'use client';

import { Pin, PinOff } from 'lucide-react';
import type { AssistantQuickActionItem } from '@/types/assistant';
import { cn } from '@/lib/utils';

interface QuickActionsProps {
  items: AssistantQuickActionItem[];
  disabled?: boolean;
  compact?: boolean;
  pinnedKeys?: string[];
  onTogglePin?: (key: string) => void;
  onSelect: (item: AssistantQuickActionItem) => void;
}

export function QuickActions({ items, disabled, compact = false, pinnedKeys = [], onTogglePin, onSelect }: QuickActionsProps) {
  if (items.length === 0) {
    return null;
  }

  return (
    <div
      className={cn(
        'px-3 pb-2 pt-2',
        compact
          ? 'flex flex-nowrap gap-1.5 overflow-x-auto overflow-y-hidden'
          : 'flex max-h-[116px] flex-wrap gap-2 overflow-y-auto',
      )}
    >
      {items.map((item) => (
        <div
          key={item.key}
          className={cn(
            'inline-flex items-center overflow-hidden rounded-full border border-[color-mix(in_srgb,var(--primary),white_42%)] bg-[color-mix(in_srgb,var(--primary),white_88%)] shadow-[0_10px_20px_-20px_rgba(37,99,235,0.9)]',
            compact && 'shrink-0',
          )}
        >
          <button
            type="button"
            disabled={disabled}
            onClick={() => onSelect(item)}
            className={cn(
              'inline-flex items-center font-medium text-[var(--primary)] transition-all hover:-translate-y-[1px] hover:bg-[color-mix(in_srgb,var(--primary),white_80%)] disabled:opacity-60',
              compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1 text-xs',
            )}
          >
            {item.label}
          </button>
          {onTogglePin && !compact ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onTogglePin(item.key)}
              className={cn(
                'inline-flex items-center border-l border-[color-mix(in_srgb,var(--primary),white_54%)] px-2 py-1 text-[var(--primary)] transition-colors disabled:opacity-60',
                pinnedKeys.includes(item.key)
                  ? 'bg-[color-mix(in_srgb,var(--primary),white_74%)]'
                  : 'bg-[color-mix(in_srgb,var(--primary),white_88%)] hover:bg-[color-mix(in_srgb,var(--primary),white_80%)]',
              )}
              aria-label={pinnedKeys.includes(item.key) ? 'Komutu sabitten kaldır' : 'Komutu sabitle'}
              title={pinnedKeys.includes(item.key) ? 'Sabitten kaldır' : 'Sabitle'}
            >
              {pinnedKeys.includes(item.key) ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}
