/** `style` hata değildir, daha iyi bir söyleyiş önerisidir. */
export type IssueKind = 'spelling' | 'punctuation' | 'style';
/** Paragraf metnindeki yeriyle bir hata veya öneri. */
export type Issue = {
  from: number;
  to: number;
  kind: IssueKind;
  message: string;
  /** Hatalı yerin yerine yazılacak metinler; ilki en olası olandır. */
  suggestions: string[];
};
/** Sözlük motoru; testte sahtesi verilir. */
export type Speller = { spell: (word: string) => boolean; suggest: (word: string) => string[] };
