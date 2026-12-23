/** "2,5" veya "2.5" yazılan ölçüyü okur; sayı değilse null. */
export function parseDecimal(raw: string): number | null {
  const text = raw.trim().replace(',', '.');
  return /^\d+(\.\d+)?$/.test(text) ? Number(text) : null;
}

export function formatDecimal(value: number): string {
  return String(Math.round(value * 100) / 100).replace('.', ',');
}
