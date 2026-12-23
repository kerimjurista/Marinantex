// Liste ve sayfa numaralarının harfli yazımı (Word ve UDF listeleri).

export function roman(value: number): string {
  const table: readonly [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let rest = Math.min(value, 9999);
  let text = '';
  for (const [size, letter] of table) for (; rest >= size; rest -= size) text += letter;
  return text;
}

/** 1 → A, 26 → Z, 27 → AA, 28 → BB */
export const letters = (value: number) => String.fromCharCode(65 + ((value - 1) % 26)).repeat(Math.min(20, Math.floor((value - 1) / 26) + 1));
