'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { timeZone } from '@/lib/date';
import { PRESENCES, activePresence, type Presence, type PresenceState } from '@/lib/personalization/settings';
import { cn } from '@/lib/utils';
import { usePersonalization } from './provider';

const HOUR = 3_600_000;
const DURATIONS = [
  { id: '1s', label: '1 saat' },
  { id: '3s', label: '3 saat' },
  { id: 'bugun', label: 'Bugün' },
  { id: '7g', label: '1 hafta' },
  { id: 'suresiz', label: 'Ben kaldırana kadar' },
] as const;
type Duration = (typeof DURATIONS)[number]['id'];

function endOf(duration: Duration): string | null {
  const now = Date.now();
  if (duration === 'suresiz') return null;
  if (duration === '1s') return new Date(now + HOUR).toISOString();
  if (duration === '3s') return new Date(now + 3 * HOUR).toISOString();
  if (duration === '7g') return new Date(now + 7 * 24 * HOUR).toISOString();
  // Türkiye saatiyle günün sonu.
  const day = 24 * HOUR;
  return new Date(Math.floor((now + 3 * HOUR) / day) * day + day - 3 * HOUR).toISOString();
}

/** Bitişi belirsizse boş döner. */
function untilText(presence: Presence): string {
  if (!presence.until) return '';
  const until = new Date(presence.until);
  const key = (date: Date) => date.toLocaleDateString('tr-TR', { timeZone });
  const time = until.toLocaleTimeString('tr-TR', { timeZone, hour: '2-digit', minute: '2-digit' });
  if (key(until) === key(new Date())) return `${time} saatine kadar`;
  if (time === '00:00' && until.getTime() - Date.now() < 24 * HOUR) return 'bugün';
  return `${until.toLocaleDateString('tr-TR', { timeZone, day: 'numeric', month: 'long' })} tarihine kadar`;
}

export function presenceText(presence: Presence): string {
  return [PRESENCES[presence.state].label, untilText(presence)].filter(Boolean).join(' · ');
}

export function PresenceChip({ presence, className }: { presence: Presence; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 text-xs font-medium', className)}>
      <span aria-hidden className="h-2 w-2 shrink-0 rounded-full ring-1 ring-white/70" style={{ background: PRESENCES[presence.state].color }} />
      {presenceText(presence)}
    </span>
  );
}

/** Süre dolunca ekrandan da kalkar. */
export function useMyPresence(): Presence | null {
  const { settings } = usePersonalization();
  const [, tick] = useState(0);
  useEffect(() => {
    if (!settings.presence?.until) return;
    const timer = window.setInterval(() => tick((value) => value + 1), 30_000);
    return () => window.clearInterval(timer);
  }, [settings.presence]);
  return activePresence(settings.presence);
}

const AVAILABLE = { value: '', label: 'Müsait', color: '#2e9e6b' };
type Option = { value: string; label: string; color?: string };

/** Menü satırı; seçenekler satırın sağında, üstünde küçük bir listede açılır. */
function PickerRow({ name, dot, text, value, options, onPick }: {
  name: string;
  dot?: string;
  text: string;
  /** Seçili seçenek; bilinmiyorsa boş bırakılır. */
  value?: string;
  options: readonly Option[];
  onPick: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    (list.current?.querySelector<HTMLElement>('[aria-checked=true]') ?? list.current?.querySelector<HTMLElement>('button'))?.focus();
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape' || event.key === 'Tab') {
      // Yalnız bu liste kapanır; hesap menüsü açık kalır.
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('button')];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = { ArrowDown: (at + 1) % items.length, ArrowUp: (at - 1 + items.length) % items.length, Home: 0, End: items.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    items[next]?.focus();
  };

  const hover = 'hover:bg-[color-mix(in_srgb,var(--text)_7%,var(--surface))]';
  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${name}: ${text}`}
        onClick={() => setOpen(!open)}
        className={cn('flex min-h-[40px] w-full items-center gap-3 rounded-lg px-2.5 text-left text-sm', hover)}
      >
        <span aria-hidden className="grid w-[17px] shrink-0 place-items-center">
          {dot && <span className="h-2 w-2 rounded-full" style={{ background: dot }} />}
        </span>
        <span className="flex-1">{name}</span>
        <span className="truncate text-[13px] text-[var(--secondary)]">{text}</span>
        <ChevronDown size={14} aria-hidden className="-ml-2 shrink-0 text-[var(--secondary)]" />
      </button>
      {open && (
        <div
          ref={list}
          role="menu"
          aria-label={name}
          onKeyDown={keys}
          className="absolute bottom-full right-0 z-10 mb-1 w-max min-w-[148px] rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 shadow-lg"
        >
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              role="menuitemradio"
              aria-checked={option.value === value}
              onClick={() => {
                onPick(option.value);
                close();
              }}
              className={cn('flex min-h-[40px] w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] md:min-h-[32px] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--primary)]', hover)}
            >
              {option.color && <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: option.color }} />}
              <span className="flex-1">{option.label}</span>
              {option.value === value && <Check size={14} aria-hidden className="shrink-0 text-[var(--secondary)]" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const STATES: Option[] = [AVAILABLE, ...(Object.keys(PRESENCES) as PresenceState[]).map((value) => ({ value, ...PRESENCES[value] }))];
const LENGTHS: Option[] = DURATIONS.map(({ id, label }) => ({ value: id, label }));

export function PresencePicker() {
  const { save } = usePersonalization();
  const presence = useMyPresence();
  const current = presence ? PRESENCES[presence.state] : AVAILABLE;
  return (
    <>
      <PickerRow
        name="Durumum"
        dot={current.color}
        text={current.label}
        value={presence?.state ?? ''}
        options={STATES}
        onPick={(state) => save({ presence: state ? { state: state as PresenceState, until: presence ? presence.until : endOf('bugun') } : null })}
      />
      {presence && (
        <PickerRow
          name="Süre"
          text={untilText(presence) || 'ben kaldırana kadar'}
          options={LENGTHS}
          onPick={(duration) => save({ presence: { state: presence.state, until: endOf(duration as Duration) } })}
        />
      )}
    </>
  );
}
