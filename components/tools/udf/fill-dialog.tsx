'use client';

import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import type { CaseFields } from '@/lib/udf/templates';
import { useCaseSelect } from './case-select';
import { DialogError, DialogFrame } from './dialog-frame';

type CaseDetail = { case: { title: string; clientName: string | null; fileNo: string | null; lawyer?: string } };

const TODAY = new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Istanbul' });

export function FillDialog({ initialCaseId, close, onFill }: {
  initialCaseId: string;
  close: () => void;
  onFill: (caseId: string, fields: Partial<CaseFields>) => void;
}) {
  const { caseId, field } = useCaseSelect(initialCaseId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/dashboard/cases/detail?${new URLSearchParams({ caseId })}`, { cache: 'no-store' });
      if (!response.ok) throw new Error('detail');
      const { case: item } = (await response.json()) as CaseDetail;
      onFill(caseId, {
        'müvekkil': item.clientName ?? '',
        'dosya adı': item.title,
        'dosya no': item.fileNo ?? '',
        'avukat': item.lawyer ?? '',
        'tarih': TODAY.format(new Date()),
      });
    } catch {
      setError('Dosya bilgileri alınamadı. Lütfen tekrar deneyin.');
      setBusy(false);
    }
  }

  return (
    <DialogFrame title="Davadan doldur" close={close} busy={busy}>
      <form onSubmit={submit} className="space-y-4">
        {field}
        <p className="text-xs text-[var(--secondary)]">
          Belgedeki {'{{müvekkil}}'}, {'{{avukat}}'}, {'{{dosya adı}}'}, {'{{dosya no}}'} ve {'{{tarih}}'} alanları doldurulur. Dosyada mahkeme ve
          esas numarası ayrı tutulmadığı için bunları elle yazın.
        </p>
        <DialogError>{error}</DialogError>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={close}>
            Vazgeç
          </Button>
          <Button type="submit" disabled={busy || !caseId}>
            {busy ? 'Dolduruluyor...' : 'Doldur'}
          </Button>
        </div>
      </form>
    </DialogFrame>
  );
}
