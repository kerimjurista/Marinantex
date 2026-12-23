export type IssueKind = 'spelling' | 'punctuation';
/** Paragraf metnindeki yeriyle bir yazım veya noktalama hatası. */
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
