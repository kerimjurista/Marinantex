'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';

const FIELD = 'mt-1 h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--text)]';

/** Fare kullanmadan taşıma: görevin durumu ve ekrandaki sırası seçilir. */
export function TaskMoveDialog<S extends string>({ title, status, statuses, ids, id, close, move }: {
  title: string;
  status: S;
  statuses: Array<{ value: S; label: string }>;
  /** Görevle aynı bölümde, ekrandaki sırasıyla görünen görevler. */
  ids: string[];
  id: string;
  close: () => void;
  move: (status: S, place: { target: string; after: boolean } | null) => void;
}) {
  const [nextStatus, setNextStatus] = useState(status);
  const [place, setPlace] = useState('');
  const index = ids.indexOf(id);
  const last = ids.length - 1;
  const places: Record<string, { target: string; after: boolean }> = {
    first: { target: ids[0], after: false },
    up: { target: ids[index - 1], after: false },
    down: { target: ids[index + 1], after: true },
    last: { target: ids[last], after: true },
  };
  return (
    <WorkspaceDialog label="Görevi taşı" close={close}>
      <form
        className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-[var(--text)]"
        onSubmit={(event) => {
          event.preventDefault();
          move(nextStatus, places[place] ?? null);
        }}
      >
        <h2 className="text-lg font-semibold">Görevi taşı</h2>
        <p className="mt-3 text-sm font-medium">{title}</p>
        <label className="mt-4 block text-sm">
          Durum
          <select autoFocus className={FIELD} value={nextStatus} onChange={(event) => setNextStatus(event.target.value as S)}>
            {statuses.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        <label className="my-4 block text-sm">
          Sıra
          <select className={FIELD} value={place} onChange={(event) => setPlace(event.target.value)}>
            <option value="">Değiştirme ({index + 1}. sırada)</option>
            <option value="first" disabled={index <= 0}>En üste al</option>
            <option value="up" disabled={index <= 0}>Bir üste al</option>
            <option value="down" disabled={index >= last}>Bir alta al</option>
            <option value="last" disabled={index >= last}>En alta al</option>
          </select>
        </label>
        <div className="flex flex-wrap justify-end gap-3">
          <Button type="button" variant="outline" onClick={close}>Vazgeç</Button>
          <Button type="submit">Taşı</Button>
        </div>
      </form>
    </WorkspaceDialog>
  );
}
