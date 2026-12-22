import { blocked, nameRanges, sanitize, sensitive } from './context';
import { riskRanges } from './redact';
import { isSuffix } from './suffix';
import { kinds, tagPattern, tagsIn, type Kind } from './tags';

/** candidates: kime ait olduğu kesinleşmeyen ad (ortak soyadı, kesmesiz ek). Bağlanmaz, kullanıcıya gösterilir. */
export type Entity = { tag: string; kind: Kind; key: string; value: string; candidates?: string[] };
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

const lower = (text: string) => text.toLocaleLowerCase('tr-TR').replaceAll('i̇', 'i');
const compact = (text: string) => lower(text).replace(/[^\p{L}\d]/gu, '');
const isUpper = (text: string) => text === text.toLocaleUpperCase('tr-TR');
const companyEnd =
  'A\\.?\\s?Ş\\.?|Anonim Şirketi|Ltd\\.?\\s*Şti\\.?|Limited Şirketi|Limited Ortaklığı|Şti\\.|Kollektif Şirketi|Komandit Şirketi|Holdingi?|Kooperatifi|T\\.?A\\.?Ş\\.?|T\\.?A\\.?O\\.?|Bankası|Derneği|Vakfı|Sendikası';
const upperPattern = (pattern: string) => pattern.replace(/\\?\p{L}+/gu, (part) => (part[0] === '\\' ? part : part.toLocaleUpperCase('tr-TR')));
const trades = 'Sanayi|San\\.|Ticaret|Tic\\.|Pazarlama|Paz\\.|Dış|Hizmetleri|Hiz\\.|Danışmanlık|Turizm|Tur\\.|İnşaat|İnş\\.|Taahhüt|Taah\\.|Nakliyat|Lojistik|Mühendislik|Müh\\.|Mimarlık|Yatırım|Üretim|İthalat|İth\\.|İhracat|İhr\\.|Gıda|Tekstil|Otomotiv|Oto\\.';
const anyTrade = trades + '|' + upperPattern(trades);
// "ve" yalnız iş kolu sözcüklerini bağlar; "Ahmet Yılmaz ve Kurgu A.Ş." tek ad sayılmaz.
const companies = new RegExp(
  '(?<![\\p{L}\\[])(?:(?:' + anyTrade + '|[\\p{Lu}\\d][\\p{L}\\d&-]*)[ \\t]+(?:(?:ve|VE|&|-)[ \\t]+(?=' + anyTrade + '))?){1,8}(?:' + companyEnd + '|' + upperPattern(companyEnd) + ')(?!\\p{L})',
  'gu',
);
const companyKey = (value: string) => {
  const core = lower(value).replace(/(?:anonim şirketi|limited şirketi|şirketi|ltd\.?|şti\.?|(?<![\p{L}])[at]?\.?a\.?\s?ş\.?|san(?:ayi)?\.?|tic(?:aret)?\.?|(?<!\p{L})ve(?!\p{L}))/gu, ' ');
  return compact(core) || compact(value);
};
// Aynı adı taşıyan anonim ve limited şirket iki ayrı kişidir.
const companyForm = (value: string) => (/ltd|limited/u.test(lower(value)) ? '/ltd' : /anonim|a\.?\s?ş\.?$/u.test(lower(value).trim()) ? '/aş' : '');
function keyOf(kind: Kind, value: string) {
  if (kind === 'TCKN') return value.replace(/\D/g, '');
  if (kind === 'TELEFON') return value.replace(/\D/g, '').slice(-10);
  if (kind === 'KİŞİ') return lower(value).replace(/\s+/g, ' ').trim();
  return kind === 'ŞİRKET' ? companyKey(value) + companyForm(value) : compact(value);
}
function add(vault: Vault, kind: Kind, value: string, candidates?: string[]): { vault: Vault; tag: string } {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (kind === 'KİŞİ' && !candidates && clean.includes(' ')) {
    // "Kurgu Yapı ödeme yapmadı": unvanı belgede geçen şirketin kısa adı kişi sayılmaz.
    const firms = vault.entities.filter((entity) => entity.kind === 'ŞİRKET' && entity.key.split('/')[0] === companyKey(clean));
    if (firms.length === 1) return { vault, tag: firms[0].tag };
  }
  const key = (candidates ? '?' : '') + keyOf(kind, clean);
  const old = vault.entities.find((entity) => entity.kind === kind && entity.key === key);
  if (old) {
    // Belgede "AHMET YILMAZ" önce geçse de geri yerleştirmede olağan yazım kullanılır.
    const better = isUpper(old.value) && !isUpper(clean) && ['KİŞİ', 'ŞİRKET'].includes(kind);
    return { tag: old.tag, vault: better ? { ...vault, entities: vault.entities.map((entity) => (entity === old ? { ...entity, value: clean } : entity)) } : vault };
  }
  const number = vault.last[kind] + 1;
  const tag = '[' + kind + '-' + number + ']';
  return { tag, vault: { entities: [...vault.entities, { tag, kind, key, value: clean, ...(candidates && { candidates }) }], last: { ...vault.last, [kind]: number } } };
}

