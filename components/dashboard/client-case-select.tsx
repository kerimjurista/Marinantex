'use client';
import { useEffect, useState } from 'react';

type Item = { id: string; title: string; fileNo: string | null };
type Request = (url: string, init?: RequestInit) => Promise<Response>;

/** Müvekkile bağlı dosyalardan yalnız kullanıcının erişebildikleri. Sunucu gönderimde ikisini de yeniden denetler. */
export async function clientCases(request: Request, clientId: string): Promise<Item[]> {
  const read = async <T,>(url: string) => {
    const response = await request(url, { cache: 'no-store' });
    const data = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
    if (!response.ok || !data) throw new Error(data?.error || 'Dosya listesi alınamadı.');
    return data;
  };
  const linked = (await read<{ items?: Item[] }>('/api/dashboard/clients/' + encodeURIComponent(clientId) + '/cases')).items ?? [];
  const waiting = new Set(linked.map((item) => item.id));
  const allowed = new Set<string>();
  for (let page = 1; waiting.size && page <= 20; page++) {
    const { items = [], pagination } = await read<{ items?: Item[]; pagination?: { totalPages: number } }>(
      '/api/dashboard/cases/list?itemsOnly=1&pageSize=100&page=' + page,
    );
    for (const item of items) if (waiting.delete(item.id)) allowed.add(item.id);
    if (!items.length || page >= (pagination?.totalPages ?? 1)) break;
  }
  return linked.filter((item) => allowed.has(item.id));
}

export function ClientCaseSelect({ id, clientId, value, onChange, request }: { id: string; clientId: string; value: string; onChange: (caseId: string) => void; request: Request }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    clientCases(request, clientId).then(
      (list) => current && setItems(list),
      (reason) => current && setError(reason instanceof Error ? reason.message : 'Dosya listesi alınamadı.'),
    );
    return () => {
      current = false;
    };
  }, [clientId, request]);
  return (
    <>
      <select
        id={id}
        value={value}
        disabled={!items?.length}
        aria-describedby={error ? id + '-hata' : undefined}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
      >
        <option value="">{error ? 'Dosya seçilemiyor' : !items ? 'Yükleniyor…' : items.length ? 'Dosya seçmeden gönder' : 'Bu müvekkile bağlı, erişebildiğiniz dosya yok'}</option>
        {items?.map((item) => (
          <option key={item.id} value={item.id}>
            {[item.title, item.fileNo].filter(Boolean).join(' · ')}
          </option>
        ))}
      </select>
      {error && (
        <p id={id + '-hata'} role="alert" className="mt-1 text-xs text-red-700">
          {error}
        </p>
      )}
    </>
  );
}
