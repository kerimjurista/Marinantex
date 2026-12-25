import { lower } from './sentences';

type Token = { text: string; from: number; to: number };
type Idiom = { words: string[]; verb: string | null };
/** Baş iki harfe göre dizilmiş deyimler. */
export type Idioms = Map<string, Idiom[]>;

/** Her satırda bir deyim: "gününü gün etmek". */
export function readIdioms(list: string): Idioms {
  const index: Idioms = new Map();
  for (const line of list.split('\n')) {
    const parts = line.trim().split(' ');
    if (parts.length < 2) continue;
    const last = /^(.{2,})m[ae]k$/u.exec(parts.at(-1)!);
    const idiom = last ? { words: parts.slice(0, -1), verb: last[1]! } : { words: parts, verb: null };
    const key = parts[0]!.slice(0, 2);
    index.set(key, [...(index.get(key) ?? []), idiom]);
  }
  return index;
}

/** Çoğul, iyelik ve durum ekleri: "başı-mıza", "göz-ünü", "el-inde". */
const CASES = /^(?:l[ae]r)?(?:[ıiuü]?[mn](?:[ıiuü]z)?|s?[ıiuü])?(?:[ny]?[ıiuü]|[ny]?[ae]|n?[dt][ae]n?|n?[ıiuü]n|yl[ae])?$/u;
/** "başına" ile "başımıza", "gözü" ile "gözünü": kök aynı, iyelik ve durum eki başka olabilir. */
function sameNoun(idiom: string, word: string): boolean {
  if (idiom === word) return true;
  let shared = 0;
  while (shared < idiom.length && idiom[shared] === word[shared]) shared += 1;
  for (let root = shared; root >= 2 && root >= shared - 3; root -= 1) if (CASES.test(idiom.slice(root)) && CASES.test(word.slice(root))) return shared >= Math.min(3, idiom.length);
  return false;
}
/** Fiil çekilir: "dik" → "dikti", "et" → "eden", "yaşa" → "yaşıyor". */
function sameVerb(root: string, word: string): boolean {
  const open = /[ae]$/.test(root) ? root.slice(0, -1) : null;
  const starts = word.startsWith(root) || (root.endsWith('t') && word.startsWith(`${root.slice(0, -1)}d`)) || (open !== null && open.length > 1 && new RegExp(`^${open}[ıiuü]yo`, 'u').test(word));
  return starts && !/^(?:olay|olgu|olası|olanak|alan|atık|alt|altı|sürünce|eder[iı]|ettir)/u.test(word);
}
const BETWEEN = new Set(['de', 'da', 'bile', 'pek', 'hiç', 'mi', 'mı', 'mu', 'mü', 'çok', 'bir', 'iyice', 'resmen']);

/** Metinde geçen deyimlerin yerleri; ekler ve araya giren "bile", "pek" gibi sözler eşleşmeyi bozmaz. */
export function findIdioms(text: string, idioms: Idioms): Array<{ from: number; to: number }> {
  const tokens = [...lower(text).matchAll(/\p{L}+/gu)].map(({ index, 0: word }): Token => ({ text: word, from: index, to: index + word.length }));
  const found: Array<{ from: number; to: number }> = [];
  for (let at = 0; at < tokens.length; at += 1) {
    let best = -1;
    for (const { words, verb } of idioms.get(tokens[at]!.text.slice(0, 2)) ?? []) {
      let next = at;
      const fits = [...words.map((word) => (token: string) => sameNoun(word, token)), ...(verb ? [(token: string) => sameVerb(verb, token)] : [])].every((test, step) => {
        if (step && tokens[next] && !test(tokens[next]!.text) && BETWEEN.has(tokens[next]!.text)) next += 1;
        const token = tokens[next];
        next += 1;
        // Noktalama araya girmişse söz birlik değildir.
        return token !== undefined && test(token.text) && (step === 0 || /^[ \u00a0]+$/.test(text.slice(tokens[next - 2]!.to, token.from)));
      });
      if (fits) best = Math.max(best, next - 1);
    }
    if (best < 0) continue;
    found.push({ from: tokens[at]!.from, to: tokens[best]!.to });
    at = best;
  }
  return found;
}
