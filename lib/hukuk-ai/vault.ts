import { fold } from './names';
import { kinds, tagsIn, type Kind } from './tags';

/** candidates: kime ait olduğu kesinleşmeyen ad (ortak soyadı, kesmesiz ek). Bağlanmaz, kullanıcıya gösterilir. */
/** roles: adın yanında geçen taraf sıfatları; aynı adlı iki taraf bunlarla ayrılır. same: kullanıcı zıt sıfatlara rağmen tek kişi olduğunu söyledi. */
export type Entity = { tag: string; kind: Kind; key: string; value: string; candidates?: string[]; roles?: string[]; same?: boolean };
/**
 * Etiketlerin karşılıkları. Yalnız React belleğinde tutulur: isteğe, adrese, günlüğe,
 * localStorage veya sessionStorage'a yazılmaz. Fonksiyonlar tabloyu değiştirmez, yenisini döndürür.
 */
export type Vault = { entities: Entity[]; last: Record<Kind, number> };
export const emptyVault = (): Vault => ({ entities: [], last: Object.fromEntries(kinds.map((kind) => [kind, 0])) as Record<Kind, number> });
/** Açılan eski sohbetteki etiketlerin karşılığı bilinmez; yeni numaralar onlarla çakışmayacak yerden başlar. */
export function vaultAfter(texts: string[], hasDocuments: boolean): Vault {
  const vault = emptyVault();
  for (const tag of tagsIn(texts.join('\n'))) {
    const at = tag.lastIndexOf('-');
    const kind = tag.slice(1, at) as Kind;
    vault.last[kind] = Math.max(vault.last[kind], Number(tag.slice(at + 1, -1)));
  }
  // Kayıtlı belgenin içindeki etiketler ekranda görünmez; araya pay bırakılır.
  if (hasDocuments) for (const kind of kinds) vault.last[kind] = Math.ceil((vault.last[kind] + 1) / 1000) * 1000;
  return vault;
}

export const lower = (text: string) => text.toLocaleLowerCase('tr-TR').replaceAll('i̇', 'i');
const compact = (text: string) => lower(text).replace(/[^\p{L}\d]/gu, '');
export const isUpper = (text: string) => text === text.toLocaleUpperCase('tr-TR');
export const companyEnd =
  'A\\.?\\s?Ş\\.?|Anonim Şirketi|Ltd\\.?\\s*Şti\\.?|Limited Şirketi|Limited Ortaklığı|Şti\\.|Kollektif Şirketi|Komandit Şirketi|Holdingi?|Kooperatifi|T\\.?A\\.?Ş\\.?|T\\.?A\\.?O\\.?|Bankası|Derneği|Vakfı|Sendikası';
