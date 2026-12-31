'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useFieldErrors } from '@/components/ui/field-errors';
import { Input } from '@/components/ui/input';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { dateTimeInputTR, istanbulDate } from '@/lib/date';

/** Fare kullanmadan taşıma: yeni gün ve saat yazılır. */
export function CalendarMoveDialog({ title, when, close, move }: {
  title: string;
  when: string;
  close: () => void;
  move: (when: string) => void;
}) {
  const [value, setValue] = useState(dateTimeInputTR(when));
  const problems = useFieldErrors();
  return (
    <WorkspaceDialog label="Kaydı taşı" close={close}>
      <form
        noValidate
        className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-[var(--text)]"
        onSubmit={(event) => {
          event.preventDefault();
          const next = istanbulDate(value);
          const valid = Boolean(value) && Number.isFinite(next.getTime());
          if (problems.check({ moveWhen: !valid && 'Tarih ve saati eksiksiz girin.' })) return;
          // Değiştirilmeyen tarih saniyesine kadar aynı kalır.
          if (value === dateTimeInputTR(when)) close();
          else move(next.toISOString());
        }}
      >
        <h2 className="text-lg font-semibold">Kaydı taşı</h2>
        <p className="mt-3 text-sm font-medium">{title}</p>
        <label className="my-4 block text-sm">
          Yeni tarih ve saat (İstanbul)
          <Input autoFocus type="datetime-local" lang="tr" {...problems.field('moveWhen')} value={value} onChange={(event) => setValue(event.target.value)} className="mt-1 h-11" />
        </label>
        {problems.message('moveWhen')}
        <div className="flex flex-wrap justify-end gap-3">
          <Button type="button" variant="outline" onClick={close}>Vazgeç</Button>
          <Button type="submit">Taşı</Button>
        </div>
      </form>
    </WorkspaceDialog>
  );
}
