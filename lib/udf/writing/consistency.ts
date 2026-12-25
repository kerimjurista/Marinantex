import { hideQuotes } from '../proofing/style';
import { lower, wordsOf } from './sentences';

type Place = { paragraph: number; from: number; to: number };
export type Variant = {
  /** Yazılış biçiminin örneği. */
  sample: string;
  places: Place[];
};
/** Belgede iki ayrı biçimde yazılmış bir şey; en çok kullanılan başta gelir. */
export type Mismatch = {
  title: string;
  variants: Variant[];
  /** Metindeki yazılışı istenen örneğin biçimine çevirir. */
  rewrite: (text: string, variant: Variant) => string;
};

type Found = Place & { text: string; form: string };

function mismatch(title: string, found: Found[], rewrite: Mismatch['rewrite']): Mismatch[] {
  const forms = new Map<string, Found[]>();
  found.forEach((item) => forms.set(item.form, [...(forms.get(item.form) ?? []), item]));
  if (forms.size < 2) return [];
  const variants = [...forms.values()].sort((a, b) => b.length - a.length).map((items) => ({ sample: items[0]!.text, places: items.map(({ paragraph, from, to }) => ({ paragraph, from, to })) }));
  return [{ title, variants, rewrite }];
}

function search(texts: readonly string[], pattern: RegExp, form: (match: RegExpMatchArray) => string | null): Found[] {
  return texts.flatMap((text, paragraph) =>
    [...text.matchAll(pattern)].flatMap((match) => {
      const kind = form(match);
      return kind === null ? [] : [{ paragraph, from: match.index, to: match.index + match[0].length, text: match[0], form: kind }];
    }),
  );
}

const DATE = /(?<![\p{N}./-])([0-3]?\d)([./-])([01]?\d)\2((?:19|20)\d{2})(?![\p{N}/-]|\.\p{N})/gu;
const mark = (date: string) => /[./-]/.exec(date)![0];

/** Yazılışı değişen ama okunuşu aynı kalan harfler; "Yılmaz" ile "Yilmaz" aynı addır. */
const PLAIN: Record<string, string> = { ı: 'i', ş: 's', ğ: 'g', ç: 'c', ö: 'o', ü: 'u', â: 'a', î: 'i', û: 'u' };
const plain = (word: string) => lower(word).replace(/[ışğçöüâîû]/g, (letter) => PLAIN[letter]!);
/** Şapkası anlamı değiştirmeyen sözler. "Hala" ile "hâlâ", "dini" ile "dinî" ayrı sözlerdir, yer almaz. */
const HATS = /^(?:vek[aâ]let|imk[aâ]n|h[aâ]kim|k[aâ]tip|k[aâ]ğıt|hik[aâ]ye|il[aâ]m|il[aâ]n|isk[aâ]n|ist[iî]n[aâ]f|dükk[aâ]n|rüzg[aâ]r|tezg[aâ]h|huk[uû]k[iî](?!\p{L})|ihtiyat[iî](?!\p{L})|ceza[iî](?!\p{L})|icra[iî](?!\p{L})|kanun[iî](?!\p{L})|madd[iî](?!\p{L})|manev[iî](?!\p{L})|nisp[iî](?!\p{L}))/u;
const hatted = (word: string) => /[âîû]/.test(lower(word));

function names(texts: readonly string[]): Mismatch[] {
  const groups = new Map<string, Found[]>();
  texts.forEach((text, paragraph) => {
    for (const { index, 0: word } of text.matchAll(/(?<![\p{L}\p{N}'’])\p{Lu}\p{L}{3,}(?![\p{L}\p{N}])/gu)) {
      // Cümle başındaki söz ad olmayabilir; yanında büyük harfli başka söz olan addır.
      const near = /\p{Lu}\p{L}+[ \u00a0]$/u.test(text.slice(0, index)) || /^(?:['’]\p{L}+|[ \u00a0]\p{Lu}\p{L})/u.test(text.slice(index + word.length));
      if (!near) continue;
      const key = plain(word);
      groups.set(key, [...(groups.get(key) ?? []), { paragraph, from: index, to: index + word.length, text: word, form: lower(word).replace(/[âîû]/g, (letter) => PLAIN[letter]!) }]);
    }
  });
  return [...groups.values()].flatMap((found) => mismatch('Aynı ad farklı yazılmış olabilir', found, (text, { sample }) => (text === text.toLocaleUpperCase('tr-TR') ? sample.toLocaleUpperCase('tr-TR') : sample[0]!.toLocaleUpperCase('tr-TR') + lower(sample.slice(1)))));
}

/** Aynı belgede iki türlü yazılan tarih, tutar, kısaltma, şapkalı söz ve adlar. Tırnak içi başkasının sözüdür, bakılmaz. */
export function findMismatches(paragraphs: readonly string[]): Mismatch[] {
  const texts = paragraphs.map(hideQuotes);
  const hats = new Map<string, Found[]>();
  texts.forEach((text, paragraph) => {
    let at = 0;
    for (const word of wordsOf(text)) {
      const from = text.indexOf(word, at);
      at = from + word.length;
      const stem = HATS.exec(lower(word))?.[0];
      if (stem) hats.set(plain(stem), [...(hats.get(plain(stem)) ?? []), { paragraph, from, to: from + stem.length, text: word.slice(0, stem.length), form: hatted(stem) ? '^' : '' }]);
    }
  });
  return [
    ...names(texts),
    ...mismatch('Tarihler farklı biçimde yazılmış', search(texts, DATE, ([, , separator]) => separator!), (text, { sample }) => text.replace(/[./-]/g, mark(sample))),
    ...mismatch(
      'Tutarlarda binlik nokta kimi yerde var, kimi yerde yok',
      search(texts, /(?<![\p{N}.,/])(?:\p{N}{4,}|\p{N}{1,3}(?:\.\p{N}{3})+)(?=(?:,\p{N}{1,2})?[ \u00a0]?(?:TL|₺|USD|EUR|Euro|euro|dolar|lira)(?!\p{L}))/gu, ([text]) => (text.includes('.') ? '.' : '')),
      (text, { sample }) => (sample.includes('.') ? text.replaceAll('.', '').replace(/\B(?=(\d{3})+$)/g, '.') : text.replaceAll('.', '')),
    ),
    ...mismatch('“Madde” iki türlü kısaltılmış', search(texts, /(?<![\p{L}\p{N}.])(?:md?|MD?)\.(?=[ \u00a0]?\p{N})/gu, ([text]) => lower(text)), (_, { sample }) => sample),
    ...[...hats.values()].flatMap((found) =>
      mismatch('Aynı söz şapkalı ve şapkasız yazılmış', found, (text, { sample }) => {
        const letters = [...lower(sample)];
        return [...text].map((letter, at) => (lower(letter) === letter ? letters[at]! : letters[at]!.toLocaleUpperCase('tr-TR'))).join('');
      }),
    ),
  ];
}
