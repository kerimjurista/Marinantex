import { checkPunctuation, withoutOverlaps } from './punctuation';
import type { SpellChecker } from './spelling';
import { checkStyle } from './style';
import type { Issue } from './types';

/** Bir paragrafın bütün hataları. Aynı yerde noktalama ve ayrı yazım kuralı sözlükten önce gelir, üslup önerisi en sondadır. */
export function checkParagraph(text: string, spelling: SpellChecker): Issue[] {
  return /\p{L}/u.test(text) ? withoutOverlaps([...checkPunctuation(text), ...spelling.check(text), ...checkStyle(text)]) : [];
}
