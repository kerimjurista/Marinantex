import type { Issue } from './types';

/** Adres, e-posta, dosya adı ve şablon alanı gibi denetlenmeyen yerler aynı uzunlukta boş işaretle örtülür. */
const PROTECTED = /\{\{[^}]*\}\}|(?:https?:\/\/|www\.)\S+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|(?<![\p{L}\p{N}])[\w-]+(?:\.[\w-]+)*\.(?:com|net|org|gov|edu|tr|pdf|docx?|udf|xlsx?|jpe?g|png|zip)(?!\p{L})/giu;
const MASK = '\uE000';
export const maskProtected = (text: string) => text.replace(PROTECTED, (part) => MASK.repeat(part.length));

/** Noktayla biten kısaltmalar; ardından gelen küçük harf yeni cümle değildir. */
export const ABBREVIATIONS = new Set(
  'adl age agm alb alm apt art ar arş asb asist astsb av bl bk bkz bul blv böl bşk cad cilt çev dn doç dr ecz ed edt end erm esk faks fak fas fık fr gen gn gön hz ing inş is ist jur kim kom krş kür lat ltd mad mah md mim müd müh nşr op opr ord ör örn ört paz prof ref sad san sf sok son ss stj sy tel ter tic tls ty uzm üni var vb vd vs vol yay yard yard yön yrd yrg yarg yy yk yz zf şb şti'.split(' '),
);
/** Yan yana iki kez yazılması anlam taşımayan sözler. "Ayrı ayrı", "tek tek" gibi ikilemeler doğrudur. */
const REPEATED = new RegExp(
  `(?<![\\p{L}'’-])(veya|ile|için|gibi|ancak|fakat|çünkü|ise|göre|olan|olarak|olduğu|olduğunu|tarafından|hakkında|üzerine|üzerinden|dolayı|nedeniyle|ilişkin|kadar|davacı|davalı|müvekkil|müvekkilim|müvekkilimiz|müvekkilin|mahkeme|mahkemenin|dava|davanın|karar|kararın|ve|bu|da|de|ki)[ \\u00a0]+\\1(?![\\p{L}'’-])`,
  'gu',
);
/** Parçaları tek tek doğru olduğu için sözlüğün yakalayamadığı yazımlar. Sonu "*" olan, ek alarak sürer. */
const CONFUSED: Array<[wrong: string, right: string]> = [
  ['hiç bir', 'hiçbir'],
  ['hiç biri*', 'hiçbiri'],
  ['her hangi', 'herhangi'],
  ['her hangi bir*', 'herhangi bir'],
  ['bir çok', 'birçok'],
  ['bir çoğu*', 'birçoğu'],
  ['bir kaç', 'birkaç'],
  ['bir kaçı*', 'birkaçı'],
  ['ve ya', 'veya'],
  ['made ki', 'mademki'],
  ['hal bu ki', 'hâlbuki'],
  ['baş vuru*', 'başvuru'],
  ['ön görül*', 'öngörül'],
  ['ön gördü*', 'öngördü'],
  ['var sayı*', 'varsayı'],
  ['sözkonusu*', 'söz konusu'],
  ['arzederi*', 'arz ederi'],
  ['yada', 'ya da'],
];

const upper = (text: string) => text.toLocaleUpperCase('tr-TR');
const lower = (text: string) => text.toLocaleLowerCase('tr-TR');
export const sameCase = (found: string, next: string) =>
  found === upper(found) ? upper(next) : found[0] === upper(found[0]!) ? upper(next[0]!) + next.slice(1) : next;