const places =
  'adana|adıyaman|afyonkarahisar|afyon|ağrı|aksaray|amasya|ankara|antalya|ardahan|artvin|aydın|balıkesir|bartın|batman|bayburt|bilecik|bingöl|bitlis|bolu|burdur|bursa|çanakkale|çankırı|çorum|denizli|diyarbakır|düzce|edirne|elazığ|erzincan|erzurum|eskişehir|gaziantep|giresun|gümüşhane|hakkari|hatay|ığdır|isparta|istanbul|izmir|kahramanmaraş|karabük|karaman|kars|kastamonu|kayseri|kilis|kırıkkale|kırklareli|kırşehir|kocaeli|konya|kütahya|malatya|manisa|mardin|mersin|muğla|muş|nevşehir|niğde|ordu|osmaniye|rize|sakarya|samsun|şanlıurfa|siirt|sinop|sivas|şırnak|tekirdağ|tokat|trabzon|tunceli|uşak|van|yalova|yozgat|zonguldak|anadolu|avrupa|batı|bakırköy|küçükçekmece|büyükçekmece|gaziosmanpaşa|kadıköy|üsküdar|beşiktaş|beyoğlu|şişli|çankaya|keçiören|karşıyaka|bornova|gebze|tarsus|alanya';
const courts =
  '(?:icra|asliye|sulh|ağır ceza|iş|aile|idare|vergi|tüketici|kadastro|fikri|bölge)(?: (?:hukuk|ceza|ticaret|adliye|idare|ve|sınai|haklar))*(?: (?:mahkeme|h[âa]kimli|müdürlü|daire))\\p{L}*';
const offices =
  '(?:büyükşehir )?belediye(?:si|sine|sinin|sinden|)|valiliği|kaymakamlığı|barosu|adliyesi|(?:il |ilçe )?emniyet müdürlüğü|cumhuriyet (?:baş)?savcılığı|defterdarlığı|ticaret (?:ve sanayi )?odası|ticaret sicili(?: müdürlüğü)?|tapu müdürlüğü|(?:\\d+\\. )?noterliği|bölge müdürlüğü|büyükşehir';
const publicBodies =
  '(?:sosyal güvenlik|gelir idaresi|rekabet|türk patent(?: ve marka)?|bilgi teknolojileri(?: ve iletişim)?|kişisel verileri koruma|sermaye piyasası|bankacılık düzenleme(?: ve denetleme)?|türkiye iş|kamu ihale|kamu denetçiliği|arabuluculuk daire) (?:kurumu|kurulu|başkanlığı)\\p{L}*|adli tıp kurumu\\p{L}*|(?:adalet|içişleri|hazine ve maliye|ticaret|çalışma ve sosyal güvenlik|sağlık|milli eğitim|çevre,? şehircilik(?: ve iklim değişikliği)?|sanayi ve teknoloji|ulaştırma(?: ve altyapı)?|tarım ve orman) bakanlığı\\p{L}*|avrupa insan hakları (?:mahkemesi|sözleşmesi)\\p{L}*|türkiye (?:cumhuriyeti|büyük millet meclisi|barolar birliği)\\p{L}*|(?:tüketici|ilçe tüketici|il tüketici) hakem heyet\\p{L}*';
