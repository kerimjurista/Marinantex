export const BILLING_KINDS = [
  { id: 'ucret', label: 'Ücret' },
  { id: 'masraf', label: 'Masraf' },
  { id: 'tahsilat', label: 'Tahsilat' },
] as const;
export type BillingKind = (typeof BILLING_KINDS)[number]['id'];

export type BillingEntry = {
  id: string;
  caseId: string;
  caseTitle: string;
  kind: BillingKind;
  date: string;
  minutes: number | null;
  amount: number;
  note: string;
};
export type BillingTotals = { charged: number; collected: number; balance: number; minutes: number };

const MAX_AMOUNT = 999_999_999;

export const kindLabel = (kind: BillingKind) => BILLING_KINDS.find((item) => item.id === kind)!.label;

/** "1.500,50", "1500,5", "1500.50" ve "1.500" yazımlarını okur; okunamayan veya eksi tutarda null döner. */
export function parseAmount(text: string): number | null {
  const value = text.replace(/[\s₺]|TL$/gi, '');
  const plain = /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(value)
    ? value.replaceAll('.', '').replace(',', '.')
    : value.replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(plain)) return null;
  const amount = Number(plain);
  return amount <= MAX_AMOUNT ? amount : null;
}

const money = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' });
export const formatMoney = (amount: number) => money.format(amount);

export function formatMinutes(total: number) {
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  return [hours && `${hours} sa`, (minutes || !hours) && `${minutes} dk`].filter(Boolean).join(' ');
}

/** Kuruş üzerinden toplar; ondalık yuvarlama farkı birikmez. */
export function billingTotals(entries: Pick<BillingEntry, 'kind' | 'minutes' | 'amount'>[]): BillingTotals {
  let charged = 0;
  let collected = 0;
  let minutes = 0;
  for (const entry of entries) {
    const cents = Math.round(entry.amount * 100);
    if (entry.kind === 'tahsilat') collected += cents;
    else charged += cents;
    minutes += entry.minutes ?? 0;
  }
  return { charged: charged / 100, collected: collected / 100, balance: (charged - collected) / 100, minutes };
}
