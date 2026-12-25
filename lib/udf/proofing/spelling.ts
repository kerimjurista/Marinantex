import { filledIn, rankGuesses, squeezed, withTurkishLetters } from './guess';
import { maskProtected } from './punctuation';
import { speech } from './speech';
import type { Issue, Speller } from './types';

/** Sözlükte bulunmayan, dilekçelerde yerleşik sözler; ekleri yanlarındaki örnek sözcük gibi alırlar. */
export const LEGAL_WORDS: Array<[word: string, example: string]> = [
  ...['feragatname', 'azilname', 'tahliyename', 'davaname', 'tebliğname', 'sulhname'].map((word): [string, string] => [word, 'beyanname']),
  ['mirasbırakan', 'başkan'],
  ['elatma', 'atama'],
  ['düplik', 'delik'],
  ['iyiniyet', 'niyet'],
  ['kötüniyet', 'niyet'],
  ['iyiniyetli', 'alacaklı'],
  ['kötüniyetli', 'alacaklı'],
  ['anasözleşme', 'sözleşme'],
  ['altsoy', 'soy'],
  ['tarhiyat', 'taahhüt'],
  ['hükümözlü', 'alacaklı'],
  ['müstenidat', 'taahhüt'],
  ['meskeniyet', 'niyet'],
  ['aktüerya', 'dava'],
  ['mecur', 'kusur'],
  ['mübrez', 'aciz'],
  ['lehdar', 'davacı'],
  ['şuyu', 'davacı'],
];
/** Ek almadan kullanılan kalıp sözler ve kısaltmalar. */
const FIXED = new Set(
  "izalei izale-i iadei iade-i şuyuu şuyuun şuyuunun fer'i fer'î fer'ileri fer'ilerinin men'i men'ine meni mer'i mer'î re'sen resen nam-ı ıslahen istinafen takdiren maktuen vekaleten rücuen ihtirazi ihtirazî imhal imhali tevdii tevdiine müdafii müdafiinin müdafiin bilvekale bilvekâle bilasale bilcümle nci ncı ncu ncü inci ıncı uncu üncü md sy sk ex lege nunc tunc bis ter mah tevhid tevhidi başkanvekili başkanvekilinin limited kollektif andlaşma".split(' '),
);

