const lower = (text: string) => text.toLocaleLowerCase('tr-TR');

/** Kurala uymayan kısaltılmış sözler. Yıldızlı sözün eki korunur. */
export const SPOKEN: Record<string, string> = {
  bi: 'bir', bişey: 'bir şey', bişi: 'bir şey', bişe: 'bir şey', 'bişey*': 'bir şey', 'bişi*': 'bir şey', 'hiçbişe*': 'hiçbir şe', hiçbi: 'hiçbir', hiçbişi: 'hiçbir şey', bikaç: 'birkaç', bikere: 'bir kere', bitek: 'bir tek', bitane: 'bir tane', bidaha: 'bir daha', birazdaha: 'biraz daha',
  diil: 'değil', deil: 'değil', diyil: 'değil', deyil: 'değil', diğil: 'değil', degil: 'değil', değl: 'değil', dimi: 'değil mi',
  nası: 'nasıl', nasi: 'nasıl', naber: 'ne haber', nolur: 'ne olur', noldu: 'ne oldu', nolcak: 'ne olacak', nolacak: 'ne olacak', nerde: 'nerede', nerden: 'nereden', nerdeyse: 'neredeyse', burda: 'burada', burdan: 'buradan', burdaki: 'buradaki', şurda: 'şurada', şurdan: 'şuradan', orda: 'orada', ordan: 'oradan', ordaki: 'oradaki', içerde: 'içeride', dışarda: 'dışarıda', yukarda: 'yukarıda', yukardaki: 'yukarıdaki', aşşağı: 'aşağı', aşşağıda: 'aşağıda',
  heralde: 'herhalde', herkez: 'herkes', herkeze: 'herkese', yanlız: 'yalnız', yalnış: 'yanlış', kıdım: 'kıdem', ayriyetten: 'ayrıca', hakkaten: 'hakikaten', hakkatten: 'hakikaten', harbiden: 'gerçekten',
  tşk: 'teşekkürler', tşkler: 'teşekkürler', slm: 'selam', mrb: 'merhaba',
};
const ENDINGS: Array<[pattern: RegExp, build: (match: RegExpExecArray) => string[]]> = [
  // "napıyosun", "naptın", "napalım", "naparız"
  [/^nap(.+)$/, ([, rest]) => [`ne yap${rest}`, ...speech(`yap${rest}`).map((item) => `ne ${item}`)]],
  // "geliyomusun", "yapıyomu", "geliyormusun"
  [/^(.{2,}[ıiuü])yor?(m[ıiuü].*)$/, ([, stem, rest]) => (/^m[ıu]ş/.test(rest!) ? [] : [`${stem}yor ${rest}`])],
  // "açmıyo", "yapıyom", "yapıyoz", "yapıyon", "yapıyosun", "arıyodu", "bakmıyolar"
  [/^(.{2,}[ıiuü])yo(?!r)(.*)$/, ([, stem, rest]) => [`${stem}yor${({ m: 'um', z: 'uz', n: 'sun', k: 'uz' } as Record<string, string>)[rest!] ?? rest}`]],
  // "gidicem", "vericez", "yazıcam", "gelcem", "yapcan", "ödiycek", "başlıycam"
  [/^(.*?)([ıiuüae]?)(y?)c([ae])(m|z|n|k|ks[ıi]n|ks[ıi]n[ıi]z|kl[ae]r|kt[ıi].*|km[ıi]ş.*|ğ.+)$/, ([, stem, link, glide, vowel, rest]) => {
    const wide = vowel!;
    const narrow = wide === 'e' ? 'i' : 'ı';
    const tail = `${wide}c${wide}${rest === 'm' ? `ğ${narrow}m` : rest === 'z' ? `ğ${narrow}z` : rest === 'n' ? `ks${narrow}n` : rest}`;
    const base = `${stem}${link}`;
    // Daralan ünlü geri açılır: "başlı" + "yacağım" → "başlayacağım"; "diyeceğim" ve "yiyeceğim" daralır.
    const opened = /[ıiuü]$/.test(base) ? [`${base.slice(0, -1)}${wide}`] : [];
    const soft = stem!.replace(/t$/, 'd');
    if (stem === 'd') return [`diy${tail}`];
    const grown = opened.map((item) => `${item}y${tail}`);
    // "ı" ve "i" çoğu kez daralmış ünlüdür, "u" ve "ü" kökündür: "okuycam" → "okuyacağım".
    const glided = /[uü]$/.test(base) ? [`${base}y${tail}`, ...grown] : [...grown, `${base}y${tail}`];
    return glide ? glided : [`${stem}${tail}`, `${soft}${tail}`, ...glided, `${stem}y${tail}`];
  }],
  // "varmı", "gelirmisin", "yapıldımı"
  [/^(.{2,}?)(m[ıiuü](?:s[ıiuü]n(?:[ıiuü]z)?|y[ıiuü][mz]|yd[ıiuü].*|)?)$/, ([, stem, rest]) => [`${stem} ${rest}`]],
];

/** Konuşma dilindeki sözün yazı dilindeki olası biçimleri; en olası önce. */
export function speech(source: string): string[] {
  const word = lower(source);
  const fixed = SPOKEN[word];
  if (fixed) return [fixed];
  for (const [key, value] of Object.entries(SPOKEN)) if (key.endsWith('*') && word.startsWith(key.slice(0, -1))) return [value + word.slice(key.length - 1)];
  return [...new Set(ENDINGS.flatMap(([pattern, build]) => {
    const match = pattern.exec(word);
    return match ? build(match) : [];
  }))].filter((item) => item !== word);
}

/** Sözlüğe bakmadan da emin olunan yazı dili biçimi; "söylicem" gibi iki türlü okunabilende boştur. */
export function formalForm(source: string): string | undefined {
  const word = lower(source);
  return SPOKEN[word] ?? (/[ıiuü]yo(?!r)|[ıiuü]yc[ae]/.test(word) ? speech(word)[0] : undefined);
}
