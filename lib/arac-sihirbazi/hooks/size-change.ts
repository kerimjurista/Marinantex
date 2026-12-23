export interface SizeChange {
  smaller: boolean;
  /** "12,4" gibi; fark gösterilemeyecek kadar küçükse null. */
  percent: string | null;
}

const format = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });

/** Önceki boyuta göre değişim. Aynı boyut "küçülmedi" sayılır. */
export function sizeChange(before: number, after: number): SizeChange {
  const percent = before > 0 ? (Math.abs(before - after) / before) * 100 : 0;
  return { smaller: after < before, percent: percent === 0 ? null : format.format(Math.max(0.1, percent)) };
}
