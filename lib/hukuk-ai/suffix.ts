// Etikete eklenen ekin gerçek değere uydurulması: "[KİŞİ-1]'in" → "Ahmet Yılmaz'ın".
const vowels = 'aeıioöuüâîû';
const lower = (text: string) => text.toLocaleLowerCase('tr-TR');
const upper = (text: string) => text.toLocaleUpperCase('tr-TR');
const forms: [string, RegExp][] = [
  ['genitive', /^n?[ıiuü]n$/u],
  ['dative', /^[yn]?[ae]$/u],
  ['accusative', /^[yn]?[ıiuü]$/u],
  ['locativeKi', /^n?[dt][ae]ki(?:ler(?:in|i|e)?)?$/u],
  ['locative', /^n?[dt][ae]$/u],
  ['ablative', /^n?[dt][ae]n$/u],
  ['with', /^y?l[ae]$/u],
  ['plural', /^l[ae]r$/u],
  ['copula', /^[dt][ıiuü]r$/u],
];
export const suffixLetters = "\\p{L}{1,9}";
export const isSuffix = (text: string) => forms.some(([, pattern]) => pattern.test(lower(text)));

const digits = ['sıfır', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'];
const tens = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'];
function spokenNumber(value: string) {
  const number = value.replace(/\D/g, '');
  if (!number.endsWith('0')) return digits[Number(number.at(-1))];
  if (number.endsWith('000')) return 'bin';
  if (number.endsWith('00')) return 'yüz';
  return number.length > 1 ? tens[Number(number.at(-2))] : digits[0];
}
// Son hecesi kalın yazılıp ince ek alan adlar: Kemal'in, Hilal'e.
const soft = /^(?:kemal|cemal|celal|nihal|hilal|meral|zuhal|bilal|iclal|ikbal|visal|talal|nidal|iqbal)$/u;

/** Değerin okunuşu; okunuş bilinmiyorsa null döner ve ek kullanıcıya işaretlenir. */
function reading(value: string): { word: string; possessive: boolean } | null {
  const text = lower(value.trim());
  if (/\d$/u.test(text)) return { word: spokenNumber(text), possessive: false };
  if (/a\.?\s?ş\.?$/u.test(text) && /(?:^|[\s.])a\.?\s?ş\.?$/u.test(text)) return { word: 'şe', possessive: false };
  if (/şti\.?$/u.test(text)) return { word: 'şirketi', possessive: true };
  const word = /[\p{L}]+$/u.exec(text)?.[0] || '';
  if (!word || /[qwx]/u.test(word) || word.length < 2 || !Array.from(word).some((letter) => vowels.includes(letter))) return null;
  return { word, possessive: /(?:şirketi|bankası|kooperatifi|derneği|vakfı|ortaklığı|işletmesi|kurumu|odası|sendikası|holdingi)$/u.test(word) };
}
export function fitSuffix(value: string, suffix: string): { text: string; sure: boolean } {
  const wanted = lower(suffix);
  const form = forms.find(([, pattern]) => pattern.test(wanted))?.[0];
  const read = reading(value);
  if (!form || !read) return { text: "'" + suffix, sure: false };
  const { word, possessive } = read;
  const last = Array.from(word).filter((letter) => vowels.includes(letter)).at(-1)!;
  const front = soft.test(word) || 'eiöüî'.includes(last);
  const round = 'oöuüû'.includes(last);
  const wide = front ? 'e' : 'a';
  const narrow = front ? (round ? 'ü' : 'i') : round ? 'u' : 'ı';
  const open = vowels.includes(word.at(-1)!);
  const hard = 'fstkçşhp'.includes(word.at(-1)!) ? 't' : 'd';
  const link = possessive ? 'n' : open ? 'y' : '';
  const inner = possessive ? 'n' : '';
  const result: Record<string, string> = {
    genitive: (open ? 'n' : '') + narrow + 'n',
    dative: link + wide,
    accusative: link + narrow,
    locative: inner + hard + wide,
    locativeKi: inner + hard + wide + (/ki.*$/u.exec(wanted)?.[0] || ''),
    ablative: inner + hard + wide + 'n',
    with: (open ? 'y' : '') + 'l' + wide,
    plural: 'l' + wide + 'r',
    copula: hard + narrow + 'r',
  };
  const text = result[form];
  return { text: "'" + (suffix === upper(suffix) && suffix !== lower(suffix) ? upper(text) : text), sure: true };
}
