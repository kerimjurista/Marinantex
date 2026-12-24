import { DAILY_EDITS, DAILY_QUESTIONS } from '@/lib/hukuk-ai/limits';

/** Satış henüz açık değil. Tutarlar KDV dahil TL'dir; yıllık ödeme on aylık ücrettir. */
export const PRO_MONTHLY = 790;
export const PRO_YEARLY = PRO_MONTHLY * 10;

/** Pro açıldığında geçerli olması planlanan haklar. */
export const PRO_ROWS = [
  { label: 'Noblerai soru hakkı', free: `Günde ${DAILY_QUESTIONS}`, pro: 'Günde 100' },
  { label: 'UDF Editörü’nde yapay zekâ düzeltmesi', free: `Günde ${DAILY_EDITS}`, pro: 'Günde 60' },
  { label: 'Kartvizit görünümü', free: '5 görünüm', pro: '5 görünüm ve Pro’ya özel tasarımlar' },
  { label: 'Çalışma özeti', free: 'Yıllık, ekranda', pro: 'Aylık ve yıllık, PDF olarak' },
  { label: 'Yeni özelliklere erken erişim', free: null, pro: 'Var' },
  { label: 'Öncelikli destek', free: null, pro: 'Var' },
] as const;

export const NO_BILLING = 'Henüz faturalandırma bulunmamaktadır. İlginiz için teşekkürler.';