const statutes =
  '(?:avukatlık|kooperatifler|tebligat|harçlar|noterlik|kat mülkiyeti|tapu|kadastro|çek|bankacılık|sigortacılık|deniz iş|basın(?: iş)?|fikir ve sanat eserleri|sınai mülkiyet|karayolları trafik|sosyal sigortalar ve genel sağlık sigortası|amme alacaklarının tahsil usulü hakkında|arabuluculuk|iş mahkemeleri|iş sağlığı ve güvenliği|imar|belediye|vergi usul|gelir vergisi|kurumlar vergisi|katma değer vergisi|damga vergisi|elektronik ticaret|türk medeni|türk borçlar|türk ceza|türk ticaret) kanun\\p{L}*';
// Ad veya soyadı da olabilen sözcükler (Eylül, Kasım, Özel) listeye alınmaz.
// Bu ifadeler kişi adı değildir. Küçük harfe çevrilir; böylece sunucudaki ad kuralına da takılmaz.
const words =
  '(?:ödeme|icra|tahliye) emr\\p{L}*|vergi ceza\\p{L}*|ihbarname\\p{L}*|(?:idari )?para ceza\\p{L}*|idari yaptırım\\p{L}*|bilirkişi\\p{L}*|hakem heyet\\p{L}*|ihtiyati (?:haciz|haczi|tedbir)\\p{L}*|kambiyo senet\\p{L}*|türk lirası|karşı taraf\\p{L}*|itiraz eden\\p{L}*|vekil eden\\p{L}*|kiraya veren\\p{L}*|davacı\\p{L}*|davalı\\p{L}*|alacaklı\\p{L}*|borçlu\\p{L}*|kiracı\\p{L}*|kiralayan\\p{L}*|şüpheli\\p{L}*|sanık|sanığ\\p{L}*|müşteki\\p{L}*|mağdur\\p{L}*|tanık|tanığ\\p{L}*|işçi\\p{L}*|işveren\\p{L}*|kefil\\p{L}*|keşideci\\p{L}*|lehtar\\p{L}*|muhatap|vekil\\p{L}*|avukat\\p{L}*|sayın|taraf(?:lar)?\\p{L}*|konu(?:su)?|delil\\p{L}*|açıklama\\p{L}*|olay\\p{L}*|sonuç|netice|istem|talep\\p{L}*|ek(?:ler)?|tarih\\p{L}*|tebliğ\\p{L}*|karar(?:ı|ın)?|dosya\\p{L}*|esas|no|numara\\p{L}*|tutar\\p{L}*|toplam|bedel\\p{L}*|faiz\\p{L}*|borç|borcu|asıl|alacak|alacağı|takip|takibi|takibin|sözleşme\\p{L}*|fatura\\p{L}*|ek raporu|rapor\\p{L}*|mahkeme\\p{L}*|dilekçe\\p{L}*|itiraz\\p{L}*|cevap|dava|davası|hukuki|sebep\\p{L}*|neden\\p{L}*|tutanak|tutanağı|kira|cezası|kanun\\p{L}*|madde\\p{L}*|tl|telefon\\p{L}*|tel|gsm|cep|faks|adres\\p{L}*|e-posta|iban|tckn|kimlik|ad|adı|soyad|soyadı|unvan|unvanı|imza|sayfa|ayrıca|ancak|bunun|buna|bu|söz|öte|yandan|sonra|önce|daha|eğer|fakat|çünkü|dolayısıyla|nitekim|zira|her|tüm|bütün|ilgili|bay|bayan|av|dr|prof|doç|uzm|bey(?:e|i|in|den|de|le)?|hanım(?:a|ı|ın|dan|da|la)?|genel müdür\\p{L}*|genel kurul\\p{L}*|(?:genel|özel) hükümler|yönetim kurulu\\p{L}*|teslim|kabul|ödeme|ödemeler|ödenen|hesap|banka|vade|gecikme|temerrüt|ilamsız|ilamlı|haciz|noter|ihtarname|protokol|kat|daire|blok|kapıda|peşin|nakit|havale|adet|birim|fiyat\\p{L}*|kdv|ürün\\p{L}*|hizmet\\p{L}*|mal|sipariş\\p{L}*|irsaliye\\p{L}*|ile|ve|veya|için|göre';
