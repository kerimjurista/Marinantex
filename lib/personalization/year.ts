/** Ocak ayında yeni yıl henüz boş olduğu için biten yıl gösterilir. Yıl Türkiye saatine göredir. */
export function summaryYear(now = new Date()): number {
  const local = new Date(now.getTime() + 3 * 3_600_000);
  return local.getUTCFullYear() - (local.getUTCMonth() === 0 ? 1 : 0);
}

export const yearRange = (year: number) => ({ from: `${year}-01-01T00:00:00+03:00`, to: `${year + 1}-01-01T00:00:00+03:00` });

export type YearSummary = { year: number; items: { label: string; value: number }[] };
