import { COMMON_WORDS } from './common-words';

/**
 * Yanlış yazılmış bir sözün ne olabileceğini kestirir: Türkçe harfsiz yazılanı harflerine kavuşturur,
 * yutulan harfleri tamamlar, sözlüğün önerilerini olasılığa göre dizer. Konuşma dilindeki ekler speech.ts içindedir.
 * Kendi başına hiçbir sözü doğru saymaz; son söz sözlüğündür.
 */
const lower = (text: string) => text.toLocaleLowerCase('tr-TR');
const VOWELS = 'aeıioöuü';
const lastVowel = (text: string) => [...text].reverse().find((letter) => VOWELS.includes(letter)) ?? 'a';
const isFront = (text: string) => 'eiöü'.includes(lastVowel(text));

/** "çoook" → "çok", "çook"; "evettt" → "evet" */
export function squeezed(source: string): string[] {
  if (!/(\p{L})\1/u.test(source)) return [];
  return [source.replace(/(\p{L})\1+/gu, '$1'), source.replace(/(\p{L})\1{2,}/gu, '$1$1')].filter((item) => item !== source);
}

/** "okadar" → "o kadar", "taahüt" → "taahhüt": yutulan boşluk ve yutulan çift harf. */
export function filledIn(source: string): string[] {
  const word = lower(source);
  const apart = /^(o|bu|şu|ne|her|hiç|bir|çok)(\p{L}{3,})$/u.exec(word);
  const doubled = [...word].flatMap((letter, index) => (index && !VOWELS.includes(letter) && word[index - 1] !== letter && word[index + 1] !== letter ? [word.slice(0, index) + letter + word.slice(index)] : []));
  return [...(apart ? [`${apart[1]} ${apart[2]}`] : []), ...doubled];
}

const PAIRS: Record<string, string> = { c: 'ç', g: 'ğ', i: 'ı', ı: 'i', o: 'ö', s: 'ş', u: 'ü' };
const MOST_PLAIN = 9;
/** "sozlesmeyi" → "sözleşmeyi"; az değişen önce. */
export function withTurkishLetters(source: string): string[] {
  const word = lower(source);
  const places = [...word].flatMap((letter, index) => (PAIRS[letter] ? [index] : []));
  if (!places.length || places.length > MOST_PLAIN) return [];
  const found: Array<{ text: string; clash: number; changes: number }> = [];
  for (let mask = 1; mask < 1 << places.length; mask += 1) {
    const letters = [...word];
    let changes = 0;
    places.forEach((place, bit) => {
      if (!((mask >> bit) & 1)) return;
      letters[place] = PAIRS[letters[place]!]!;
      changes += 1;
    });
    const text = letters.join('');
    found.push({ text, clash: clashes(text), changes });
  }
  return found.sort((a, b) => a.clash - b.clash || a.changes - b.changes).map(({ text }) => text);
}
/** Büyük ünlü uyumunu bozan komşu ünlüler. */
function clashes(text: string): number {
  const vowels = [...text].filter((letter) => VOWELS.includes(letter)).map(isFront);
  return vowels.filter((front, index) => index > 0 && front !== vowels[index - 1]).length;
}

const ROWS = ['qwertyuıopğü', 'asdfghjklşi', 'zxcvbnmöç'];
const SPOT = new Map(ROWS.flatMap((row, y) => [...row].map((letter, x): [string, [number, number]] => [letter, [x + y * 0.4, y]])));
const LOOKALIKE = new Set(['cç', 'gğ', 'iı', 'oö', 'sş', 'uü', 'aâ', 'iî', 'uû']);
const SOUNDALIKE = new Set(['bp', 'çc', 'dt', 'gk', 'ğk', 'ae', 'oa', 'ğy', 'mn', 'sz', 'uo', 'öü', 'ei', 'aı']);
const inSet = (set: Set<string>, a: string, b: string) => set.has(a + b) || set.has(b + a);
function swapCost(a: string, b: string): number {
  if (inSet(LOOKALIKE, a, b)) return 0.25;
  if (inSet(SOUNDALIKE, a, b)) return 0.7;
  const [left, right] = [SPOT.get(a), SPOT.get(b)];
  return left && right && Math.hypot(left[0] - right[0], left[1] - right[1]) < 1.3 ? 0.75 : 1;
}

/** Ağırlıklı yazım uzaklığı: benzer harf, komşu tuş, yer değiştirme ve yutulan harf ucuzdur (Damerau-Levenshtein). */
export function typingDistance(typed: string, meant: string): number {
  const [a, b] = [lower(typed), lower(meant)];
  const rows: number[][] = [Array.from({ length: b.length + 1 }, (_, index) => index * 0.9)];
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      // Çift harfin biri ve ünlüler hızlı yazarken en çok düşen harflerdir.
      const missing = b[j - 1] === "'" ? 0.1 : b[j - 1] === ' ' ? 0.3 : b[j - 1] === b[j - 2] ? 0.45 : VOWELS.includes(b[j - 1]!) ? 0.8 : 0.9;
      const extra = a[i - 1] === a[i - 2] ? 0.45 : 1;
      let cost = Math.min(rows[i - 1]![j]! + extra, row[j - 1]! + missing, rows[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : swapCost(a[i - 1]!, b[j - 1]!)));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cost = Math.min(cost, rows[i - 2]![j - 2]! + 0.6);
      row.push(cost);
    }
    rows.push(row);
  }
  // İnsan sözün ilk harfini seyrek yanlış yazar.
  return rows[a.length]![b.length]! + (a[0] !== b[0] && !inSet(LOOKALIKE, a[0] ?? '', b[0] ?? '') ? 0.4 : 0);
}

let ranks: Map<string, number> | null = null;
/** Sık geçen söz daha olasıdır; en sık olanın kazancı 0,8, listede olmayanınki 0. */
function commonness(word: string): number {
  ranks ??= new Map(COMMON_WORDS.split(' ').map((item, index) => [item, index]));
  const rank = ranks.get(lower(word));
  return rank === undefined ? 0 : 0.8 - 0.5 * (Math.log(1 + rank) / Math.log(1 + ranks.size));
}

/** Sözlüğün önerilerini yazım uzaklığına, sıklığa ve metinde geçip geçmediğine göre dizer. */
export function rankGuesses(typed: string, guesses: readonly string[], nearby: ReadonlySet<string> = new Set()): string[] {
  return guesses
    .map((text, index) => ({ text, points: typingDistance(typed, text) - Math.max(commonness(text), nearby.has(lower(text)) ? 0.8 : 0) + index * 0.03 }))
    .sort((a, b) => a.points - b.points)
    .map(({ text }) => text);
}
