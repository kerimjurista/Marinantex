'use client';

import { useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useGuest } from '@/components/guest/context';
import { DialogFrame } from '@/components/tools/udf/dialog-frame';
import { useFieldErrors } from '@/components/ui/field-errors';
import { EVENT_KINDS, planOfficeAction } from '@/lib/assistant/office-actions';
import { field, quietButton, solidButton } from './action-menu';

const control = `${field} mt-1 block w-full`;

/** Duruşma veya görevi dosya sayfasından ayrılmadan ekler. Kayıt, takvim ve görev sayfalarının adresine gider. */
export function CaseRecordDialog({ caseId, kind, close }: { caseId: string; kind: 'event' | 'task'; close: () => void }) {
  const guest = useGuest();
  const queryClient = useQueryClient();
  const problems = useFieldErrors();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const sending = useRef(false);
  const task = kind === 'task';

  async function submit(form: HTMLFormElement) {
    if (sending.current) return;
    const plan = planOfficeAction(kind, { ...Object.fromEntries(new FormData(form)), caseId }, Boolean(guest));
    setError('');
    if (!plan.ok) {
      problems.check({ title: plan.problems.title, when: plan.problems.when });
      return;
    }
    problems.check();
    sending.current = true;
    setBusy(true);
    try {
      const response = await (guest?.request ?? fetch)(plan.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(plan.body),
      });
      if (!response.ok || response.redirected) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        setError(payload.error ?? 'Kaydedilemedi. Yeniden deneyin.');
        return;
      }
      void queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'assistant' });
      close();
    } catch {
      setError('Kaydedilemedi. Bağlantınızı kontrol edip yeniden deneyin.');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  return (
    <DialogFrame title={task ? 'Görev ekle' : 'Duruşma ekle'} close={close} busy={busy} keepInput>
      <form
        noValidate
        className="space-y-3 text-sm"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(event.currentTarget);
        }}
      >
        {!task && (
          <label className="block font-medium">
            Tür
            <select name="eventKind" defaultValue="hearing" className={control}>
              {EVENT_KINDS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
          </label>
        )}
        <div>
          <label className="block font-medium">
            {task ? 'Ne yapılacak?' : 'Başlık'}
            <input {...problems.field('title')} name="title" maxLength={180} autoComplete="off" defaultValue={task ? '' : 'Duruşma'} className={control} />
          </label>
          {problems.message('title')}
        </div>
        <div>
          <label className="block font-medium">
            {task ? 'Son tarih (isteğe bağlı)' : 'Tarih ve saat'}
            <input {...problems.field('when')} name="when" type="datetime-local" className={control} />
          </label>
          {problems.message('when')}
        </div>
        {task && (
          <label className="block font-medium">
            Öncelik
            <select name="priority" defaultValue="normal" className={control}>
              <option value="low">Düşük</option>
              <option value="normal">Normal</option>
              <option value="high">Acil</option>
            </select>
          </label>
        )}
        {error && <p role="alert" className="field-error font-medium">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={quietButton} disabled={busy} onClick={close}>Vazgeç</button>
          <button type="submit" className={solidButton} disabled={busy}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</button>
        </div>
      </form>
    </DialogFrame>
  );
}
