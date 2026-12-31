'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { formatDateTR } from '@/lib/date';
import { lira, PLANS, type Billing, type Plan } from '@/lib/pro';

type Buyer = (Billing & { email: string }) | null;
export type ProWork = {
  refunds: { id: string; amount: number; reason: 'hemen' | 'cift'; billing: Buyer; subscription: string; asked_at: string }[];
  payments: { id: string; plan: Plan; amount: number; billing: Buyer; starts_at: string }[];
  /** Avukatın kimliğine göre verilen ücretsiz sürenin sonu. */
  gifts: Record<string, string>;
};
const card = 'space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-sm';
export async function proWork(body: object): Promise<string | null> {
  try {
    const response = await fetch('/api/pro/admin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return response.ok ? null : (((await response.json()) as { error?: string }).error ?? 'Kaydedilemedi.');
  } catch {
    return 'Kaydedilemedi. Bağlantınızı kontrol edin.';
  }
}
const buyer = (billing: Buyer) => (billing ? [billing.company, `${billing.name} ${billing.surname}`, billing.tax, billing.office, `${billing.address}, ${billing.city}`, billing.email].filter(Boolean).join(', ') : 'Fatura bilgisi yok');

/** iyzico panelinden iade edilecekler ve faturası kesilecek ödemeler. */
export function ProTasks({ work, reload }: { work: ProWork; reload: () => Promise<void> }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (action: 'refunded' | 'invoiced', id: string) => {
    setBusy(true);
    const problem = await proWork({ action, id });
    setError(problem ?? '');
    if (!problem) await reload();
    setBusy(false);
  };
  if (!work.refunds.length && !work.payments.length) return null;
  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">Pro ödemeleri</h2>
      {error && <p role="alert" className="text-sm text-[var(--error)]">{error}</p>}
      <ul className="space-y-3">
        {work.refunds.map((item) => {
          const last = new Date(Date.parse(item.asked_at) + 15 * 86_400_000);
          return (
            <li key={item.id} className={card}>
              <p className="font-semibold">{lira(Number(item.amount))} iade edilecek, son gün {formatDateTR(last)}</p>
              <p>{item.reason === 'cift' ? 'İki kez ödenmiş.' : 'Dönem bitmeden bitirildi.'} iyzico panelinde bu aboneliği bulup iade edin: <span className="break-all font-mono text-[13px]">{item.subscription}</span></p>
              <p className="[overflow-wrap:anywhere]">{buyer(item.billing)}</p>
              <Button size="sm" variant="outline" disabled={busy} aria-label={`İade ettim: ${lira(Number(item.amount))}`} onClick={() => void run('refunded', item.id)}>İade ettim</Button>
            </li>
          );
        })}
        {work.payments.map((item) => (
          <li key={item.id} className={card}>
            <p className="font-semibold">{lira(Number(item.amount))} için fatura kesilecek</p>
            <p>{PLANS[item.plan].label} Pro üyelik, ödeme {formatDateTR(item.starts_at)}</p>
            <p className="[overflow-wrap:anywhere]">{buyer(item.billing)}</p>
            <Button size="sm" variant="outline" disabled={busy} aria-label={`Faturayı kestim: ${lira(Number(item.amount))}, ${formatDateTR(item.starts_at)}`} onClick={() => void run('invoiced', item.id)}>Faturayı kestim</Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Denemeye katılan avukata ödemeden Pro verme. */
export function ProGift({ id, name, until, reload }: { id: string; name: string; until?: string; reload: () => Promise<void> }) {
  const [months, setMonths] = useState('3');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const open = Boolean(until && Date.parse(until) > Date.now());
  const run = async (value: number) => {
    setBusy(true);
    const problem = await proWork({ action: 'gift', id, months: value });
    setError(problem ?? '');
    if (!problem) await reload();
    setBusy(false);
  };
  return (
    <div className="space-y-2 border-t border-[var(--border)] pt-3">
      {open && <p>Ücretsiz Pro {formatDateTR(until!)} gününe kadar açık.</p>}
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1.5">
          <label htmlFor={'pro-ay-' + id} className="font-medium">Ücretsiz Pro</label>
          <Select id={'pro-ay-' + id} value={months} onChange={(event) => setMonths(event.target.value)}>{[1, 3, 6, 12].map((value) => <option key={value} value={value}>{value} ay</option>)}</Select>
        </div>
        <Button variant="outline" disabled={busy} aria-label={`Ücretsiz Pro ver: ${name}`} onClick={() => void run(Number(months))}>{open ? 'Süreyi değiştir' : 'Ver'}</Button>
        {open && <Button variant="ghost" disabled={busy} aria-label={`Ücretsiz Pro’yu kapat: ${name}`} onClick={() => void run(0)}>Kapat</Button>}
      </div>
      {error && <p role="alert" className="text-[var(--error)]">{error}</p>}
    </div>
  );
}
