'use client';

import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { caseFields, fetchCaseFields, type CaseSource } from '@/lib/udf/case-fields';
import type { CaseFields } from '@/lib/udf/templates';
import { useCaseSelect, type CaseOption } from './case-select';
import { DialogError, DialogFrame } from './dialog-frame';

export function FillDialog({ initialCaseId, local, close, onFill }: {
  initialCaseId: string;
  /** Büro hesabı olmayan kullanıcının bu tarayıcıdaki dosyaları. */
  local?: (CaseOption & CaseSource)[];
  close: () => void;
  onFill: (caseId: string, fields: Partial<CaseFields>) => void;
}) {
  const { caseId, field } = useCaseSelect(initialCaseId, local);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const own = local?.find((item) => item.id === caseId);
      onFill(caseId, own ? caseFields(own) : await fetchCaseFields(caseId));
    } catch {
      setError('Dosya bilgileri alınamadı. Lütfen tekrar deneyin.');
      setBusy(false);
    }
  }

  return (
    <DialogFrame title="Dosyadan doldur" close={close} busy={busy}>
      <form onSubmit={submit} className="space-y-4">
        {field}
        <p className="text-xs text-[var(--secondary)]">
          Müvekkil, avukat, dosya adı ve numarası, bugünün tarihi ile dosyanın “Dosya bilgileri” bölümünde yazılı mahkeme, esas no, adresler ve
          karşı taraf belgeye yazılır. Avukat adresi profildeki kartvizitten gelir.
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
