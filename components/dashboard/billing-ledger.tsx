'use client';

import { useId, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useFieldErrors } from '@/components/ui/field-errors';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { BILLING_KINDS, formatMinutes, formatMoney, kindLabel, parseAmount, type BillingEntry, type BillingKind, type BillingTotals } from '@/lib/billing/entries';
import { formatDateTR, todayKey } from '@/lib/date';
import { isDay } from '@/lib/deadlines/engine';
import { fetchDashboardCases } from '@/lib/queries';

type Ledger = { items: BillingEntry[]; count: number; totals: BillingTotals };
type CaseOption = { id: string; label: string };
const KEY = ['dashboard', 'billing'];
const muted = 'text-sm text-[var(--main-muted,var(--secondary))]';

async function send<T>(method: string, body?: unknown, query = ''): Promise<T> {
  const response = await fetch('/api/dashboard/billing' + query, {
    method,
    cache: 'no-store',
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
  }).catch(() => null);
  const payload = await response?.json().catch(() => null);
  if (!response?.ok) throw new Error(payload?.error ?? 'Bağlantı kurulamadı. Tekrar deneyin.');
  return payload as T;
}

export function BillingLedger() {
  const params = useSearchParams();
  const client = useQueryClient();
  // undefined: kullanıcı henüz seçmedi, adresteki dosya geçerlidir.
  const [picked, setPicked] = useState<string>();
  const [editing, setEditing] = useState<BillingEntry>();
  const [notice, setNotice] = useState('');

  const cases = useQuery({
    queryKey: [...KEY, 'cases'],
    queryFn: () => fetchDashboardCases({ page: 1, pageSize: 100, itemsOnly: true, sortBy: 'updated_desc' }),
    staleTime: 120000,
  });
  const options: CaseOption[] = (cases.data?.items ?? []).map((item) => ({
    id: item.id,
    label: [item.caseCode, item.title].filter(Boolean).join(' · '),
  }));
  const wanted = params?.get('caseId') ?? '';
  const caseId = picked ?? cases.data?.items.find((item) => item.caseCode === wanted)?.id ?? wanted;

  const ledger = useQuery({
    queryKey: [...KEY, 'entries', caseId],
    queryFn: () => send<Ledger>('GET', undefined, caseId ? '?caseId=' + encodeURIComponent(caseId) : ''),
  });
  const items = ledger.data?.items ?? [];
  if (caseId && !options.some((item) => item.id === caseId)) {
    options.unshift({ id: caseId, label: items[0]?.caseTitle ?? 'Açtığınız dosya' });
  }

  function saved(text: string) {
    setEditing(undefined);
    setNotice(text);
    void client.invalidateQueries({ queryKey: [...KEY, 'entries'] });
  }

  const totals = ledger.data?.totals;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
      <EntryForm
        key={editing?.id ?? 'new-' + caseId}
        editing={editing}
        caseId={caseId}
        cases={options}
        onSaved={saved}
        onCancel={() => setEditing(undefined)}
      />
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <CardTitle>Kayıtlar</CardTitle>
          <Select
            aria-label="Dosyaya göre göster"
            className="sm:w-72"
            value={caseId}
            onChange={(event) => {
              setPicked(event.target.value);
              setEditing(undefined);
              setNotice('');
            }}
          >
            <option value="">Tüm dosyalar</option>
            {options.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </Select>
        </CardHeader>
        <CardContent className="space-y-4">
          {totals && (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
              <Total label="Ücret ve masraf" value={formatMoney(totals.charged)} />
              <Total label="Tahsil edilen" value={formatMoney(totals.collected)} />
              <Total label={totals.balance < 0 ? 'Fazla tahsilat' : 'Kalan'} value={formatMoney(Math.abs(totals.balance))} strong />
              <Total label="Çalışma süresi" value={formatMinutes(totals.minutes)} />
            </dl>
          )}
          <p role="status" className="text-sm empty:hidden">{notice}</p>
          {ledger.isLoading && <p className={muted}>Yükleniyor…</p>}
          {ledger.isError && (
            <p role="alert" className="text-sm">
              {ledger.error.message}{' '}
              <button type="button" className="min-h-[44px] underline" onClick={() => void ledger.refetch()}>Tekrar dene</button>
            </p>
          )}
          {ledger.data && !items.length && <p className={muted}>Henüz kayıt yok.</p>}
          <ul className="divide-y divide-[var(--border)]">
            {items.map((entry) => (
              <EntryRow
                key={entry.id}
                entry={entry}
                showCase={!caseId}
                onEdit={() => {
                  setNotice('');
                  setEditing(entry);
                }}
                onDeleted={() => saved('Kayıt silindi.')}
              />
            ))}
          </ul>
          {ledger.data && ledger.data.count > items.length && (
            <p className={muted}>Son {items.length} kayıt gösteriliyor; toplamlar {ledger.data.count} kaydın tamamını kapsar.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function Total({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div>
      <dt className={muted}>{label}</dt>
      <dd className={strong ? 'text-xl font-semibold' : 'text-xl'}>{value}</dd>
    </div>
  );
}

type RowProps = { entry: BillingEntry; showCase: boolean; onEdit: () => void; onDeleted: () => void };
function EntryRow({ entry, showCase, onEdit, onDeleted }: RowProps) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function remove() {
    setBusy(true);
    setError('');
    try {
      await send('DELETE', { id: entry.id });
      onDeleted();
    } catch (problem) {
      setError((problem as Error).message);
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
      <div className="min-w-0 grow basis-52">
        <p className="break-words text-sm font-medium">{entry.note}</p>
        <p className={muted}>
          {[formatDateTR(entry.date), kindLabel(entry.kind), entry.minutes && formatMinutes(entry.minutes), showCase && entry.caseTitle].filter(Boolean).join(' · ')}
        </p>
        {error && <p role="alert" className="text-sm font-medium text-[var(--error)]">{error}</p>}
      </div>
      <p className="font-semibold tabular-nums">{entry.kind === 'tahsilat' ? '− ' : ''}{formatMoney(entry.amount)}</p>
      <div className="flex gap-1">
        {asking ? (
          <>
            <Button type="button" size="sm" variant="destructive" disabled={busy} onClick={() => void remove()}>Kaydı sil</Button>
            <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setAsking(false)}>Vazgeç</Button>
          </>
        ) : (
          <>
            <Button type="button" size="sm" variant="ghost" aria-label={'Düzenle: ' + entry.note} onClick={onEdit}>Düzenle</Button>
            <Button type="button" size="sm" variant="ghost" aria-label={'Sil: ' + entry.note} onClick={() => setAsking(true)}>Sil</Button>
          </>
        )}
      </div>
    </li>
  );
}

type FormProps = { editing?: BillingEntry; caseId: string; cases: CaseOption[]; onSaved: (text: string) => void; onCancel: () => void };
function EntryForm({ editing, caseId, cases, onSaved, onCancel }: FormProps) {
  const id = useId();
  const problems = useFieldErrors();
  const [chosen, setChosen] = useState(editing?.caseId ?? caseId);
  const [kind, setKind] = useState<BillingKind>(editing?.kind ?? 'ucret');
  const [date, setDate] = useState(editing?.date ?? todayKey());
  const [minutes, setMinutes] = useState(editing?.minutes ? String(editing.minutes) : '');
  const [amount, setAmount] = useState(editing ? String(editing.amount).replace('.', ',') : '');
  const [note, setNote] = useState(editing?.note ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Çift tıklamada ikinci istek, ekran yenilenmeden önce de durdurulur.
  const working = useRef(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (working.current) return;
    const spent = kind === 'ucret' && minutes.trim() ? Number(minutes) : null;
    const total = amount.trim() ? parseAmount(amount) : 0;
    if (
      problems.check({
        dosya: !chosen && 'Dosya seçin.',
        tarih: (!isDay(date) || date < '2000') && 'Tarihi eksiksiz girin.',
        aciklama: !note.trim() && 'Açıklama yazın.',
        sure: spent !== null && !(Number.isInteger(spent) && spent >= 1 && spent <= 1440) && 'Süreyi dakika olarak, 1 ile 1440 arasında girin.',
        tutar: total === null
          ? 'Tutarı 1.500,50 biçiminde girin.'
          : !total && !spent && (kind === 'ucret' ? 'Tutar veya süre girin.' : 'Tutarı girin.'),
      })
    )
      return;
    const entry = { caseId: chosen, kind, date, minutes: spent, amount: total, note: note.trim() };
    working.current = true;
    setBusy(true);
    setError('');
    try {
      await send(editing ? 'PATCH' : 'POST', editing ? { id: editing.id, entry } : entry);
      setMinutes('');
      setAmount('');
      setNote('');
      onSaved(editing ? 'Kayıt güncellendi.' : 'Kayıt eklendi.');
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  const label = (name: string, text: string) => <label htmlFor={id + name} className="mb-1 block text-sm font-medium">{text}</label>;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{editing ? 'Kaydı düzenle' : 'Yeni kayıt'}</CardTitle>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={(event) => void submit(event)} className="space-y-4">
          <div>
            {label('dosya', 'Dosya')}
            <Select id={id + 'dosya'} {...problems.field('dosya')} value={chosen} onChange={(event) => setChosen(event.target.value)}>
              <option value="">Dosya seçin</option>
              {editing && !cases.some((item) => item.id === editing.caseId) && <option value={editing.caseId}>{editing.caseTitle}</option>}
              {cases.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </Select>
            {problems.message('dosya')}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              {label('tur', 'Tür')}
              <Select id={id + 'tur'} value={kind} onChange={(event) => setKind(event.target.value as BillingKind)}>
                {BILLING_KINDS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </Select>
            </div>
            <div>
              {label('tarih', 'Tarih')}
              <Input id={id + 'tarih'} type="date" lang="tr" {...problems.field('tarih')} value={date} onChange={(event) => setDate(event.target.value)} />
              {problems.message('tarih')}
            </div>
          </div>
          <div>
            {label('aciklama', 'Açıklama')}
            <Input id={id + 'aciklama'} maxLength={300} {...problems.field('aciklama')} value={note} onChange={(event) => setNote(event.target.value)} />
            {problems.message('aciklama')}
          </div>
          <div className="grid grid-cols-2 gap-3">
            {kind === 'ucret' && (
              <div>
                {label('sure', 'Süre (dk, isteğe bağlı)')}
                <Input id={id + 'sure'} inputMode="numeric" {...problems.field('sure')} value={minutes} onChange={(event) => setMinutes(event.target.value)} />
                {problems.message('sure')}
              </div>
            )}
            <div>
              {label('tutar', 'Tutar (₺)')}
              <Input id={id + 'tutar'} inputMode="decimal" placeholder="0,00" {...problems.field('tutar')} value={amount} onChange={(event) => setAmount(event.target.value)} />
              {problems.message('tutar')}
            </div>
          </div>
          <div className="flex gap-2">
            <Button type="submit" disabled={busy}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</Button>
            {editing && <Button type="button" variant="ghost" onClick={onCancel}>Vazgeç</Button>}
          </div>
          {error && <p role="alert" className="text-sm font-medium text-[var(--error)]">{error}</p>}
        </form>
      </CardContent>
    </Card>
  );
}
