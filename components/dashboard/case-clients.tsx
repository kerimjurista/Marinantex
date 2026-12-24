'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';

type Client = { id: string; fullName: string };

/** Dosyaya müvekkil bağlar veya bağı kaldırır; bağlı müvekkil dosyayı kendi portalında görür. */
export function CaseClients({ caseId, linked, refresh }: { caseId: string; linked: Client[]; refresh: () => Promise<unknown> }) {
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState('');
  const [removing, setRemoving] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const clients = useQuery<Client[], Error>({
    queryKey: ['dashboard', 'client-options'],
    enabled: adding,
    queryFn: async () => {
      const response = await fetch('/api/dashboard/clients', { cache: 'no-store' });
      const data = (await response.json().catch(() => null)) as { clients?: Client[]; error?: string } | null;
      if (!response.ok || !data?.clients) throw new Error(data?.error ?? 'Müvekkil listesi alınamadı.');
      return data.clients;
    },
  });
  const options = clients.data?.filter((item) => !linked.some((client) => client.id === item.id)) ?? [];

  async function change(method: 'POST' | 'DELETE', body: object, done: string) {
    setBusy(true);
    setNotice('');
    try {
      const response = await fetch('/api/dashboard/cases/clients', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ caseId, ...body }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error);
      }
      setAdding(false);
      setSelected('');
      setRemoving('');
      setNotice(done);
      await refresh();
    } catch (error) {
      setNotice((error instanceof Error && error.message) || 'İşlem kaydedilemedi. Tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 text-sm">
      {linked.length === 0 ? (
        <p className="text-slate-500">Müvekkil atanmadı</p>
      ) : (
        <ul className="space-y-2">
          {linked.map((client) => (
            <li key={client.id} className="flex flex-wrap items-center justify-between gap-2">
              <Link href={`/dashboard/clients/${client.id}` as Route} className="font-medium text-blue-700 hover:underline">
                {client.fullName}
              </Link>
              {removing === client.id ? (
                <span className="flex flex-wrap items-center gap-2">
                  Dosyayı portalda artık göremez.
                  <Button type="button" size="sm" disabled={busy} onClick={() => change('DELETE', { clientId: client.id }, 'Bağlantı kaldırıldı.')}>
                    Kaldır
                  </Button>
                  <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setRemoving('')}>
                    Vazgeç
                  </Button>
                </span>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-label={`${client.fullName} bağlantısını kaldır`}
                  onClick={() => setRemoving(client.id)}
                >
                  Bağlantıyı kaldır
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Bağlanacak müvekkil"
            value={selected}
            disabled={!options.length}
            onChange={(event) => setSelected(event.target.value)}
            className="h-10 min-w-0 flex-1 rounded-md border border-input bg-white px-3"
          >
            <option value="">
              {clients.isError ? clients.error.message : clients.isLoading ? 'Yükleniyor…' : options.length ? 'Müvekkil seçin' : 'Bağlanabilecek başka müvekkil yok'}
            </option>
            {options.map((item) => (
              <option key={item.id} value={item.id}>
                {item.fullName}
              </option>
            ))}
          </select>
          <Button
            type="button"
            disabled={busy || !selected}
            onClick={() => change('POST', { clientIds: [selected] }, 'Müvekkil bağlandı. Dosyayı portalında görür.')}
          >
            Bağla
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => setAdding(false)}>
            Vazgeç
          </Button>
        </div>
      ) : (
        <Button type="button" size="sm" variant="outline" onClick={() => setAdding(true)}>
          Müvekkil bağla
        </Button>
      )}
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}
