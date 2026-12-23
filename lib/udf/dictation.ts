/** Söylenen noktalama sözleri. Uzun olan önce aranır: "iki nokta", "nokta"dan önce gelir. */
const SPOKEN: [string, string][] = [
  ['noktalı virgül', ';'],
  ['soru işareti', '?'],
  ['ünlem işareti', '!'],
  ['yeni paragraf', '\n'],
  ['yeni satır', '\n'],
  ['iki nokta', ':'],
  ['virgül', ','],
  ['nokta', '.'],
];
const PATTERN = new RegExp(`(?<![\\p{L}\\p{N}])(?:${SPOKEN.map(([word]) => word.replace(' ', '\\s+')).join('|')})(?![\\p{L}\\p{N}])`, 'giu');

const capitalize = (text: string) => text.replace(/\p{L}/u, (letter) => letter.toLocaleUpperCase('tr-TR'));

/**
 * Tanınan konuşmayı belgeye yazılacak metne çevirir. `before`, imlecin solundaki paragraf metnidir;
 * boşluk ve büyük harf ona göre konur. "\n" yeni paragraf demektir.
 */
export function dictatedText(spoken: string, before: string): string {
  const signs = new Map(SPOKEN);
  let text = spoken
    .normalize('NFC')
    .trim()
    .replace(PATTERN, (word) => signs.get(word.toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ')) ?? word)
    .replace(/[^\S\n]+([.,;:?!\n])/g, '$1')
    .replace(/\n[^\S\n]+/g, '\n')
    .replace(/([.,;:?!])(?=\p{L})/gu, '$1 ');
  // Cümle ve paragraf başları büyük harfle başlar.
  text = text.replace(/([.?!]\s+|\n)(\p{L})/gu, (_, start: string, letter: string) => start + letter.toLocaleUpperCase('tr-TR'));
  if (!before.trim() || /[.?!]\s*$/.test(before)) text = capitalize(text);
  const needsSpace = before && !/[\s(“"]$/.test(before) && !/^[.,;:?!\n]/.test(text);
  return (needsSpace ? ' ' : '') + text;
}