export function checkPunctuation(source: string): Issue[] {
  const text = maskProtected(source);
  const issues: Issue[] = [];
  const add = (from: number, to: number, message: string, ...suggestions: string[]) => issues.push({ from, to, kind: 'punctuation', message, suggestions });
  const each = (pattern: RegExp, visit: (match: RegExpExecArray) => void) => {
    for (let match = pattern.exec(text); match; match = pattern.exec(text)) visit(match);
  };

  // Türkçe küçük harfe çevirme uzunluğu değiştirmez; yerler aynı kalır.
  const small = lower(text);
  // "DAVACI : Ali" hizalaması dilekçede yerleşiktir, iki nokta denetlenmez. "...", ".../2026" ve ".50" boşluk doldurma yeridir.
  each(/(?<=[\p{L}\p{N})\]”"’'%])[ \u00a0]+([,;.!?])(?![.…/\p{N}])/gu, ({ index, 0: found, 1: mark }) => add(index, index + found.length, `“${mark}” işaretinden önce boşluk bırakılmaz.`, /\p{L}/u.test(text[index + found.length] ?? '') ? `${mark} ` : mark!));
  each(/(?<=[\p{L}\p{N})\]”"%])([,;])(?=[\p{L}(“"])/gu, ({ index, 1: mark }) => {
    if (mark === ',' && /\p{N}/u.test(text[index - 1] ?? '') && /\p{N}/u.test(text[index + 1] ?? '')) return;
    add(index, index + 1, `“${mark}” işaretinden sonra boşluk bırakılır.`, `${mark} `);
  });
  each(/(?<=\p{Ll}{2}|\))([.!?:])(?=\p{Lu}\p{Ll})/gu, ({ index, 1: mark }) => add(index, index + 1, `“${mark}” işaretinden sonra boşluk bırakılır.`, `${mark} `));
  each(/(?<=[\p{L}\p{N},;.)])  (?=[\p{L}\p{N}(“"])/gu, ({ index }) => {
    // Boşlukla hizalanan satırda çift boşluk kasıtlıdır.
    if (!/ {3}|\t/.test(text)) add(index, index + 2, 'Fazladan boşluk var.', ' ');
  });
  each(/(?<![.,;:])(?:,,+|;;+|::+|,\.|\.\.)(?![.,;:/])/gu, ({ index, 0: found }) => {
    add(index, index + found.length, 'Noktalama işareti fazladan yazılmış.', found === ',.' ? '.' : found[0]!, ...(found === '..' ? ['...'] : []));
  });
  each(/([(\[“])[ \u00a0]+(?=[\p{L}\p{N}])/gu, ({ index, 0: found, 1: mark }) => add(index, index + found.length, 'Açılan işaretten sonra boşluk bırakılmaz.', mark!));
  each(/(?<=[\p{L}\p{N}.])[ \u00a0]+([)\]”])/gu, ({ index, 0: found, 1: mark }) => add(index, index + found.length, 'Kapanan işaretten önce boşluk bırakılmaz.', mark!));
  each(/(?<=\p{L})[ \u00a0]+(['’])(?=(?:[nsy]?[ıiuü]n?|n[ıiuü]n|[nd]?[dt][ae]n?|[ny]?[ae]|l[ae]r\p{Ll}*)(?!\p{L}))/gu, ({ index, 0: found, 1: mark }) => add(index, index + found.length, 'Ek, kesme işaretiyle bitişik yazılır.', mark!));
  each(/(?<![\p{N}.,/])(\p{N}+(?:[.,]\p{N}+)*)[ \u00a0]?%(?![\p{N}])/gu, ({ index, 0: found, 1: number }) => add(index, index + found.length, 'Yüzde işareti sayıdan önce yazılır.', `%${number}`));
  each(/(?<=\p{N})(TL|USD|EUR)(?!\p{L})/gu, ({ index, 1: unit }) => add(index, index + unit!.length, 'Sayı ile para birimi arasında boşluk bırakılır.', ` ${unit}`));
  for (const { index, 0: found, 1: word } of small.matchAll(REPEATED)) add(index, index + found.length, `“${word}” iki kez yazılmış.`, text.slice(index, index + word!.length));

  each(/(?<![\p{L}\p{N}.'’])([\p{L}'’]+)([.!?])[ \u00a0]+(\p{Ll})(?=[\p{L} ])/gu, ({ index, 0: found, 1: word, 2: mark, 3: letter }) => {
    if (mark === '.' && (word!.length < 4 || ABBREVIATIONS.has(lower(word!)))) return;
    add(index + found.length - 1, index + found.length, 'Yeni cümle büyük harfle başlar.', upper(letter!));
  });
    for (const [wrong, right] of CONFUSED) {
    const open = wrong.endsWith('*');
    const pattern = new RegExp(`(?<!\\p{L})${wrong.replace('*', '').replace(/ /g, '[ \\u00a0]+')}${open ? '' : '(?!\\p{L})'}`, 'gu');
    for (const { index, 0: found } of small.matchAll(pattern))
      add(index, index + found.length, `“${right}” ${right.includes(' ') && !wrong.includes(' ') ? 'ayrı' : 'bitişik'} yazılır.`, sameCase(text.slice(index, index + found.length), right));
  }
  brackets(text).forEach((at) => add(at, at + 1, text[at] === '(' ? 'Açılan parantez kapatılmamış.' : 'Kapanan parantezin açılışı yok.'));
  return withoutOverlaps(issues);
}

/** "1)", "a)", "iv)", "1-)" ve "A.2)" satır başında madde imidir. */
const LIST_MARK = /^\s*[\p{L}\p{N}]{1,4}(?:[.\- ]*\p{N}{1,3})*[ .]*-?\s*$/u;

/** Eşi olmayan parantezler. */
function brackets(text: string): number[] {
  const open: number[] = [];
  const alone: number[] = [];
  for (let at = 0; at < text.length; at += 1) {
    if (text[at] === '(') open.push(at);
    else if (text[at] === ')' && open.pop() === undefined && !LIST_MARK.test(text.slice(0, at)) && !/(?:^|[\s,;(])[\p{L}\p{N}]{1,4}$/u.test(text.slice(0, at)) && /[\p{L}\p{N}]/u.test(text.slice(0, at))) alone.push(at);
  }
  return [...alone, ...open].sort((a, b) => a - b);
}

/** Aynı yer iki kez çizilmez; önce bulunan kalır. */
export function withoutOverlaps(issues: Issue[]): Issue[] {
  const kept: Issue[] = [];
  for (const issue of issues) if (!kept.some((other) => issue.from < other.to && other.from < issue.to)) kept.push(issue);
  return kept.sort((a, b) => a.from - b.from);
}
