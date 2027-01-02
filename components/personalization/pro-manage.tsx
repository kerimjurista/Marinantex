'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { formatDateTR } from '@/lib/date';
import { lira, PLANS, unusedAmount, type ProState } from '@/lib/pro';

/** Üyeliğin durumu, kart değişikliği, ödemeler ve bitirme. */
export function ProManage({ state, owner, changed }: { state: ProState; owner: string; changed: (state: ProState) => void }) {
  const [ending, setEnding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const { pro, until, gift, plan, status, paidUntil, payments, refund } = state;
  const now = Date.now();
  const paid = Boolean(paidUntil && Date.parse(paidUntil) > now);
  const running = status === 'aktif' || status === 'odenmedi';
  const back = payments.reduce((total, item) => total + unusedAmount(item.amount, item.from, item.to, now), 0);

  async function end(immediately: boolean) {
    setEnding(false);
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/pro?owner=${owner}${immediately ? '&hemen=1' : ''}`, { method: 'DELETE' });
      const answer = (await response.json()) as ProState & { error?: string };
      if (!response.ok) throw new Error(answer.error);
      changed(answer);
      setMessage({ text: immediately ? 'Üyeliğiniz bitti. Siteniz ücretsiz hâliyle açık kalır.' : 'Üyeliğiniz yenilenmeyecek. Kartınızdan bir daha çekim yapılmaz.' });
    } catch (error) {
      setMessage({ text: (error as Error).message || 'Üyelik bitirilemedi. Bağlantınızı kontrol edip yeniden deneyin.', error: true });
    }
    setBusy(false);
  }
  async function changeCard() {
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch('/api/pro/checkout?owner=' + owner, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kart: true }) });
      const answer = (await response.json()) as { id?: string; error?: string };
      if (response.ok && answer.id) return location.assign('/api/pro/form?id=' + answer.id);
      setMessage({ text: answer.error ?? 'Kart sayfası açılamadı.', error: true });
    } catch {
      setMessage({ text: 'Bağlantı kurulamadı. Yeniden deneyin.', error: true });
    }
    setBusy(false);
  }

  return (
    <section aria-labelledby="pro-uyelik" className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-sm shadow-sm sm:p-6">
      <h2 id="pro-uyelik" className="text-lg font-semibold">{pro ? 'Pro üyeliğiniz açık' : 'Pro üyeliğiniz bitti'}</h2>
      {gift && !(paid && running) ? <p>Lexlieu’nün size verdiği ücretsiz Pro süresi {formatDateTR(until!)} günü biter. Kartınızdan çekim yapılmaz.</p>
        : status === 'odenmedi' ? (
          <p role="alert" className="border-l-4 border-[var(--error)] pl-3">Son yenileme ödemesi alınamadı. {pro ? `Pro haklarınız ${formatDateTR(until!)} gününe kadar sürer.` : 'Siteniz ücretsiz hâliyle açık, yazılarınız saklanıyor.'} Kartınızı değiştirin, ödeme yeni kartla hemen denenir.</p>
        ) : status === 'aktif' && plan && paidUntil ? <p>{PLANS[plan].label} üyelik. {paid ? `Sıradaki ödeme ${formatDateTR(paidUntil)} günü, ${lira(PLANS[plan].price)}.` : 'Yenileme ödemesinin sonucu bekleniyor.'}</p>
        : pro ? <p>Üyeliğiniz yenilenmeyecek. Pro haklarınız {formatDateTR(until!)} gününe kadar sürer, sonra siteniz ücretsiz hâline döner. Hiçbir yazınız silinmez.</p>
        : <p>Siteniz ücretsiz hâliyle açık kalır. Yazılarınız, ekibiniz ve seçtiğiniz tasarım saklanıyor, Pro’yu yeniden alınca hepsi geri gelir.</p>}
      {refund && <p>{lira(refund.amount)} iadeniz {refund.done ? 'kartınıza gönderildi. Hesabınıza geçmesi bankanıza göre birkaç gün sürebilir.' : 'alındı, en geç 15 gün içinde kartınıza gönderilir.'}</p>}
      {(running || (paid && status === 'iptal')) && (
        <div className="flex flex-wrap gap-2">
          {running && <Button size="sm" variant={status === 'odenmedi' ? 'default' : 'outline'} disabled={busy} onClick={() => void changeCard()}>Kartı değiştir</Button>}
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setEnding(true)}>{running ? 'Üyeliği bitir' : 'Hemen bitir'}</Button>
        </div>
      )}
      {message && <p role={message.error ? 'alert' : 'status'} className={message.error ? 'text-[var(--error)]' : 'font-medium'}>{message.text}</p>}
      {payments.length > 0 && (
        <div>
          <h3 className="font-semibold">Ödemeler</h3>
          <ul className="mt-2 divide-y divide-[var(--border)] border-y border-[var(--border)]">
            {payments.map((item) => (
              <li key={item.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-2">
                <span>{formatDateTR(item.from)} ile {formatDateTR(item.to)} arası</span>
                <span className="tabular-nums">{lira(item.amount)}{item.invoiced && ', faturası kesildi'}</span>
              </li>
            ))}
          </ul>
          <a href="/api/pro?sozlesme=1" className="mt-3 inline-block underline">Onayladığım sözleşmeyi indir</a>
        </div>
      )}
      {ending && (
        <ConfirmDialog title="Pro üyeliğiniz bitsin mi?" action={back > 0 ? 'Hemen bitir, iade al' : 'Hemen bitir'} cancel={() => setEnding(false)} confirm={() => void end(true)}
          extra={running && paid ? <Button type="button" onClick={() => void end(false)}>Dönem sonunda bitir</Button> : undefined}>
          {running && paid && <p>Dönem sonunda bitirirseniz Pro {formatDateTR(paidUntil!)} gününe kadar açık kalır ve bir daha ödeme alınmaz.</p>}
          <p>Hemen bitirirseniz Pro şimdi kapanır{back > 0 ? ` ve kullanmadığınız günler için yaklaşık ${lira(Math.round(back * 100) / 100)} iade edilir` : ''}.</p>
          <p>Siteniz ücretsiz hâliyle açık kalır. Yazılarınız ve tasarımınız silinmez.</p>
        </ConfirmDialog>
      )}
    </section>
  );
}
