// PDF'ten okunan hücre metni → Excel değeri. Yalnızca kesin sayı ve tarih olanlar çevrilir; dosya numarası,
// telefon, T.C. kimlik numarası gibi değerler olduğu gibi metin kalır.

export type CellValue = { kind: 'text'; text: string } | { kind: 'number'; value: number; format: string };

const TURKISH = /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$|^(?:0|[1-9]\d*),\d+$/;
const ENGLISH = /^\d{1,3}(?:,\d{3})+\.\d+$/;
const WHOLE = /^(?:0|[1-9]\d{0,8})$/;

export function parseCellValue(source: string): CellValue {
  const text = source.trim();
  const plain: CellValue = { kind: 'text', text: source };
  const date = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(text);
  if (date) {
    const [day, month, year] = date.slice(1).map(Number);
    const time = Date.UTC(year, month - 1, day);
    const check = new Date(time);
    if (year < 1901 || year > 2200 || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return plain;
    return { kind: 'number', value: time / 86_400_000 + 25569, format: 'dd\\.mm\\.yyyy' };
  }
  const match = /^([-–−]?)\s*(₺|TL|\$|€|£|%)?\s*([-–−]?)([\d.,]+)\s*(₺|TL|TRY|USD|EUR|\$|€|£|%)?$/i.exec(text);
  if (!match) return plain;
  const [, minus, prefix, inner, digits, suffix] = match;
  if (prefix && suffix) return plain;
  let number: string;
  if (TURKISH.test(digits)) number = digits.replace(/\./g, '').replace(',', '.');
  else if (ENGLISH.test(digits)) number = digits.replace(/,/g, '');
  else if (WHOLE.test(digits)) number = digits;
  else return plain;
  const value = Number(number) * (minus || inner ? -1 : 1);
  // Excel 15 basamaktan sonrasını sıfırlar.
  if (!Number.isFinite(value) || number.replace(/\D/g, '').length > 15) return plain;
  const decimals = (number.split('.')[1] ?? '').length;
  const places = decimals > 0 ? `.${'0'.repeat(decimals)}` : '';
  const unit = suffix ?? prefix;
  if (unit === '%') return { kind: 'number', value: Number((value / 100).toPrecision(15)), format: `0${places}%` };
  const base = (/[.,]\d{3}/.test(digits) && digits.length > 4 ? '#,##0' : '0') + places;
  if (!unit) return { kind: 'number', value, format: base };
  return { kind: 'number', value, format: suffix ? `${base}" ${unit}"` : `"${unit}"${base}` };
}
