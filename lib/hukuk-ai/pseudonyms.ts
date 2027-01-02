import { maskAddresses } from './addresses';
import { blocked, sanitize, sensitive, withoutAmounts } from './context';
import { fold, inflected, lowerSame } from './names';
import { maskPersons } from './persons';
import { leading, placeBeforeCourt } from './phrases';
import { riskRanges } from './redact';
import { opposes, lineRoles, rolesByTag, roleUses, roleWords } from './roles';
import { kinds, tagPattern, tagsIn, type Kind } from './tags';
import { add, companies, companyEnd, companyKey, isUpper, lower, type Vault } from './vault';
export { emptyVault, vaultAfter, type Entity, type Vault } from './vault';

/** Türkçe büyük/küçük harf farkı gözetmeden, uzunluğu bozmadan arar. */
function each(text: string, pattern: RegExp, write: (match: RegExpMatchArray, original: string) => string | null) {
  const view = lowerSame(text);
  let result = '',
    at = 0;
  for (const match of view.matchAll(pattern)) {
    const from = match.index!,
      to = from + match[0].length;
    const next = write(match, text.slice(from, to));
    if (next === null) continue;
    result += text.slice(at, from) + next;
    at = to;
  }
  return result + text.slice(at);
}

// Yan yana duran tarih ve tutarlar sunucuda tek uzun numara sayılır; araya noktalama konur.
const wholeDate = /^\d{1,2}[./]\d{1,2}[./]\d{4}[.,]?$/;
const wholeAmount = /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$|^\d+,\d{2}$/;
function separate(text: string) {
  return text.replace(/(?<=\d)([ \t]*-[ \t]*|[ \t]*\n\s*|[ \t]+)(?=\d)/g, (gap, _all, at: number) => {
    const left = /[\d.,/]+$/.exec(text.slice(Math.max(0, at - 24), at))?.[0] || '';
    const right = /^[\d.,/]+/.exec(text.slice(at + gap.length, at + gap.length + 24))?.[0] || '';
    const plain = wholeDate.test(left) || wholeDate.test(right) || wholeAmount.test(left) || wholeAmount.test(right) || (gap.includes('\n') && left.length < 5 && right.length < 5);
    if (!plain) return gap;
    return gap.includes('\n') ? ',\n' : gap.includes('-') ? ' – ' : ', ';
  });
}

/** suspects: maskelenmeyen, ad olabilecek sözcükler; onay ekranında gösterilir. */
export type Masked = { text: string; vault: Vault; suspects?: string[] };

