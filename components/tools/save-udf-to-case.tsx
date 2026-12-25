'use client';

import { useState, type FormEvent } from 'react';
import type { DocumentFacts } from '@/lib/dashboard/document-facts';
import { Button } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { useCaseSelect } from '@/components/tools/udf/case-select';

/** Vercel daha büyük istekleri sunucuya ulaşmadan reddeder. */
const MAX_UPLOAD_BYTES = 4.4 * 1024 * 1024;

export async function uploadUdfToCase(caseId: string, file: File, clientVisible = false, found?: DocumentFacts): Promise<void> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Belge 4,4 MB sınırını aşıyor. Görselleri küçültüp tekrar deneyin.');
  }
  const formData = new FormData();
  formData.append('caseId', caseId);
  formData.append('file', file);
  formData.append('clientVisible', String(clientVisible));
  if (found) formData.append('found', JSON.stringify(found));
  const response = await fetch('/api/dashboard/cases/documents', { method: 'POST', body: formData });
  if (response.ok) return;
  const payload = (await response.json().catch(() => null)) as { error?: string } | null;
  throw new Error(payload?.error ?? 'Belge davaya kaydedilemedi.');
}

export function SaveUdfToCase({
  initialCaseId,
  build,
  close,
  onSaved,
}: {
  initialCaseId: string;
  build: () => { file: File; warnings: string[] };
  close: () => void;
  onSaved: (caseId: string, warnings: string[]) => void;
}) {
  const { caseId, field } = useCaseSelect(initialCaseId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [clientVisible, setClientVisible] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const { file, warnings } = build();
      await uploadUdfToCase(caseId, file, clientVisible);
      onSaved(caseId, warnings);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Belge davaya kaydedilemedi.');
      setSaving(false);
    }
  }

  return (
    <WorkspaceDialog label="Davaya kaydet" close={close} busy={saving}>
      <form onSubmit={save} className="w-[min(92vw,30rem)] space-y-4 rounded-2xl bg-[var(--surface)] p-5">
        <h2 className="text-lg font-semibold">Davaya kaydet</h2>
        {field}
        <p className="text-xs text-[var(--secondary)]">
          Belge, dosyanın Belgeler sekmesine yeni kayıt olarak eklenir. Önceki belgeler değişmez.
        </p>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={clientVisible} disabled={saving} onChange={(event) => setClientVisible(event.target.checked)} />
          <span>
            Müvekkil portalında görünsün
            <span className="block text-xs text-[var(--secondary)]">İşaretlemezseniz belgeyi yalnızca büronuz görür. Sonradan Belgeler sekmesinden değiştirebilirsiniz.</span>
          </span>
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={saving} onClick={close}>
            Vazgeç
          </Button>
          <Button type="submit" disabled={saving || !caseId}>
            {saving ? 'Kaydediliyor...' : 'Kaydet'}
          </Button>
        </div>
      </form>
    </WorkspaceDialog>
  );
}
