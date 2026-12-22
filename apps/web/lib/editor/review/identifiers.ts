/** T.C. kimlik numarasının son iki hanesi ilk dokuz haneden hesaplanır. */
export function isValidTcNumber(value: string): boolean {
  if (!/^[1-9]\d{10}$/.test(value)) return false;
  const digits = [...value].map(Number);
  const sum = (indexes: number[]) => indexes.reduce((total, index) => total + digits[index]!, 0);
  const tenth = (((sum([0, 2, 4, 6, 8]) * 7 - sum([1, 3, 5, 7])) % 10) + 10) % 10;
  return digits[9] === tenth && digits[10] === sum([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) % 10;
}

export const IBAN_PATTERN = /(?<![\p{L}\d])TR\s?\d{2}(?:\s?\d{4}){5}\s?\d{2}(?!\d)/giu;

export function isValidIban(value: string): boolean {
  const iban = value.replaceAll(/\s/g, "").toUpperCase();
  if (!/^TR\d{24}$/.test(iban)) return false;
  // TR harfleri 29 ve 27 sayılarına karşılık gelir.
  const digits = `${iban.slice(4)}2927${iban.slice(2, 4)}`;
  let rest = 0;
  for (const digit of digits) rest = (rest * 10 + Number(digit)) % 97;
  return rest === 1;
}
