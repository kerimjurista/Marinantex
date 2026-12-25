import { ABBREVIATIONS } from '../proofing/punctuation';

/** Bir cümlenin paragraf metnindeki yeri. */
export type Sentence = { paragraph: number; from: number; to: number; words: number };

export const lower = (text: string) => text.toLocaleLowerCase('tr-TR');
export const wordsOf = (text: string) => text.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’./-]*/gu) ?? [];

/** "Av. Ali", "3. Hukuk Dairesi", "12.05.2021" ve "T.C. İstanbul" içindeki nokta cümle bitirmez. */
function ends(text: string, at: number, mark: string): boolean {
  if (!/^["”’)\]]*(?:\s+["“‘(]?(?:[\p{Lu}\p{N}]|\.{2})|\s*$|\n)/u.test(text.slice(at + mark.length))) return false;
  // "... 1. İcra Dairesi" içindeki noktalar boşluk doldurma yeridir.
  if (/^(?:\.{2,}|…)/.test(mark)) return /[\p{L}\p{N}”"’)]$/u.test(text.slice(0, at));
  if (mark !== '.') return true;
  const word = /[\p{L}\p{N}.'’]*$/u.exec(text.slice(0, at))?.[0] ?? '';
  // Satır sonundaki "2020." veya "vb." yine de cümlenin sonudur.
  if (!text.slice(at + 1).trim()) return true;
  return !(/^\p{N}+$/u.test(word) || /(?:^|\.)\p{L}$/u.test(word) || ABBREVIATIONS.has(lower(word)));
}

export function readSentences(paragraphs: readonly string[]): Sentence[] {
  return paragraphs.flatMap((text, paragraph) => {
    const found: Sentence[] = [];
    let start = 0;
    const close = (end: number) => {
      const raw = text.slice(start, end);
      const words = wordsOf(raw).length;
      const from = start + raw.length - raw.trimStart().length;
      if (words) found.push({ paragraph, from, to: start + raw.trimEnd().length, words });
      start = end;
    };
    for (const { index, 0: mark } of text.matchAll(/[.!?…]+|\n/gu)) {
      if (mark === '\n') close(index);
      else if (ends(text, index, mark)) close(index + mark.length + /^["”’)\]]*/u.exec(text.slice(index + mark.length))![0].length);
    }
    close(text.length);
    return found;
  });
}

/** Başlık, "DAVACI : Ali" satırı ve kısa listeler değil, okunan düz cümle. */
export function isProse(paragraphs: readonly string[], { paragraph, from, to, words }: Sentence): boolean {
  const text = paragraphs[paragraph]!.slice(from, to);
  if (text === text.toLocaleUpperCase('tr-TR') || /^\p{Lu}[\p{Lu}\s/.()]+\s*:/u.test(text)) return false;
  return words >= 8 || (words >= 4 && /[.!?…]["”’)\]]*$/u.test(text));
}