/** Ham metin yalnız bu fonksiyona girer. Çıkan metin etiketlidir, karşılıklar yalnız tablodadır. */
export function maskText(raw: string, start: Vault): Masked {
  let vault = start;
  const tag = (kind: Kind, value: string, candidates?: string[]) => {
    const next = add(vault, kind, value, candidates);
    vault = next.vault;
    return next.tag;
  };
  let text = raw.normalize('NFKC').replace(/[\u200B-\u200F\uFEFF]/g, '').replace(/\r\n?/g, '\n');
  // Maskelenen metinde "müvekkil" yerine aynı ekleri alan eş anlamlısı yazılır: sunucu, müvekkilin yanında ad olabilecek her sözcüğü reddeder.
  text = each(text, /(?<!\p{L})m[üu]vekkil/gu, (_m, word) => (isUpper(word) ? 'VEKİL EDEN' : isUpper(word[0]) ? 'Vekil eden' : 'vekil eden'));

  // 1. Numara ve adres gibi biçimi belli bilgiler.
  text = text
    .replace(/(?:IBAN(?:\s*no)?\s*[:=]?\s*)?\b(TR\s?[\dO]{2}(?:[ \t]?[\dO]){10,24})(?![\dO])/giu, (_a, value: string) => tag('IBAN', value))
    .replace(/((?<!\p{L})(?:e-?\s?posta|e-?mail)(?:[^\S\n]*adresi)?\s*[:=]?\s*)?([\p{L}\d._%+-]+@[\p{L}\d.-]+\.\p{L}{2,})/giu, (_all, _label, value: string) => tag('E-POSTA', value));
  text = each(text, /doğum (?:tarihi|yeri)(?:(?: ve (?:tarihi|yeri|yılı))?[^\n\S]*(?:[:=][^\n\S]*[^\n,;]{2,40}(?:,[^\n\S]*\d[\d./]{3,10})?|\d[\d./]{3,9}\d)|(?<=yeri)[^\n\S]+(?!ve )\p{L}+(?:[^\n\S]*\d[\d./]{3,9}\d)?)/gu, (_m, value) => tag('BİLGİ', value));
  text = each(text, /plaka(?:sı|lı)?[^\S\n]*[:=]?[^\S\n]*\d{2}[^\S\n]?\p{L}{1,3}[^\S\n]?\d{2,5}/gu, (_m, value) => tag('BİLGİ', value));
  // Ehliyet, poliçe, abone ve sicil numaraları; sözcük kalır, numara maskelenir.
  text = each(text, /((?<!\p{L})(?:ehliyet|sürücü belgesi|poliçe|abone(?:lik)?|sicil|tesisat)(?:i|si|nin|in|ın)?[^\S\n]*(?:(?:seri|belge)[^\S\n]*)?(?:no|nosu|numara(?:sı)?)?[^\S\n]*[.:=]{0,2}[^\S\n]*)((?:\p{L}{1,4}[-/ ]?)?\d(?:[\d./-]*\d)?(?:[-/]\p{L}{1,3})?)(?![\p{L}\d])/gu, (match, value) => {
    if (!/no|numara|[:=]/u.test(match[1]) || match[2].replace(/\D/g, '').length < 3 || /^\d{1,2}[./]\d{1,2}[./]\d{4}$/.test(match[2])) return null;
    return value.slice(0, match[1].length) + tag('BİLGİ', value.slice(match[1].length));
  });
  text = each(text, /((?:t\.?\s?c\.?\s*)?(?:kimlik (?:no|numarası)|tckn|t\.?c\.? no)\s*[:=]?\s*)(\d(?:[ ]?\d){10})(?!\d)/gu, (_m, value) => (/^\s*T\.?\s?C\.?\s+k/iu.test(value) ? 'T.C. ' : '') + tag('TCKN', value.replace(/^\D+/u, '')));
  text = text
    .replace(/(?<![\d.,/])(?:\+?90[\s.-]*|0[\s.-]*)\(?[2-5]\d{2}\)?[\s.-]*\d{3}[\s.-]*\d{2}[\s.-]*\d{2}(?![\d]|[.,/]\d)/g, (value) => tag('TELEFON', value))
    .replace(/(?<![\d.,/])\(?[2-5]\d{2}\)?[ .-]\d{3}[ .-]\d{2}[ .-]\d{2}(?![\d]|[.,/]\d)/g, (value) => tag('TELEFON', value));
  // Kontrol basamağına bakılmaz: 11 haneli her sayı maskelenir. Taramada O ve l harfine dönen rakamlar da sayılır.
  text = text.replace(/(?<![\p{L}\d])(?=(?:\D?\d){8})[\dOoIıl]{11}(?![\p{L}\d])/gu, (value) => tag('TCKN', value.replace(/[Oo]/g, '0').replace(/[Iıl]/g, '1')));
  text = text.replace(/(?<!\d)\d{11}(?!\d)/g, (value) => tag('TCKN', value));
  text = each(text, /(?:(?:dosya|esas|takip|karar) no(?:su)?\s*[:=]?\s*)?(?<![\d/])(?:19|20)\d{2}[^\S\n]*\/[^\S\n]*\d+(?![\d/])/gu, (match, value) => {
    // Yargıtay, Danıştay ve bölge mahkemesi kararlarının künyesi kamuya açık atıftır.
    const before = lowerSame(text.slice(Math.max(0, match.index! - 90), match.index!)).split(/\n\s*\n|;/).at(-1)!;
    const after = text.slice(match.index! + match[0].length, match.index! + match[0].length + 6);
    if (/^\s*[EK]\.?/u.test(after) && /yargıtay|danıştay|anayasa mahkemesi|genel kurulu|bölge adliye|hukuk dairesi|ceza dairesi|\d+\.\s*(?:hd|cd)/u.test(before)) return null;
    return (/^(?:esas|takip|karar)/u.exec(match[0]) ? value.slice(0, 5).trimEnd() + ' ' : '') + tag('DOSYA NO', value.replace(/^\D+/u, ''));
  });
  text = maskAddresses(text, (value) => tag('ADRES', value));
  // "Pasaport: U12345678": sözcük sunucuda reddedilir ve yanındaki ada yapışır; numarayla birlikte maskelenir.
  text = each(text, /(?:pasaport(?:u|un)?(?:[^\S\n]*(?:no|numarası|seri))?[^\S\n]*[:=]?[^\S\n]*)?(?<![\p{L}\d])[a-z]\d{7,9}(?![\p{L}\d])/gu, (_m, value) => tag('BİLGİ', value.replace(/^[\s\S]*?(?=\p{L}\d+$)/u, '')));
  text = separate(text);
  // TL tutarı aslı gibi kalır. Sunucu diğer para birimlerindeki 9 ve üzeri rakamı numara sayar; onlar "125 milyon 450.000 USD" yazılır.
  text = text.replace(/(?<=(?<![\d.,])\d{1,3}(?:\.\d{3}){2,3}(?:,\d{1,2})?[ \t]?)tl(?![\p{L}\d])/giu, 'TL');
  text = text.replace(/(?<![\d.,/])(?:(\d{1,3})\.)?(\d{1,3})\.(\d{3}\.\d{3}(?:,\d{1,2})?)(?=\s*(?:TRY|lira|Türk Lirası|USD|EUR|dolar|euro|avro)(?!\p{L}))/giu, (all: string, billions: string | undefined, millions: string, rest: string) =>
    all.replace(/,.*$/, '').replace(/\D/g, '').length < 9 ? all : (billions ? Number(billions) + ' milyar ' : '') + (Number(millions) ? Number(millions) + ' milyon ' : '') + rest,
  );
  const amounts = withoutAmounts(text);
  let digits = '',
    from = 0;
  for (const match of amounts.matchAll(/(?<![\d.,/])\d(?:[ \t.-]*\d){8,}(?!\d)/g)) {
    digits += text.slice(from, match.index) + tag('BİLGİ', match[0]);
    from = match.index + match[0].length;
  }
  text = digits + text.slice(from);

  // 2. Şirketler. "Davacı Kurgu Yapı A.Ş." içinde sıfat dışarıda kalır.
  text = text.replace(companies, (all: string) => {
    let lead = all.slice(0, partyEnd(all));
    if (lead.trim() && leading(lead) !== lead) return lead + firmNames(all.slice(lead.length), vault, tag);
    lead = leading(all);
    // "Ödemenin Halk Bankası hesabına": çekimli genel sözcük unvana katılmaz.
    for (let word; (word = /^(\p{L}+)[ \t]+(?=\S+[ \t])/u.exec(all.slice(lead.length))) && inflected(fold(word[1])); ) lead += word[0];
    return lead + tag('ŞİRKET', all.slice(lead.length));
  });

  text = firmNames(text, vault, tag);

  // 3. Mahkeme, kurum ve kanun adları ad sayılmaz. Yalnız arama metni değişir, yazım korunur.
  const view = each(text, placeBeforeCourt, (_m, value) => (value.includes(' ') ? lowerSame(value) : null));

  // 4. Kişiler.
  const people = maskPersons(view, vault, text);
  // Sunucu "soyad" sözcüğünü reddeder; ad maskelendiyse etiketin kısa biçimi yeterlidir.
  people.text = people.text.replace(/((?<!\p{L})ad[ıi]?)[^\S\n]*(?:ve|\/|,)?[^\S\n]*soyad[ıi]?(?=(?:[^\S\n]*(?:ve|\/|,)?[^\S\n]*adresi)?[^\S\n]*[:=–-]?[^\S\n]*(?:av\.[^\S\n]*)?\[KİŞİ-)/giu, '$1');
  // "Vekil: Av." yazımını sunucu ad sayar; iki nokta yerine çizgi kullanılır.
  people.text = each(people.text, /(?<!\p{L})((?:davacı|davalı|şüpheli|avukat|vekil|adı|isim)[^\S\n]*)[:=](?=[^\S\n]*(?:av|avukat|dr|prof|doç|sayın|bay|bayan)(?!\p{L}))/gu, (match, value) => value.slice(0, match[1].length).trimEnd() + ' –');
  return { text: people.text.trim(), vault: people.vault, suspects: people.suspects };
}

type Tagger = (kind: Kind, value: string, candidates?: string[]) => string;
const outside = (text: string, write: (part: string, at: number) => string) => {
  let at = 0;
  return text
    .split(new RegExp('(' + tagPattern + ')', 'g'))
    .map((part, i) => {
      const result = i % 2 ? part : write(part, at);
      at += part.length;
      return result;
    })
    .join('');
};
const quote = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Unvandan önce kalan taraf: "işçi mehmet öz ve işveren Kurgu Ltd. Şti." içinde yalnız "Kurgu Ltd. Şti." unvandır. */
function partyEnd(value: string) {
  let end = 0;
  for (const match of fold(value).matchAll(new RegExp('(?<!\\p{L})(?:' + roleWords + '|ile|ve(?![ \\t]+(?:kredi|tic|san|paz|hiz|dan|tur|ins|taah|nak|loj|muh|mim|yat|ure|ith|ihr|gida|tek|oto|dis)))[ \\t:]+', 'gu'))) end = match.index + match[0].length;
  return end;
}
/** Küçük harfli unvanlar ve unvanı bilinen şirketin kısa adı: "Akça Enerji'nin alacağı". */
function firmNames(text: string, vault: Vault, tag: Tagger) {
  text = outside(text, (part) =>
    each(part, /(?<![\p{L}\d])(?:[\p{L}\d&-]+\.?[ \t]+){1,6}(?:ltd\.?[ \t]*şti\.?|a\.ş\.?|anonim şirketi|limited şirketi|bankası)(?!\p{L})/gu, (_m, value) => {
      let lead = value.slice(0, partyEnd(value));
      lead += leading(value.slice(lead.length));
      const own = value.slice(lead.length);
      // Yalnız tür yazan ifade ("anonim şirketi") unvan değildir.
      if (!own || !companyKey(own).replace(/^(?:bir|bu|o|banka|bankası)$/u, '') || /^(?:ltd|a\.ş|anonim|limited|bankası)/u.test(lower(own))) return null;
      return lead + tag('ŞİRKET', own);
    }),
  );
  for (const entity of vault.entities) {
    if (entity.kind !== 'ŞİRKET') continue;
    const words = entity.value.split(/\s+/);
    const end = words.findIndex((word) => /^(?:san\.?|sanayi|tic\.?|ticaret|ltd\.?|limited|şti\.?|anonim|a\.ş\.?|aş|t\.?a\.?ş\.?)$/u.test(lower(word)));
    const core = words.slice(0, end < 0 ? words.length : end);
    if (core.length < 2) continue;
    text = outside(text, (part) => each(part, new RegExp('(?<![\\p{L}\\d])' + core.map((word) => quote(lower(word))).join('[ \\t]+') + '(?![\\p{L}\\d])', 'gu'), () => entity.tag));
  }
  return text;
}

/** Aynı etiketin zıt sıfatlarla geçtiği yerler: büyük olasılıkla iki kişi birleşmiştir. */
export function roleConflicts(text: string, vault?: Vault): { tag: string; roles: [string, string] }[] {
  const found: { tag: string; roles: [string, string] }[] = [];
  const uses = rolesByTag(text);
  for (const { tag, roles } of lineRoles(text)) for (const role of roles) uses.set(tag, (uses.get(tag) ?? new Set()).add(role));
  // Belgede davalı olan kişi sonraki soruda davacı diye geçerse de sorulur.
  for (const entity of vault?.entities ?? []) if (uses.has(entity.tag)) for (const role of entity.roles ?? []) uses.get(entity.tag)!.add(role);
  for (const [tag, roles] of uses) {
    if (vault?.entities.some((entity) => entity.tag === tag && entity.same)) continue;
    const list = [...roles];
    for (const [i, a] of list.entries()) for (const b of list.slice(i + 1)) if (opposes(a, b)) found.push({ tag, roles: [a, b] });
  }
  return found;
}
/** Kullanıcının "Aynı kişi mi?" sorusuna yanıtı; sonraki metinlerde yeniden sorulmaz. */
export const settleTag = (vault: Vault, tag: string, same: boolean): Vault => ({
  ...vault,
  entities: vault.entities.map((entity) => (entity.tag !== tag ? entity : same ? { ...entity, same } : { ...entity, candidates: undefined })),
});
/** Emin olunamayan sözcüklerin hepsi ad sayılıp maskelenir. */
export function maskSuspects(text: string, vault: Vault, suspects: string[]): Masked {
  for (const word of suspects)
    for (const found of suspectPlaces(text, [word])) ({ text, vault } = maskSelection(text, vault, found.word, 'KİŞİ'));
  return { text, vault };
}
/** Emin olunamayan sözcüklerin metindeki ilk yerleri; büyük/küçük harf yazımları ayrı ayrı. */
export function suspectPlaces(text: string, suspects: string[]) {
  const wanted = new Set(suspects.map((word) => lower(word)));
  const seen = new Set<string>();
  const found: { word: string; start: number; end: number }[] = [];
  outside(text, (part, at) => {
    for (const match of part.matchAll(/[\p{L}\d]+(?:-[\p{L}\d]+)*/gu)) {
      if (!wanted.has(lower(match[0])) || seen.has(match[0])) continue;
      seen.add(match[0]);
      found.push({ word: match[0], start: at + match.index, end: at + match.index + match[0].length });
    }
    return part;
  });
  return found;
}
/** Etiketin verilen sıfatla geçtiği yerler ayrı bir kişiye ayrılır; değer aynı kalır. Sıfatsız geçişlerin kime ait olduğu artık belirsizdir, ayrıca sorulur. */
export function separateTag(text: string, start: Vault, tag: string, role: string): Masked {
  const entity = start.entities.find((item) => item.tag === tag);
  const uses = roleUses(text).filter((use) => use.tag === tag && use.roles.includes(role));
  if (!entity || !uses.length) return { text, vault: start };
  const next = add(start, entity.kind, entity.value, undefined, '|' + role);
  const known = new Set(roleUses(text).map((use) => use.start));
  let bare: ReturnType<typeof add> | undefined;
  let result = '',
    at = 0;
  for (const match of text.matchAll(new RegExp(quote(tag), 'g'))) {
    if (known.has(match.index) && !uses.some((use) => use.start === match.index)) continue;
    if (!known.has(match.index)) bare ??= add(next.vault, entity.kind, entity.value, [tag, next.tag]);
    result += text.slice(at, match.index) + (known.has(match.index) ? next.tag : bare!.tag);
    at = match.index + tag.length;
  }
  text = result + text.slice(at);
  const vault = {
    ...(bare ?? next).vault,
    entities: (bare ?? next).vault.entities.map((item) => (item.tag === next.tag ? { ...item, roles: [role] } : item.tag === tag && item.roles ? { ...item, roles: item.roles.filter((own) => own !== role) } : item)),
  };
  return { text, vault };
}

/** Kullanıcının seçtiği bölüm; metindeki bütün aynı geçişler aynı etiketi alır. */
export function maskSelection(text: string, vault: Vault, value: string, kind: Kind): Masked {
  const clean = value.trim();
  if (!clean || new RegExp(tagPattern).test(clean) || /^[^\p{L}\d]+$/u.test(clean)) return { text, vault };
  const next = add(vault, kind, clean);
  const pattern = new RegExp('(?<![\\p{L}\\d])' + quote(clean).replace(/\s+/g, '\\s+') + '(?![\\p{L}\\d])', 'gu');
  const replaced = outside(text, (part) => part.replace(pattern, next.tag));
  // Sözcüğün bir bölümü seçildiyse yalnız birebir geçiş değişir.
  return { text: replaced === text ? outside(text, (part) => part.split(clean).join(next.tag)) : replaced, vault: next.vault };
}
/** Etiketi kaldırıp genel ifadeyi geri açar. Sunucunun reddedeceği değer açılmaz. */
export function openTag(text: string, vault: Vault, tag: string): { text: string } | { reason: string } {
  const entity = vault.entities.find((item) => item.tag === tag);
  if (!entity) return { reason: 'Bu etiketin karşılığı bilinmiyor.' };
  if (['TCKN', 'IBAN', 'TELEFON', 'E-POSTA'].includes(entity.kind)) return { reason: 'Kimlik, hesap ve iletişim bilgileri geri açılamaz; gönderilmesine izin verilmez.' };
  const { value } = entity;
  const result = text.replaceAll(tag, value);
  // Komşu sözcüklerle birleşince ad dizisi oluşturabilir; bu yüzden sonuç metni de denetlenir.
  const refused = (part: string) => sanitize(part) !== part || sensitive(part) || blocked(part);
  if (refused(value) || (!refused(text) && refused(result)))
    return { reason: '“' + value + '” açılamaz: sunucu bunu kişisel bilgi sayıp reddeder. Kişi veya kurum adıysa etiketli bırakın; genel bir ifadeyse metinde küçük harfle yazın.' };
  return { text: result };
}
/** Belirsiz soyadını kullanıcı bir kişiye bağlar. */
export const linkTag = (text: string, from: string, to: string) => text.replaceAll(from, to);

const labels: Record<Kind, string> = { KİŞİ: 'kişi', ŞİRKET: 'şirket', TCKN: 'TCKN', IBAN: 'IBAN', TELEFON: 'telefon', 'E-POSTA': 'e-posta', ADRES: 'adres', 'DOSYA NO': 'dosya numarası', BİLGİ: 'diğer bilgi' };
export function maskSummary(text: string) {
  const tags = [...tagsIn(text)];
  const parts = kinds
    .map((kind) => [tags.filter((tag) => tag.startsWith('[' + kind + '-')).length, labels[kind]] as const)
    .filter(([count]) => count)
    .map(([count, label]) => count + ' ' + label);
  return parts.length ? parts.join(', ') + ' maskelendi.' : 'Maskelenen bilgi bulunmadı.';
}
/** Seçimin türü için öneri; kullanıcı değiştirebilir. */
export function guessKind(value: string): Kind {
  const text = value.trim();
  if (/^\d{11}$/.test(text)) return 'TCKN';
  if (/^TR\s?\d/i.test(text)) return 'IBAN';
  if (text.includes('@')) return 'E-POSTA';
  if (/^\+?[\d\s()-]{10,17}$/.test(text)) return 'TELEFON';
  if (/^\d{4}\s*\/\s*\d+$/.test(text)) return 'DOSYA NO';
  if (/mahalle|sokak|sokağ|cadde|bulvar/iu.test(text)) return 'ADRES';
  if (new RegExp('(?:' + companyEnd + ')$', 'iu').test(text)) return 'ŞİRKET';
  return /^\p{L}[\p{L}.\s]*$/u.test(text) && text.split(/\s+/).length < 5 ? 'KİŞİ' : 'BİLGİ';
}

/** "Tümünü maskele": kuralların yeniden uygulanması ve sunucunun reddedeceği kalan bölümlerin etiketlenmesi. */
export function maskRest(text: string, start: Vault): Masked {
  const masked = maskText(text, start);
  let { text: result, vault } = masked;
  const { suspects } = masked;
  for (let round = 0; round < 6; round++) {
    const risks = riskRanges(result);
    if (!risks.length) break;
    for (const { start: from, end, kind } of risks.reverse()) {
      const next = add(vault, kind === 'party' ? 'KİŞİ' : 'BİLGİ', result.slice(from, end));
      vault = next.vault;
      result = result.slice(0, from) + next.tag + result.slice(end);
    }
  }
  return { text: result, vault, suspects };
}
