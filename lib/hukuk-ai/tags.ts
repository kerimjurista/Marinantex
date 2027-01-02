import { opposes, rolesByTag, roleUses } from './roles';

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

const vowels = 'aıoueiöü';
/** Model eki etikete göre yazar ("[KİRACI-1]’in"); sıfat düz sözcüğe dönünce hâl eki son sese uydurulur (kiracının). */
function ending(role: string, suffix = ''): string {
  const word = role.toLocaleLowerCase('tr-TR');
  const kind = /^(?:n?[ıiuü]n|[yn]?[ae]|[yn]?[ıiuü]|[dt][ae]n?)$/u.exec(suffix)?.[0];
  if (!kind) return suffix;
  const last = [...word].filter((letter) => vowels.includes(letter)).at(-1)!;
  const open = vowels.includes(word.at(-1)!);
  const wide = 'aıou'.includes(last) ? 'a' : 'e';
  const narrow = { a: 'ı', ı: 'ı', o: 'u', u: 'u', e: 'i', i: 'i', ö: 'ü', ü: 'ü' }[last]!;
  // "ev sahibi" iyelik eki taşır: ev sahibine, ev sahibinde.
  const link = word === 'ev sahibi' ? 'n' : 'y';
  if (/^[dt]/u.test(kind)) return (link === 'n' ? 'n' : '') + (/[fstkçşhp]$/u.test(word) ? 't' : 'd') + wide + (kind.endsWith('n') ? 'n' : '');
  if (/n$/u.test(kind)) return (open ? 'n' : '') + narrow + 'n';
  return (open ? link : '') + (/[ae]$/u.test(kind) ? wide : narrow);
}
const party = /\[(KİRACI|KİRAYA VEREN|KİRALAYAN|EV SAHİBİ|İŞÇİ|İŞVEREN|DAVACI|DAVALI|ALACAKLI|BORÇLU|MÜVEKKİL|SATICI|ALICI|TÜKETİCİ|KARŞI TARAF)(?:-\d{1,2})?\](?:['’](\p{Ll}+))?/gu;
/** Taslak olmayan yanıtta "[KİRACI]’ya" gibi boşluk bilgi taşımaz; düz sözcük olarak yazılır. Kullanıcının kendi yazdığı etiket kalır. */
export const plainRoles = (answer: string, source: string) =>
  answer.replace(party, (all: string, role: string, suffix: string | undefined, at: number) => {
    if (source.includes('[' + role)) return all;
    const word = role.toLocaleLowerCase('tr-TR') + ending(role, suffix);
    return /(?:^|\n|[.!?:]\s+|[-*•]\s+)$/u.test(answer.slice(0, at)) ? word[0].toLocaleUpperCase('tr-TR') + word.slice(1) : word;
  });

const quote = (text: string) => text.replace(/[[\]]/g, '\\$&');
/** Tarafın sıfatı belgeyle uyuşmuyor ve doğrusu kesin değilse eklenir. */
export const roleMark = ' [taraf sıfatını kontrol edin]';

/**
 * Yanıttaki etiketler yalnız konuşmada geçenler olabilir; diğerleri boşluğa çevrilir.
 * Belgede tek kişiye ait bir taraf sıfatı yanıtta karşı tarafa verilmişse düzeltilir; kesin değilse işaretlenir.
 */
export function groundTags(answer: string, sources: string[]): string {
  // "[KİŞİ-1](borçlu)" Markdown'da bağlantı sayılır ve etiket kaybolur.
  let text = answer;
  for (const [kind, pattern] of loose) text = text.replace(pattern, (_all, number: string) => '[' + kind + '-' + Number(number) + ']');
  text = text.replace(new RegExp('(' + tagPattern + ')\\(', 'g'), '$1 (');
  const source = sources.join('\n');
  const known = tagsIn(source);
  text = text.replace(new RegExp(tagPattern, 'g'), (tag) => (known.has(tag) ? tag : blanks[tag.slice(1, tag.lastIndexOf('-')) as Kind]));
  // Sıfatlar önce belgeden, yoksa sorudan, o da yoksa önceki yanıtlardan alınır.
  const maps = sources.map(rolesByTag);
  const owners = (role: string) => {
    for (const map of maps) {
      const tags = [...map].filter(([, roles]) => roles.has(role)).map(([tag]) => tag);
      if (tags.length) return { tags, map };
    }
    return null;
  };
  for (const { tag, start, end, roles, loose } of roleUses(text).reverse()) {
    if (loose) continue;
    for (const role of roles) {
      const own = role === 'vekil' ? null : owners(role);
      if (own?.tags.includes(tag)) continue;
      const held = [...(own?.map ?? maps.find((map) => map.has(tag)))?.get(tag) ?? []];
      // Sıfatın sahibi belgede yazmıyorsa yalnız açık çelişki işaretlenir.
      if (!own && !held.some((item) => opposes(item, role))) continue;
      // "Davalılar: A ve B" listesinde düzeltme aynı kişiyi iki kez yazdırmasın.
      const listed = own && new RegExp('^[ *_]*(?:,|ve|ile)[ *_]*(?:' + own.tags.map(quote).join('|') + ')|(?:' + own.tags.map(quote).join('|') + ')[ *_]*(?:,|ve|ile)[ *_]*$', 'u');
      const repeated = listed && (listed.test(text.slice(end)) || listed.test(text.slice(0, start)));
      if (own?.tags.length === 1 && !repeated && held.some((item) => opposes(item, role)) && ![...own.map.get(own.tags[0])!].some((item) => opposes(item, role))) text = text.slice(0, start) + own.tags[0] + text.slice(end);
      else {
        const at = end + /^[*_]*(?:['’]\p{L}+)?[*_]*/u.exec(text.slice(end))![0].length;
        if (!text.startsWith(roleMark, at)) text = text.slice(0, at) + roleMark + text.slice(at);
      }
      break;
    }
  }
  return text;
}
