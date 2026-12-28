'use client';

import { useEffect, useState } from 'react';
import { Select } from '@/components/ui/select';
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

export function presenceText(presence: Presence): string {
  const { label } = PRESENCES[presence.state];
  if (!presence.until) return label;
  const until = new Date(presence.until);
  const key = (date: Date) => date.toLocaleDateString('tr-TR', { timeZone });
  const time = until.toLocaleTimeString('tr-TR', { timeZone, hour: '2-digit', minute: '2-digit' });
  if (key(until) === key(new Date())) return `${label} · ${time} saatine kadar`;
  if (time === '00:00' && until.getTime() - Date.now() < 24 * HOUR) return `${label} · bugün`;
  return `${label} · ${until.toLocaleDateString('tr-TR', { timeZone, day: 'numeric', month: 'long' })} tarihine kadar`;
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

export function PresencePicker({ id }: { id: string }) {
  const { save } = usePersonalization();
  const presence = useMyPresence();
  const [duration, setDuration] = useState<Duration>('bugun');
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium uppercase tracking-wide text-[var(--secondary)]">Durumum</label>
      <div className="flex flex-wrap gap-2">
        <Select id={id} className="min-w-0 flex-1 basis-32" value={presence?.state ?? ''}
          onChange={(event) => {
            const state = event.target.value as PresenceState | '';
            save({ presence: state ? { state, until: endOf(duration) } : null });
          }}>
          <option value="">Müsait</option>
          {(Object.keys(PRESENCES) as PresenceState[]).map((state) => <option key={state} value={state}>{PRESENCES[state].label}</option>)}
        </Select>
        {presence && (
        <Select aria-label="Durumun süresi" className="min-w-0 flex-1 basis-32" value={duration}
          onChange={(event) => {
            const next = event.target.value as Duration;
            setDuration(next);
            if (presence) save({ presence: { state: presence.state, until: endOf(next) } });
          }}>
          {DURATIONS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
        </Select>
        )}
      </div>
      {presence && <PresenceChip presence={presence} className="mt-2" />}
    </div>
  );
}
