const LETTERS: Record<string, string> = { ı: 'i', ğ: 'g', ü: 'u', ş: 's', ö: 'o', ç: 'c', ß: 'ss', æ: 'ae', ø: 'o', ł: 'l', đ: 'd' };
/** Adreste kullanılabilen sözcükler: küçük harf, Türkçe harfsiz. */
export const addressWords = (text: string): string[] =>
  text.toLocaleLowerCase('tr').replace(/[ığüşöçßæøłđ]/g, (letter) => LETTERS[letter]).normalize('NFD').replace(/\p{M}/gu, '').replace(/['’]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