export const upperPattern = (pattern: string) => pattern.replace(/\\?\p{L}+/gu, (part) => (part[0] === '\\' ? part : part.toLocaleUpperCase('tr-TR')));
const trades = 'Sanayi|San\\.|Ticaret|Tic\\.|Pazarlama|Paz\\.|Dış|Hizmetleri|Hiz\\.|Danışmanlık|Turizm|Tur\\.|İnşaat|İnş\\.|Taahhüt|Taah\\.|Nakliyat|Lojistik|Mühendislik|Müh\\.|Mimarlık|Yatırım|Üretim|İthalat|İth\\.|İhracat|İhr\\.|Gıda|Tekstil|Otomotiv|Oto\\.';
const anyTrade = trades + '|' + upperPattern(trades);
// "ve" yalnız iş kolu sözcüklerini bağlar; "Ahmet Yılmaz ve Kurgu A.Ş." tek ad sayılmaz.
export const companies = new RegExp(
  '(?<![\\p{L}\\[])(?:T\\.[ \\t]?(?:C\\.[ \\t]?)?)?(?:(?:' + anyTrade + '|[\\p{Lu}\\d][\\p{L}\\d&-]*)[ \\t]+(?:(?:ve|VE|&|-)[ \\t]+(?=Kredi|KREDİ|' + anyTrade + '))?){1,8}(?:' + companyEnd + '|' + upperPattern(companyEnd) + ')(?!\\p{L})',
  'gu',
);
export const companyKey = (value: string) => {
  let core = lower(value).replace(/(?:anonim şirketi|limited şirketi|şirketi|ltd\.?|şti\.?|(?<![\p{L}])[at]?\.?a\.?\s?[şo]\.?(?!\p{L})|(?<!\p{L})san(?:ayi)?\.?(?!\p{L})|(?<!\p{L})tic(?:aret)?\.?(?!\p{L})|(?<!\p{L})ve(?!\p{L}))/gu, ' ');
  // "T. İş Bankası", "İş Bankası" ve "Türkiye İş Bankası A.Ş." aynı bankadır.
  if (/bankası/u.test(core)) core = core.replace(/^\s*(?:t\.\s?c\.?|t\.|türkiye(?: cumhuriyeti)?)\s*/u, '');
  return compact(core) || compact(value);
};
// Aynı adı taşıyan anonim ve limited şirket iki ayrı kişidir. Banka yalnız anonim olabilir.
const companyForm = (value: string) => (/bankası/u.test(lower(value)) ? '' : /ltd|limited/u.test(lower(value)) ? '/ltd' : /anonim|a\.?\s?ş\.?$/u.test(lower(value).trim()) ? '/aş' : '');
const marks = /[ıişğçöü]/gu;
/** Büyük/küçük harf, Türkçe harf ve tarama hatası (0/o, 1/l/i, 5/s) farkı gözetmeyen ad karşılaştırması. */
export const nameKey = (value: string) => fold(lower(value)).replace(/['’]/g, '').replace(/\s+/g, ' ').trim().replace(/[l1]/g, 'i').replace(/0/g, 'o').replace(/5/g, 's');
// Geri yerleştirmede en olağan yazım kullanılır: "AHMET YILMAZ", "ahmet yılmaz" veya "0sman" yerine "Ahmet Yılmaz".
const quality = (value: string) => (/\d/.test(value) ? -4 : 0) + (isUpper(value) ? -2 : 0) - value.split(/\s+/).filter((word) => !/^\p{Lu}/u.test(word) && !/-/.test(word)).length * 3 - value.split(/\s+/).filter((word) => word.length > 1 && isUpper(word)).length * 0.5 + Math.min(0.4, (lower(value).match(marks)?.length ?? 0) * 0.1);
function keyOf(kind: Kind, value: string) {
  if (kind === 'TCKN') return value.replace(/\D/g, '');
  if (kind === 'TELEFON') return value.replace(/\D/g, '').slice(-10);
  if (kind === 'KİŞİ') return lower(value).replace(/\s+/g, ' ').trim();
  return kind === 'ŞİRKET' ? companyKey(value) + companyForm(value) : compact(value);
}
export function add(vault: Vault, kind: Kind, value: string, candidates?: string[], mark = ''): { vault: Vault; tag: string } {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (kind === 'KİŞİ' && !candidates && clean.includes(' ')) {
    // "Kurgu Yapı ödeme yapmadı": unvanı belgede geçen şirketin kısa adı kişi sayılmaz.
    const firms = vault.entities.filter((entity) => entity.kind === 'ŞİRKET' && entity.key.split('/')[0] === companyKey(clean));
    if (firms.length === 1) return { vault, tag: firms[0].tag };
  }
  const key = (candidates ? '?' : '') + keyOf(kind, clean) + mark;
  const [core, form] = key.split('/');
  // Türü yazılmamış unvan, aynı adlı tek şirkete bağlanır.
  const same = kind === 'ŞİRKET' ? vault.entities.filter((entity) => entity.kind === kind && entity.key.split('/')[0] === core) : [];
  const old =
    vault.entities.find((entity) => entity.kind === kind && (entity.key === key || (kind === 'KİŞİ' && nameKey(entity.key) === nameKey(key)))) ??
    (same.length === 1 && (!form || !same[0].key.includes('/')) ? same[0] : undefined);
  if (old) {
    const named = kind === 'KİŞİ' || kind === 'ŞİRKET';
    const next = { ...old, key: form && !old.key.includes('/') ? key : old.key, value: named && quality(clean) > quality(old.value) ? clean : old.value };
    if (next.key === old.key && next.value === old.value) return { tag: old.tag, vault };
    return { tag: old.tag, vault: { ...vault, entities: vault.entities.map((entity) => (entity === old ? next : entity)) } };
  }
  const number = vault.last[kind] + 1;
  const tag = '[' + kind + '-' + number + ']';
  return { tag, vault: { entities: [...vault.entities, { tag, kind, key, value: clean, ...(candidates && { candidates }) }], last: { ...vault.last, [kind]: number } } };
}
