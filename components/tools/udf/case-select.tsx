'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Input } from '@/components/ui/input';

export type CaseOption = { id: string; title: string; fileNo?: string | null; clientName?: string | null };

const label = (item: CaseOption) => [item.title, item.fileNo, item.clientName].filter(Boolean).join(' · ');

/**
 * Aranabilir dosya seçimi. `caseId`, yalnızca seçili dosya listede görünüyorsa
 * doludur; böylece kullanıcı görmediği bir dosyaya işlem yapmaz. `local` verilirse
 * liste bu tarayıcıdaki dosyalardan gelir, sunucuya sorulmaz.
 */
export function useCaseSelect(initialCaseId: string, local?: CaseOption[]): { caseId: string; field: ReactNode } {
  const [value, setValue] = useState(initialCaseId);
  const [query, setQuery] = useState('');
  const [remote, setCases] = useState<CaseOption[] | null>(null);
  const [error, setError] = useState('');

  const offline = Boolean(local);
  useEffect(() => {
    if (offline) return;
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
  }, [query, offline]);

  const wanted = query.trim().toLocaleLowerCase('tr');
  const cases = local ? local.filter((item) => label(item).toLocaleLowerCase('tr').includes(wanted)) : remote;

  const caseId = cases?.some((item) => item.id === value) ? value : '';
  const field = (
    <>
      <label className="block space-y-1 text-sm">
        <span>Dosya ara</span>
        <Input value={query} maxLength={120} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <label className="block space-y-1 text-sm">
        <span>Dosya</span>
        <select
          required
          value={caseId}
          onChange={(event) => setValue(event.target.value)}
          className="h-10 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3"
        >
          <option value="">{cases ? (cases.length ? 'Dosya seçin' : 'Dosya bulunamadı') : 'Yükleniyor...'}</option>
          {cases?.map((item) => (
            <option key={item.id} value={item.id}>
              {label(item)}
            </option>
          ))}
        </select>
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </>
  );
  return { caseId, field };
}
