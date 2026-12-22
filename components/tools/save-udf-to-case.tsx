'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';

type CaseOption = { id: string; title: string; fileNo: string | null; clientName?: string };

/** Vercel daha büyük istekleri sunucuya ulaşmadan reddeder. */
const MAX_UPLOAD_BYTES = 4.4 * 1024 * 1024;

export async function uploadUdfToCase(caseId: string, file: File): Promise<void> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Belge 4,4 MB sınırını aşıyor. Görselleri küçültüp tekrar deneyin.');
  }
  const formData = new FormData();
  formData.append('caseId', caseId);
  formData.append('file', file);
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
  const [query, setQuery] = useState('');
  const [cases, setCases] = useState<CaseOption[] | null>(null);
  const [caseId, setCaseId] = useState(initialCaseId);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ itemsOnly: '1', pageSize: '100', ...(query.trim() ? { q: query.trim() } : {}) });
        const response = await fetch(`/api/dashboard/cases/list?${params}`, { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('list');
        setCases(((await response.json()) as { items: CaseOption[] }).items);
        setError('');
      } catch {
        if (!controller.signal.aborted) setError('Dosya listesi alınamadı.');
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const { file, warnings } = build();
      await uploadUdfToCase(caseId, file);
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
        <label className="block space-y-1 text-sm">
          <span>Dosya ara</span>
          <Input value={query} maxLength={120} onChange={(event) => setQuery(event.target.value)} />
        </label>
        <label className="block space-y-1 text-sm">
          <span>Dosya</span>
          <select
            required
            value={cases?.some((item) => item.id === caseId) ? caseId : ''}
            onChange={(event) => setCaseId(event.target.value)}
            className="h-10 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3"
          >
            <option value="">{cases ? (cases.length ? 'Dosya seçin' : 'Dosya bulunamadı') : 'Yükleniyor...'}</option>
            {cases?.map((item) => (
              <option key={item.id} value={item.id}>
                {[item.title, item.fileNo, item.clientName].filter(Boolean).join(' · ')}
              </option>
            ))}
          </select>
        </label>
        <p className="text-xs text-[var(--secondary)]">
          Belge, dosyanın Belgeler sekmesine yeni kayıt olarak eklenir. Önceki belgeler değişmez.
        </p>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={saving} onClick={close}>
            Vazgeç
          </Button>
          <Button type="submit" disabled={saving || !cases?.some((item) => item.id === caseId)}>
            {saving ? 'Kaydediliyor...' : 'Kaydet'}
          </Button>
        </div>
      </form>
    </WorkspaceDialog>
  );
}