const TOKEN = /[\p{L}\p{M}\p{N}]+(?:['’\-][\p{L}\p{M}\p{N}]+)*/gu;
const upper = (text: string) => text.toLocaleUpperCase('tr-TR');
const lower = (text: string) => text.toLocaleLowerCase('tr-TR');
const isUpper = (text: string) => text === upper(text) && text !== lower(text);
const isCapital = (text: string) => text[0] === upper(text[0]!) && text[0] !== lower(text[0]!);
const title = (text: string) => upper(text[0]!) + lower(text.slice(1));
const CIRCUMFLEX: Record<string, string> = { â: 'a', î: 'i', û: 'u', Â: 'A', Î: 'İ', Û: 'U' };
const flat = (text: string) => text.replace(/[âîûÂÎÛ]/g, (letter) => CIRCUMFLEX[letter]!);

/** Tek harf ekleme, silme, değiştirme veya yer değiştirme mi? */
function near(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start += 1;
  let end = 0;
  while (end < Math.min(a.length, b.length) - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end += 1;
  const [left, right] = [a.slice(start, a.length - end), b.slice(start, b.length - end)];
  return (left.length <= 1 && right.length <= 1) || (left.length === 2 && left[0] === right[1] && left[1] === right[0]);
}

export class SpellChecker {
  private readonly verdicts = new Map<string, boolean>();
  private readonly suggested = new Map<string, string[]>();

  constructor(private readonly speller: Speller) {}

  private known(word: string): boolean {
    let verdict = this.verdicts.get(word);
    if (verdict === undefined) this.verdicts.set(word, (verdict = this.lookUp(word)));
    return verdict;
  }

  private lookUp(word: string): boolean {
    const forms = new Set([word, flat(word), lower(word)]);
    if (isUpper(word)) [lower(word), title(word), flat(lower(word))].forEach((form) => forms.add(form));
    for (const form of forms) if (FIXED.has(form) || this.speller.spell(form)) return true;
    // "Yıldıztepe'nin": ek değil, kesme işaretinden önceki söz denetlenir.
    const mark = word.indexOf("'");
    if (mark > 1 && /^'\p{L}{1,9}$/u.test(word.slice(mark)) && !this.speller.spell(word)) {
      const stem = word.slice(0, mark);
      return isUpper(stem) && this.known(stem) && !this.speller.spell(title(stem));
    }
    return false;
  }

  /** Sözlüğün önerileri; aynı söz bir kez aranır. */
  private lookedUp(word: string): string[] {
    let list = this.suggested.get(word);
    if (!list) {
      list = this.speller.suggest(word);
      if (!list.length && isUpper(word)) list = this.speller.suggest(lower(word)).map(upper);
      this.suggested.set(word, list);
    }
    return list;
  }

  private suggestions(word: string, nearby: ReadonlySet<string>): string[] {
    const known = (text: string) => text.split(' ').every((part) => this.known(part));
    const dressed = (text: string) => (isUpper(word) ? upper(text) : isCapital(word) ? upper(text[0]!) + text.slice(1) : text);
    const spoken = speech(word).filter(known).slice(0, 2).map(dressed);
    const near = [...squeezed(lower(word)), ...withTurkishLetters(word), ...filledIn(word)].filter(known).slice(0, 6).map(dressed);
    // Yavaş bilgisayarda sözlük büyük harfli söze küçük harfli öneri döndürebiliyor.
    const listed = this.lookedUp(word).map((text) => (isUpper(word) ? upper(text) : text));
    return [...new Set([...spoken, ...rankGuesses(word, [...near, ...listed], nearby)])].slice(0, 5);
  }

  check(source: string): Issue[] {
    const text = maskProtected(source);
    const shouting = isUpper(text.replace(/[^\p{L}]/gu, '') || 'a');
    const issues: Issue[] = [];
    const words = [...text.matchAll(TOKEN)].filter(({ 0: token }) => !/\p{N}/u.test(token) && token.length > 1);
    // Aynı paragrafta doğru yazılmış söz, yanlışın ne olduğuna dair en iyi ipucudur.
    const nearby = new Set(words.map(({ 0: token }) => lower(token)).filter((token) => token.length > 3 && this.known(token)));
    const unknown = words.filter(({ 0: token }) => !this.known(token.replace(/’/g, "'")));
    // Yarısından çoğu bilinmeyen paragraf başka dildedir.
    if (words.length >= 5 && unknown.length > words.length / 2) return [];
    for (const { index, 0: token } of unknown) {
      // "alacaklı-borçlu": bütünü sözlükte yoksa parçaları ayrı ayrı bakılır.
      let at = index;
      for (const part of token.split('-')) {
        const issue = this.checkWord(text, part, at, shouting, nearby);
        if (issue) issues.push(issue);
        at += part.length + 1;
      }
    }
    return issues;
  }

  private checkWord(text: string, part: string, from: number, shouting: boolean, nearby: ReadonlySet<string>): Issue | null {
    const word = part.replace(/’/g, "'");
    if (word.length < 2 || this.known(word)) return null;
    const to = from + part.length;
    // "Yrg." ve "sk." gibi noktayla biten kısaltmalar.
    if (text[to] === '.' && (word.length <= 4 || this.speller.spell(`${word}.`))) return null;
    const stem = word.split("'")[0]!;
    // Büyük harfli kurum ve kanun kısaltmaları.
    if (!shouting && isUpper(stem) && stem.length <= 6) return null;
    const suggestions = this.suggestions(word, nearby);
    const fold = (value: string) => flat(lower(value));
    // "vekalet" ve "imkan" gibi yalnız şapkası eksik sözler yaygındır, hata sayılmaz.
    if (suggestions.some((item) => fold(item) === fold(word) && item.replace(/[^']/g, '') === word.replace(/[^']/g, ''))) return null;
    const startsSentence = /(?:^|[.!?:]["”’)]?\s+|\n|^[^\p{L}]*)$/u.test(text.slice(0, from));
    // Cümle başında kesme işaretli veya ardından büyük harfli söz gelen de addır: "Yıldıztepe'nin", "Aksoylu İnşaat".
    const named = !startsSentence || word.includes("'") || /^\s+\p{Lu}/u.test(text.slice(to));
    if ((isUpper(word) || (isCapital(word) && named)) && !this.surelyWrong(word, suggestions)) return null;
    return {
      from,
      to,
      kind: 'spelling',
      message: 'Sözlükte bulunmayan veya yanlış yazılmış sözcük.',
      suggestions: suggestions.map((item) => (part.includes('’') ? item.replace(/'/g, '’') : item)),
    };
  }

  /** Büyük harfle başlayan bilinmeyen söz çoğu kez kişi, yer veya şirket adıdır; yalnız bilinen bir söze çok benziyorsa hatadır. */
  private surelyWrong(word: string, suggestions: string[]): boolean {
    const [best] = suggestions;
    if (!best) return false;
    if (best.includes("'") && !word.includes("'") && lower(best.replace("'", '')) === lower(word)) return true;
    return word.length >= 6 && this.speller.spell(lower(best)) && near(lower(word), lower(best));
  }
}
