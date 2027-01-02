import { z } from 'zod';
import { DAILY_EDITS, DAILY_QUESTIONS, PRO_EDITS, PRO_QUESTIONS } from '@/lib/hukuk-ai/limits';

/** Tutarlar KDV dahil TL'dir; yıllık ödeme on aylık ücrettir. */
export const PRO_MONTHLY = 790;
export const PRO_YEARLY = PRO_MONTHLY * 10;
export const PLANS = { aylik: { label: 'Aylık', price: PRO_MONTHLY, per: 'ay' }, yillik: { label: 'Yıllık', price: PRO_YEARLY, per: 'yıl' } } as const;
export type Plan = keyof typeof PLANS;
export const lira = (value: number) => value.toLocaleString('tr-TR', { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 }) + ' ₺';

/** Yalnız bugün çalışan haklar yazılır; satın alan karşılığını o an görür. */
export const PRO_ROWS = [
  { label: 'Web sitenizin tasarımı', free: 'Çınar tasarımı', pro: '42 tasarım ve bütün renkler' },
  { label: 'Web sitenizin adresi', free: 'ad.lexlieu.com', pro: 'Kendi av.tr adresiniz' },
  { label: 'Makale, bülten, video ve etkinlikler', free: 'Sitenizde yayınlanır', pro: 'Sitenizde yayınlanır' },
  { label: 'Ekip ve kariyer sayfaları', free: null, pro: 'Var' },
  { label: 'E-bülten', free: null, pro: 'Günde bir gönderim, 1.000 abone' },
  { label: 'Sitenin İngilizce sürümü', free: null, pro: 'Var' },
  { label: 'Sitenin altında “Lexlieu ile hazırlandı” yazısı', free: 'Var', pro: 'Yok' },
  { label: 'Noblerai soru hakkı', free: `Günde ${DAILY_QUESTIONS}`, pro: `Günde ${PRO_QUESTIONS}` },
  { label: 'UDF Editörü’nde yapay zekâ düzeltmesi', free: `Günde ${DAILY_EDITS}`, pro: `Günde ${PRO_EDITS}` },
] as const;

export const NO_BILLING = 'Henüz faturalandırma bulunmamaktadır. İlginiz için teşekkürler.';

export type ProRow = {
  id: string; owner: string | null; plan: Plan | null; status: 'aktif' | 'iptal' | 'odenmedi' | null; subscription: string | null; customer: string | null;
  paid_until: string | null; failed_order: string | null; cancelled_at: string | null; ended_at: string | null; gift_until: string | null;
};
const DAY = 86_400_000;
/** Yenileme ödemesi gecikirse veya kart reddedilirse Pro bu kadar gün daha sürer. */
export const GRACE_DAYS = 3;
/** Pro'nun biteceği an; Pro değilse null. */
export function proUntil(row: Pick<ProRow, 'status' | 'paid_until' | 'gift_until'> | null | undefined, now = Date.now()): string | null {
  if (!row) return null;
  const paid = row.paid_until ? Date.parse(row.paid_until) + (row.status === 'iptal' ? 0 : GRACE_DAYS * DAY) : 0;
  const last = Math.max(paid, row.gift_until ? Date.parse(row.gift_until) : 0);
  return last > now ? new Date(last).toISOString() : null;
}
/** Dönem ortasında kapatılan üyelikte kullanılmayan günlerin karşılığı, kuruşa yuvarlanır. */
export function unusedAmount(amount: number, starts: string, ends: string, now = Date.now()): number {
  const from = Date.parse(starts), to = Date.parse(ends);
  if (!(to > from) || now >= to) return 0;
  return Math.round(amount * 100 * ((to - Math.max(now, from)) / (to - from))) / 100;
}

/** T.C. kimlik numarasının son iki, vergi numarasının son hanesi önceki hanelerden hesaplanır; yazım hatası burada yakalanır. */
export function taxNumber(value: string): boolean {
  const d = [...value].map(Number);
  if (/^[1-9]\d{10}$/.test(value)) {
    const odd = d[0] + d[2] + d[4] + d[6] + d[8], even = d[1] + d[3] + d[5] + d[7];
    return (((odd * 7 - even) % 10) + 10) % 10 === d[9] && (odd + even + d[9]) % 10 === d[10];
  }
  if (!/^\d{10}$/.test(value)) return false;
  const sum = d.slice(0, 9).reduce((total, digit, at) => {
    const step = (digit + 9 - at) % 10;
    return total + ((step * 2 ** (9 - at)) % 9 || (step ? 9 : 0));
  }, 0);
  return (10 - (sum % 10)) % 10 === d[9];
}
const field = (min: number, max: number, message: string) => z.string().transform((value) => value.replace(/[^\P{Cc}]/gu, ' ').replace(/\s+/g, ' ').trim()).pipe(z.string().min(min, message).max(max, message));
export const billingSchema = z.object({
  name: field(2, 60, 'Adınızı yazın.'),
  surname: field(2, 60, 'Soyadınızı yazın.'),
  phone: z.string().transform((value) => value.replace(/\D/g, '').replace(/^(90|0)(?=5)/, '')).pipe(z.string().regex(/^5\d{9}$/, 'Cep telefonunuzu 05 ile başlayarak eksiksiz yazın.')),
  tax: z.string().transform((value) => value.replace(/\s/g, '')).pipe(z.string().refine(taxNumber, 'T.C. kimlik veya vergi numarasını kontrol edin.')),
  office: field(0, 60, 'Vergi dairesi çok uzun.').default(''),
  company: field(0, 150, 'Unvan çok uzun.').default(''),
  city: field(2, 40, 'İli yazın.'),
  address: field(10, 250, 'Fatura adresini eksiksiz yazın.'),
}).refine(({ tax, office }) => tax.length === 11 || office.length > 1, { path: ['office'], message: 'Vergi numarasıyla birlikte vergi dairesini de yazın.' });
export type Billing = z.infer<typeof billingSchema>;

export type Seller = { name: string; address: string; tax: string; phone: string; email: string };
export type ProState = {
  /** Satış açık. Kapalıyken yalnız haklar ve fiyat gösterilir. */
  open: boolean;
  /** Ödeme hizmetinin deneme ortamı: gerçek para çekilmez. */
  test: boolean;
  pro: boolean;
  until: string | null;
  gift: boolean;
  plan: Plan | null;
  status: ProRow['status'];
  /** Ödenmiş dönemin sonu; sıradaki çekimin günü. */
  paidUntil: string | null;
  /** Kart ekranından dönüldü, sonuç henüz gelmedi. */
  waiting: boolean;
  payments: { id: string; plan: Plan; amount: number; from: string; to: string; invoiced: boolean }[];
  refund: { amount: number; done: boolean } | null;
  seller: Seller | null;
  mail: string;
};
