'use client';

import { useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatDateTR } from '@/lib/date';
import { billingSchema, lira, PLANS, type Plan, type ProState } from '@/lib/pro';
import { proTerms } from '@/lib/pro-terms';

const card = 'space-y-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm sm:p-6';
const EMPTY = { name: '', surname: '', phone: '', tax: '', office: '', company: '', city: '', address: '' };
type Field = keyof typeof EMPTY;
const FIELDS: { key: Field; label: string; hint?: string; auto: string; mode?: 'numeric' | 'tel'; wide?: boolean; max: number }[] = [
  { key: 'name', label: 'Ad', auto: 'given-name', max: 60 },
  { key: 'surname', label: 'Soyad', auto: 'family-name', max: 60 },
  { key: 'phone', label: 'Cep telefonu', auto: 'tel', mode: 'tel', max: 20 },
  { key: 'tax', label: 'T.C. kimlik veya vergi numarası', auto: 'off', mode: 'numeric', max: 14 },
  { key: 'company', label: 'Büro veya şirket unvanı (isteğe bağlı)', auto: 'organization', max: 150 },
  { key: 'office', label: 'Vergi dairesi', hint: 'Vergi numarası yazdıysanız gerekir.', auto: 'off', max: 60 },
  { key: 'city', label: 'İl', auto: 'address-level1', max: 40 },
  { key: 'address', label: 'Fatura adresi', auto: 'street-address', wide: true, max: 250 },
];

/** Fatura bilgisi ve sözleşme onayı. Kart bilgisi burada istenmez, sonraki sayfada ödeme hizmetine yazılır. */
export function ProBuy({ state, plan, owner, close }: { state: ProState; plan: Plan; owner: string; close: () => void }) {
  const [form, setForm] = useState(EMPTY);
  const [accept, setAccept] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field?: string; text: string } | null>(null);
  const box = useRef<HTMLFormElement>(null);
  const { label, price, per } = PLANS[plan];
  const show = (text: string, field?: string) => {
    setError({ text, field });
    if (field) box.current?.querySelector<HTMLElement>('#pro-' + field)?.focus();
  };
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const billing = billingSchema.safeParse(form);
    if (!billing.success) return show(billing.error.issues[0].message, String(billing.error.issues[0].path[0]));
    if (!accept) return show('Devam etmek için sözleşmeyi onaylayın.', 'accept');
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/pro/checkout?owner=' + owner, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ plan, billing: form, accept }) });
      const answer = (await response.json()) as { id?: string; error?: string; field?: string };
      if (response.ok && answer.id) return location.assign('/api/pro/form?id=' + answer.id);
      show(answer.error ?? 'Ödeme sayfası açılamadı.', answer.field);
    } catch {
      show('Bağlantı kurulamadı. Kartınızdan para çekilmedi, yeniden deneyin.');
    }
    setBusy(false);
  }
  return (
    <form ref={box} noValidate onSubmit={submit} aria-labelledby="pro-fatura" className={card}>
      <div>
        <h2 id="pro-fatura" tabIndex={-1} className="text-lg font-semibold outline-none">Fatura bilgileri</h2>
        <p className="mt-1 text-sm">{label} üyelik, {lira(price)}, KDV dahil. Her {per} aynı gün yenilenir, istediğiniz an bitirirsiniz. Kart bilginizi sonraki sayfada yazarsınız.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map(({ key, label: text, hint, auto, mode, wide, max }) => {
          const wrong = error?.field === key;
          return (
            <div key={key} className={wide ? 'space-y-1.5 sm:col-span-2' : 'space-y-1.5'}>
              <label htmlFor={'pro-' + key} className="text-sm font-medium">{text}</label>
              <Input id={'pro-' + key} value={form[key]} maxLength={max} autoComplete={auto} inputMode={mode} aria-invalid={wrong} aria-describedby={wrong ? 'pro-hata' : hint ? `pro-${key}-not` : undefined}
                onChange={(event) => { setError(null); setForm((current) => ({ ...current, [key]: event.target.value })); }} />
              {hint && <p id={`pro-${key}-not`} className="text-xs text-[var(--secondary)]">{hint}</p>}
            </div>
          );
        })}
      </div>
      <details className="rounded-xl border border-[var(--border)] p-4 text-sm">
        <summary className="cursor-pointer font-medium">Ön bilgilendirme formu ve üyelik sözleşmesi</summary>
        <div className="mt-3 space-y-3">
          {proTerms({ seller: state.seller!, buyer: null, plan, date: formatDateTR(new Date()) }).map(({ title, lines }) => (
            <section key={title}><h3 className="font-semibold">{title}</h3>{lines.map((line) => <p key={line} className="mt-1 [overflow-wrap:anywhere]">{line}</p>)}</section>
          ))}
        </div>
      </details>
      <label className="flex cursor-pointer items-start gap-3 text-sm">
        <input id="pro-accept" type="checkbox" checked={accept} onChange={(event) => { setError(null); setAccept(event.target.checked); }} aria-invalid={error?.field === 'accept'} aria-describedby={error?.field === 'accept' ? 'pro-hata' : undefined} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--primary)]" />
        <span>Ön bilgilendirme formunu ve üyelik sözleşmesini okudum, onaylıyorum.</span>
      </label>
      {error && <p id="pro-hata" role="alert" className="text-sm text-[var(--error)]">{error.text}</p>}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy}>{busy ? 'Bekleyin…' : `Ödeme yükümlülüğüyle devam et, ${lira(price)}`}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={close}>Vazgeç</Button>
      </div>
      <p className="text-xs text-[var(--secondary)]">Ödeme iyzico’nun kart formuyla alınır. Kart numaranız Lexlieu’ye ulaşmaz.</p>
    </form>
  );
}