// Soru başlıklarında sık geçen hukuk kavramları.
const concepts =
  'avrupa birliği\\p{L}*|avrupa konseyi\\p{L}*|(?:kıdem|ihbar|manevi|maddi|kötü niyet|kötüniyet|destekten yoksun kalma|işe başlatmama) tazminat\\p{L}*|tazminat\\p{L}*|aile konut\\p{L}*|şerh\\p{L}*|(?:anonim|limited|kollektif|komandit|adi) (?:şirket|ortaklı[kğ])\\p{L}*|şirket\\p{L}*|(?:medeni|ceza|idari|özel|kamu|borçlar|eşya|miras|aile|iş|ticaret|icra|vergi|tüketici|sigorta|anayasa|milletlerarası özel)(?: (?:ve iflas|muhakemesi|yargılama|usul[üu]?|genel))? hukuk\\p{L}*|hukuk\\p{L}*|(?:kasten|taksirle) (?:yaralama|öldürme)\\p{L}*|yaralama\\p{L}*|dolandırıcılı\\p{L}*|hırsızlı\\p{L}*|hakaret\\p{L}*|tehdit\\p{L}*|güveni kötüye kullanma\\p{L}*|suç\\p{L}*|(?:anlaşmalı|çekişmeli) boşanma\\p{L}*|boşanma\\p{L}*|velayet\\p{L}*|(?:iştirak|yoksulluk|tedbir) nafakası\\p{L}*|nafaka\\p{L}*|miras(?:çı|ın|ı)?\\p{L}*|tenkis|vasiyetname\\p{L}*|mal rejimi\\p{L}*|mal paylaşımı\\p{L}*|islah|ıslah|istinaf\\p{L}*|temyiz\\p{L}*|(?:zorunlu |dava şartı )?arabulucu\\p{L}*|uzlaştırma\\p{L}*|uzlaşma\\p{L}*|(?:hak düşürücü|zamanaşımı) süre\\p{L}*|zamanaşımı\\p{L}*|süre(?:si|ler)?\\p{L}*|işe iade\\p{L}*|yıllık izin|izin ücret\\p{L}*|fazla (?:mesai|çalışma)\\p{L}*|haklı (?:neden|fesih)\\p{L}*|geçerli (?:neden|fesih)\\p{L}*|fesih|feshi\\p{L}*|feshedilir|tahliye\\p{L}*|artış\\p{L}*|menfi tespit\\p{L}*|istirdat\\p{L}*|tespit\\p{L}*|tasarrufun iptali\\p{L}*|iptal\\p{L}*|ortaklığın giderilmesi\\p{L}*|kat karşılığı inşaat|(?:satış|eser|vekalet|vekâlet|hizmet|iş|kira) sözleşme\\p{L}*|ayıplı (?:mal|hizmet|ifa)\\p{L}*|cezai şart\\p{L}*|sebepsiz zenginleşme\\p{L}*|haksız (?:fiil|rekabet|fesih)\\p{L}*|görevli|yetkili|yetki\\p{L}*|görev\\p{L}*|usul\\p{L}*|nasıl|nedir|nelerdir|hangi|kimdir|neden|hakkında|kapsamında|uyarınca|başvuru\\p{L}*|bireysel başvuru\\p{L}*|ihtarname\\p{L}*|kişisel veri\\p{L}*';
const known = new RegExp(
  '(?<![\\p{L}\\[-])(?:(?:(?:' + places + ')[ \\t]+)*(?:' + [publicBodies, statutes, courts, offices, concepts, words].join('|') + '))(?![\\p{L}-])',
  'gu',
);
const placeBeforeCourt = new RegExp('(?<!\\p{L})(?:' + places + ')(?:[ \\t]+(?:' + places + '))*(?=[ \\t]+(?:\\d{1,2}\\.[ \\t]*)?(?:' + courts + '|' + offices + '))', 'gu');

const partyLabels =
  'davacı(?:lar)?|davalı(?:lar)?|alacaklı(?:lar)?|borçlu(?:lar)?|kiracı|kiraya veren|kiralayan|şüpheli|sanık|müşteki|mağdur|tanık(?:lar)?|bilirkişi|işçi|işveren|kefil|keşideci|lehtar|muhatap|alıcı|satıcı|itiraz eden|karşı taraf|vekil eden|(?:(?:davacı|davalı|alacaklı|borçlu) )?vekil[iı]?|avukat[ıi]?|ad[ıi]?[ \\t]*soyad[ıi]?|adı|isim|hesap sahibi|imza';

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
const lowerSame = (text: string) => {
  const small = text.toLocaleLowerCase('tr-TR');
  return small.length === text.length ? small : Array.from(text, (letter) => (letter.toLocaleLowerCase('tr-TR').length === letter.length ? letter.toLocaleLowerCase('tr-TR') : letter)).join('');
};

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

