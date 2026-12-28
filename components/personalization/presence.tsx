'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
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

/** Menüdeki diğer satırlar gibi görünen seçim: satırın her yerine tıklanır, liste tarayıcının kendi listesidir. */
function PickerRow({ name, dot, text, value, onPick, children }: {
  name: string;
  dot?: string;
  text: string;
  value: string;
  onPick: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <div className="relative">
      <select aria-label={name} value={value} onChange={(event) => onPick(event.target.value)} className="peer absolute inset-0 h-full w-full cursor-pointer bg-[var(--surface)] text-[var(--text)] opacity-0">
        {children}
      </select>
      <div aria-hidden className="pointer-events-none flex min-h-[40px] items-center gap-3 rounded-lg px-2.5 text-sm peer-hover:bg-[color-mix(in_srgb,var(--text)_7%,var(--surface))] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-[var(--primary)]">
        <span className="grid w-[17px] shrink-0 place-items-center">
          {dot && <span className="h-2.5 w-2.5 rounded-full" style={{ background: dot }} />}
        </span>
        <span className="flex-1">{name}</span>
        <span className="truncate text-[var(--secondary)]">{text}</span>
        <ChevronDown size={14} className="-ml-2 shrink-0 text-[var(--secondary)]" />
      </div>
    </div>
  );
}

export function PresencePicker() {
  const { save } = usePersonalization();
  const presence = useMyPresence();
  return (
    <>
      <PickerRow
        name="Durumum"
        dot={presence ? PRESENCES[presence.state].color : '#2e9e6b'}
        text={presence ? PRESENCES[presence.state].label : 'Müsait'}
        value={presence?.state ?? ''}
        onPick={(state) => save({ presence: state ? { state: state as PresenceState, until: presence ? presence.until : endOf('bugun') } : null })}
      >
        <option value="">Müsait</option>
        {(Object.keys(PRESENCES) as PresenceState[]).map((state) => <option key={state} value={state}>{PRESENCES[state].label}</option>)}
      </PickerRow>
      {presence && (
        <PickerRow
          name="Süre"
          text={untilText(presence) || 'ben kaldırana kadar'}
          value=""
          onPick={(duration) => save({ presence: { state: presence.state, until: endOf(duration as Duration) } })}
        >
          <option value="" disabled>Süre seçin</option>
          {DURATIONS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </PickerRow>
      )}
    </>
  );
}
