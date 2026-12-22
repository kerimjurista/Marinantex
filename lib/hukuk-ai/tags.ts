// Numaralı etiketlerin ortak biçimi. Sunucu yalnız etiketi tanır; karşılığını hiç görmez.
export const kinds = ['KİŞİ', 'ŞİRKET', 'TCKN', 'IBAN', 'TELEFON', 'E-POSTA', 'ADRES', 'DOSYA NO', 'BİLGİ'] as const;
export type Kind = (typeof kinds)[number];
export const tagPattern = '\\[(?:' + kinds.join('|') + ')-\\d{1,4}\\]';
export const tagsIn = (text: string) => new Set(Array.from(text.matchAll(new RegExp(tagPattern, 'g')), (match) => match[0]));

const blanks: Record<Kind, string> = {
  KİŞİ: '[AD SOYAD]',
  ŞİRKET: '[UNVAN]',
  TCKN: '[KİMLİK NUMARASI]',
  IBAN: '[HESAP BİLGİSİ]',
  TELEFON: '[TELEFON]',
  'E-POSTA': '[E-POSTA]',
  ADRES: '[ADRES]',
  'DOSYA NO': '[DOSYA NO]',
  BİLGİ: '[BİLGİ]',
};
// Modelin bozduğu yazımlar: [Kişi 1], [KİŞİ - 1], [KISI-1].
const spellings: [Kind, string][] = [
  ['KİŞİ', 'k[iıİI][şsŞS][iıİI]'],
  ['ŞİRKET', '[şsŞS][iıİI]rket'],
  ['TCKN', 't\\.?c\\.?k\\.?n\\.?'],
  ['IBAN', '[iıİI]ban'],
  ['TELEFON', 'telefon'],
  ['E-POSTA', 'e-?posta'],
  ['ADRES', 'adres'],
  ['DOSYA NO', 'dosya\\s*no'],
  ['BİLGİ', 'b[iıİI]lg[iıİI]'],
];
const loose = spellings.map(([kind, spelling]) => [kind, new RegExp('\\[\\s*' + spelling + '\\s*[-–—_ ]\\s*(\\d{1,4})\\s*\\]', 'giu')] as const);

const roles = 'davacı|davalı|alacaklı|borçlu|kiracı|kiraya veren|kiralayan|şüpheli|sanık|müşteki|işçi|işveren';
// Yalnız "Borçlu: [KİŞİ-1]" biçimindeki taraf satırları; "Davacının beyanı: …" gibi anlatım değildir.
const roleLine = () =>
  new RegExp('^(?![^:\\n]*vekil)([ \\t>*_-]*(?:(?:itiraz eden|cevap veren|karşı taraf|talep eden)[ (/*-]*)?(' + roles + ')(?!\\p{L})(?:[ \\t]*[(/)*,-][^:\\n\\[]{0,30})?[ \\t*_]*:[ \\t*_]*)(\\[(?:KİŞİ|ŞİRKET)-\\d{1,4}\\])(?=[ \\t*_]*(?:$|[,;(–-]))', 'gmu');
const lower = (text: string) => text.toLocaleLowerCase('tr-TR');
function roleTags(text: string) {
  const found = new Map<string, Set<string>>();
  for (const match of lowerRoles(text).matchAll(roleLine())) {
    const role = lower(match[2]);
    found.set(role, (found.get(role) || new Set()).add(match[3]));
  }
  return found;
}
// "DAVACI" ve "ALACAKLI" büyük/küçük harf eşlemesinde Türkçe ı yüzünden kaçar.
const lowerRoles = (text: string) => text.replace(/^[^:\n[]{1,60}:/gmu, (label) => (lower(label).length === label.length ? lower(label) : label));

/**
 * Yanıttaki etiketler yalnız konuşmada geçenler olabilir; diğerleri boşluğa çevrilir.
 * Belgede tek kişiye ait bir taraf sıfatı yanıtta karşı tarafa verilmişse düzeltilir.
 */
export function groundTags(answer: string, sources: string[]): string {
  // "[KİŞİ-1](borçlu)" Markdown'da bağlantı sayılır ve etiket kaybolur.
  let text = answer;
  for (const [kind, pattern] of loose) text = text.replace(pattern, (_all, number: string) => '[' + kind + '-' + Number(number) + ']');
  text = text.replace(new RegExp('(' + tagPattern + ')\\(', 'g'), '$1 (');
  const source = sources.join('\n');
  const known = tagsIn(source);
  text = text.replace(new RegExp(tagPattern, 'g'), (tag) => (known.has(tag) ? tag : blanks[tag.slice(1, tag.lastIndexOf('-')) as Kind]));
  const expected = roleTags(source);
  if (!expected.size) return text;
  return text
    .split('\n')
    .map((line) => {
      const match = roleLine().exec(lowerRoles(line));
      if (!match) return line;
      const own = expected.get(lower(match[2]));
      const other = [...expected].some(([role, tags]) => role !== lower(match[2]) && tags.has(match[3]));
      if (!own || own.has(match[3]) || !other) return line;
      return line.replace(match[3], own.size === 1 ? [...own][0] : blanks.KİŞİ);
    })
    .join('\n');
}