export type Masked = { text: string; vault: Vault };

/** Ham metin yalnız bu fonksiyona girer. Çıkan metin etiketlidir, karşılıklar yalnız tablodadır. */
export function maskText(raw: string, start: Vault): Masked {
  let vault = start;
  const tag = (kind: Kind, value: string, candidates?: string[]) => {
    const next = add(vault, kind, value, candidates);
    vault = next.vault;
    return next.tag;
  };
  let text = raw.normalize('NFKC').replace(/[\u200B-\u200F\uFEFF]/g, '').replace(/\r\n?/g, '\n');
  // Sunucu "müvekkil" sözcüğünü reddeder. Eş anlamlısı aynı ekleri alır, taraf sıfatı korunur.
  text = each(text, /(?<!\p{L})m[üu]vekkil/gu, (_m, word) => (isUpper(word) ? 'VEKİL EDEN' : isUpper(word[0]) ? 'Vekil eden' : 'vekil eden'));

  // 1. Numara ve adres gibi biçimi belli bilgiler.
  text = text
    .replace(/(?:IBAN(?:\s*no)?\s*[:=]?\s*)?\b(TR\s?\d{2}(?:[ \t]?\d){10,24})(?!\d)/giu, (_a, value: string) => tag('IBAN', value))
    .replace(/(?:e-?\s?posta|e-?mail)?\s*[:=]?\s*([\p{L}\d._%+-]+@[\p{L}\d.-]+\.\p{L}{2,})/giu, (all: string, value: string) => /^\s*/.exec(all)![0] + tag('E-POSTA', value));
  text = each(text, /doğum (?:tarihi|yeri)[^\n\S]*[:=]?[^\n\S]*[^\n,;]{2,40}/gu, (_m, value) => tag('BİLGİ', value));
  text = each(text, /plaka(?:sı|lı)?[^\S\n]*[:=]?[^\S\n]*\d{2}[^\S\n]?\p{L}{1,3}[^\S\n]?\d{2,5}/gu, (_m, value) => tag('BİLGİ', value));
  text = each(text, /((?:t\.?\s?c\.?\s*)?(?:kimlik (?:no|numarası)|tckn|t\.?c\.? no)\s*[:=]?\s*)(\d(?:[ ]?\d){10})(?!\d)/gu, (_m, value) => (/^\s*T\.?\s?C\.?\s+k/iu.test(value) ? 'T.C. ' : '') + tag('TCKN', value.replace(/^\D+/u, '')));
  text = text
    .replace(/(?<![\d.,/])(?:\+?90[\s.-]*|0[\s.-]*)\(?[2-5]\d{2}\)?[\s.-]*\d{3}[\s.-]*\d{2}[\s.-]*\d{2}(?![\d]|[.,/]\d)/g, (value) => tag('TELEFON', value))
    .replace(/(?<![\d.,/])\(?[2-5]\d{2}\)?[ .-]\d{3}[ .-]\d{2}[ .-]\d{2}(?![\d]|[.,/]\d)/g, (value) => tag('TELEFON', value));
  // Kontrol basamağına bakılmaz: 11 haneli her sayı maskelenir.
  text = text.replace(/(?<!\d)\d{11}(?!\d)/g, (value) => tag('TCKN', value));
  text = each(text, /(?:(?:dosya|esas|takip|karar) no(?:su)?\s*[:=]?\s*)?(?<![\d/])(?:19|20)\d{2}[^\S\n]*\/[^\S\n]*\d+(?![\d/])/gu, (match, value) => {
    // Yargıtay, Danıştay ve bölge mahkemesi kararlarının künyesi kamuya açık atıftır.
    const before = lowerSame(text.slice(Math.max(0, match.index! - 90), match.index!)).split(/\n\s*\n|;/).at(-1)!;
    const after = text.slice(match.index! + match[0].length, match.index! + match[0].length + 6);
    if (/^\s*[EK]\.?/u.test(after) && /yargıtay|danıştay|anayasa mahkemesi|genel kurulu|bölge adliye|hukuk dairesi|ceza dairesi|\d+\.\s*(?:hd|cd)/u.test(before)) return null;
    return (/^(?:esas|takip|karar)/u.exec(match[0]) ? value.slice(0, 5).trimEnd() + ' ' : '') + tag('DOSYA NO', value.replace(/^\D+/u, ''));
  });
  text = each(text, /(?:açık |tebligat )?adres(?:i)?[^\S\n]*[:=][^\S\n]*([^\n[]{3,240})/gu, (match, value) => {
    const address = value.slice(value.search(/[:=]/) + 1).split(/[;]|(?=(?:Telefon|Tel|Gsm|T\.?C\.?|E-?posta|Vergi)\b)/u)[0];
    return tag('ADRES', address) + value.slice(value.indexOf(address) + address.length);
  });
  text = addresses(text, (value) => tag('ADRES', value));
  text = text.replace(/\b[A-Z]\d{7,9}\b/g, (value) => tag('BİLGİ', value));
  text = separate(text);
  // Sunucu 9 ve üzeri rakamı numara sayar. "125.450.000,00 TL" kayıpsız biçimde "125 milyon 450.000,00 TL" yazılır.
  text = text.replace(/(?<![\d.,/])(?:(\d{1,3})\.)?(\d{1,3})\.(\d{3}\.\d{3}(?:,\d{1,2})?)(?=\s*(?:TL|₺|TRY|lira|Türk Lirası|USD|EUR|dolar|euro|avro)(?!\p{L}))/giu, (all: string, billions: string | undefined, millions: string, rest: string) =>
    all.replace(/,.*$/, '').replace(/\D/g, '').length < 9 ? all : (billions ? Number(billions) + ' milyar ' : '') + (Number(millions) ? Number(millions) + ' milyon ' : '') + rest,
  );
  text = text.replace(/(?<![\d.,/])\d(?:[ \t.-]*\d){8,}(?!\d)/g, (value) => tag('BİLGİ', value));

  // 2. Şirketler. "Davacı Kurgu Yapı A.Ş." içinde sıfat dışarıda kalır.
  text = text.replace(companies, (all: string) => {
    const lead = leading(all);
    return lead.toLocaleLowerCase('tr-TR') + tag('ŞİRKET', all.slice(lead.length));
  });

  // 3. Mahkeme, kurum ve kanun adları ad sayılmaz.
  text = each(text, placeBeforeCourt, (_m, value) => (value.includes(' ') ? value.toLocaleLowerCase('tr-TR') : null));

  // 4. Kişiler: önce "Davacı: …" satırları, sonra art arda büyük harfli adlar.
  const persons: string[] = [];
  text = each(text, new RegExp('(?<!\\p{L})(' + partyLabels + ')([^\\S\\n]*[:=][^\\S\\n]*)([^\\n\\[]{2,120})', 'gu'), (match, value) => {
    const cut = match[1].length + match[2].length;
    const label = value.slice(0, match[1].length);
    let rest = value.slice(cut);
    // "Vekil: Av." yazımını sunucu ad sayar; iki nokta yerine çizgi kullanılır.
    const title = /^(?:Av|Avukat|Dr|Prof|Doç|Sayın|Bay|Bayan)\.?[^\S\n]+/iu.exec(rest)?.[0] || '';
    rest = rest.slice(title.length);
    const names = rest.replace(
      /(^|,[^\S\n]*|[^\S\n]+(?:ve|ile|-|–)[^\S\n]+|[^\S\n]*\/[^\S\n]*)(\p{L}[\p{L}.]*(?:[^\S\n]+\p{L}[\p{L}]+){0,4})(?=$|[^\S\n]*[,;/(]|[^\S\n]+(?:ve|ile|-|–)[^\S\n]|[^\S\n]*['’.])/gu,
      (all: string, gap: string, name: string) => {
        const plain = lower(name);
        // Küçük harfli değer yalnız sunucunun ad saydığı etiketlerden sonra maskelenir.
        const small = !/\p{Lu}/u.test(name[0]);
        if (new RegExp('^(?:' + known.source + ')$', 'u').test(plain) || (small && !/(?:davacı|davalı|şüpheli|avukat|vekil|adı|isim)$/u.test(match[1]))) return all;
        const first = leading(name);
        const own = name.slice(first.length);
        if (!own) return all;
        const found = tag('KİŞİ', own);
        persons.push(found);
        return gap + first.toLocaleLowerCase('tr-TR') + found;
      },
    );
    if (names === rest && !title) return null;
    const colon = title && /^\p{L}/u.test(title) ? ' – ' : value.slice(match[1].length, cut);
    return label + colon + title + names;
  });
  text = knownPersons(text, vault, tag);
  text = chains(text, vault, tag);
  text = knownPersons(text, vault, tag);
  text = singles(text, vault, tag);
  return { text: text.trim(), vault };
}

/** Ad dizisinin başındaki taraf sıfatı veya genel sözcükler. */
function leading(name: string) {
  let end = 0;
  for (const match of lowerSame(name).matchAll(known)) {
    if (name.slice(end, match.index).trim()) break;
    end = match.index! + match[0].length;
  }
  return name.slice(0, end + (/^\s*/.exec(name.slice(end))![0].length || 0));
}

function addresses(text: string, tag: (value: string) => string) {
  const word = '[\\p{Lu}\\d][\\p{L}\\d]*';
  const road = '(?:Mah(?:allesi|\\.)?|MAH(?:ALLESİ|\\.)?|Cad(?:desi|\\.)|CAD(?:DESİ|\\.)|Sok(?:ağı|ak|\\.)|SOK(?:AĞI|AK|\\.)|Bulvarı|BULVARI|Blv\\.|Sitesi|SİTESİ)';
  const stop = '(?!(?:Telefon|Tel|TELEFON|T\\.C|Takip|TAKİP|Vergi|Borçlu|BORÇLU|Alacaklı|ALACAKLI|Davacı|DAVACI|Davalı|DAVALI)\\b)';
  return text.replace(new RegExp('(?<![\\p{L}\\[])((?:' + word + '[ \\t]+){1,4})' + road + '(?!\\p{L})(?:[ \\t,/.:-]*' + stop + '(?:No|NO|Kat|KAT|Daire|DAİRE|Blok|BLOK|K|D|Apt|APT|' + word + ')(?![\\p{L}\\]-])\\.?)*', 'gu'), (all: string, head: string) => {
    let lead = leading(head);
    // "Ayşe Örnek Lale Mah." içindeki ad adrese katılmaz; ad kuralına bırakılır.
    const own = head.slice(lead.length).trimEnd().split(/[ \t]+/);
    if (own.length > 2) {
      const from = head.lastIndexOf(own.at(-1)!);
      return lead.toLocaleLowerCase('tr-TR') + head.slice(lead.length, from) + addresses(head.slice(from) + all.slice(head.length), tag);
    }
    lead = head.slice(0, lead.length);
    const tail = /[ \t,.:-]*$/.exec(all)![0];
    return lead.toLocaleLowerCase('tr-TR') + tag(all.slice(lead.length, all.length - tail.length)) + tail;
  });
}

type Tagger = (kind: Kind, value: string, candidates?: string[]) => string;
const people = (vault: Vault) => vault.entities.filter((entity) => entity.kind === 'KİŞİ' && !entity.candidates);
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

/** Bilinen ad soyadın diğer geçişleri; büyük harfli, küçük harfli ve kesmesiz ekli yazımlar dahil. */
function knownPersons(text: string, vault: Vault, tag: Tagger) {
  const list = people(vault).filter((entity) => entity.key.includes(' ')).sort((a, b) => b.key.length - a.key.length);
  if (!list.length) return text;
  const byKey = new Map(list.map((entity) => [entity.key, entity]));
  const pattern = new RegExp('(?<!\\p{L})(' + list.map((entity) => quote(entity.key).replace(/ /g, '[ \\t]+')).join('|') + ')(\\p{L}{1,5})?(?!\\p{L})', 'gu');
  return outside(text, (part) =>
    each(part, pattern, (match, original) => {
      const suffix = match[2] || '';
      if (suffix && !isSuffix(suffix)) return null;
      const entity = byKey.get(match[1].replace(/\s+/g, ' '));
      if (!entity) return null;
      return suffix ? tag('KİŞİ', original, [entity.tag]) : tag('KİŞİ', original);
    }),
  );
}

/** Sunucudaki ad kuralının yakaladığı diziler: genel ifadeler küçük harfe iner, kalan sözcükler kişi sayılır. */
function chains(text: string, vault: Vault, tag: Tagger) {
  type Part = { text: string; name: boolean };
  const parts: Part[] = [];
  let at = 0;
  for (const { start, end } of nameRanges(text)) {
    parts.push({ text: text.slice(at, start), name: false });
    const chain = text.slice(start, end);
    let from = 0;
    const names = (piece: string) => {
      const lines = piece.split(/([^\S\n]*\n\s*)/);
      const single = lines.filter((line, i) => !(i % 2) && line.trim()).every((line) => !line.trim().includes(' '));
      // Alt alta tek tek yazılmış ad ve soyad aynı kişidir.
      if (single && piece.trim().split(/\s+/).length === 2) lines.splice(0, lines.length, piece);
      for (const line of lines) {
        const [, before, name, after] = /^(\s*)([\s\S]*?)(\s*)$/.exec(line)!;
        parts.push({ text: before, name: false }, { text: name, name: !!name }, { text: after, name: false });
      }
    };
    for (const match of lowerSame(chain).matchAll(known)) {
      names(chain.slice(from, match.index));
      parts.push({ text: match[0] === 'tl' ? '₺' : match[0], name: false });
      from = match.index! + match[0].length;
    }
    names(chain.slice(from));
    at = end;
  }
  parts.push({ text: text.slice(at), name: false });
  const keys = new Map(people(vault).map((entity) => [entity.key, entity.tag]));
  const waiting = parts.filter((part) => part.name && part.text.split(/\s+/).length > 1).map((part) => lower(part.text).replace(/\s+/g, ' '));
  const stem = (key: string) => {
    for (let cut = key.length - 1; cut > key.lastIndexOf(' ') + 2; cut--) if (isSuffix(key.slice(cut)) && (keys.has(key.slice(0, cut)) || waiting.includes(key.slice(0, cut)))) return key.slice(0, cut);
    return '';
  };
  // Tam adlar önce numaralanır; tek sözcükler singles() içinde onlara bağlanabilir.
  return parts
    .map((part) => {
      if (!part.name) return part.text;
      const count = part.text.split(/\s+/).length;
      if (count > 1) {
        const key = lower(part.text).replace(/\s+/g, ' ');
        const base = stem(key);
        if (base) return tag('KİŞİ', part.text, [keys.get(base) || tag('KİŞİ', part.text.slice(0, base.length))]);
        const found = tag(count > 4 ? 'BİLGİ' : 'KİŞİ', part.text);
        keys.set(key, found);
        return found;
      }
      return '\uE001' + part.text + '\uE002';
    })
    .join('');
}

/** Tek başına geçen ad veya soyad. Tek kişiye uyuyorsa ona, birden çok kişiye uyuyorsa ayrı bir etikete bağlanır. */
function singles(text: string, vault: Vault, tag: Tagger) {
  const parts = new Map<string, Entity[]>();
  for (const entity of people(vault)) {
    const names = entity.key.split(' ');
    for (const name of new Set(names)) if (name.length > 2) parts.set(name, [...(parts.get(name) || []), entity]);
  }
  return outside(text, (part) =>
    part.replace(/(?<![\p{L}\d@.])(\uE001)?((\p{Lu})\.[ \t]?)?(\p{Lu}\p{L}+)(\uE002)?/gu, (all: string, marked = '', initial = '', letter = '', word: string) => {
      let key = lower(word),
        suffix = '';
      if (!parts.has(key))
        for (let cut = key.length - 1; cut > 2 && !suffix; cut--)
          if (parts.has(key.slice(0, cut)) && isSuffix(key.slice(cut))) {
            suffix = word.slice(cut);
            key = key.slice(0, cut);
          }
      let found = parts.get(key) || [];
      if (initial && found.length) found = found.filter((entity) => entity.key.startsWith(lower(letter)) && entity.key.split(' ')[0] !== key);
      if (found.length === 1 && !suffix) return found[0].tag;
      const candidates = (found.length ? found : parts.get(key) || []).map((entity) => entity.tag);
      if (candidates.length) return tag('KİŞİ', initial + word, candidates);
      return marked ? initial + tag('KİŞİ', word) : all;
    }),
  ).replace(/[\uE001\uE002]/g, '');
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
  let { text: result, vault } = maskText(text, start);
  for (let round = 0; round < 6; round++) {
    const risks = riskRanges(result);
    if (!risks.length) break;
    for (const { start: from, end, kind } of risks.reverse()) {
      const next = add(vault, kind === 'party' ? 'KİŞİ' : 'BİLGİ', result.slice(from, end));
      vault = next.vault;
      result = result.slice(0, from) + next.tag + result.slice(end);
    }
  }
  return { text: result, vault };
}
