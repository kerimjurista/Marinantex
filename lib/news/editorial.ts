import { newsCopy, repeatsHeadline } from './display';
import { splitSentences } from './sentences';
import type { NewsCategory, NewsSeverity } from './types';
const fold = (s: string) =>
  s.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i').replace(/\s+/g, ' ').trim();
const MONTHS = 'ocak|subat|mart|nisan|mayis|haziran|temmuz|agustos|eylul|ekim|kasim|aralik';
const DAYS = 'pazartesi|sali|carsamba|persembe|cuma|cumartesi|pazar';
const TITLE_FILLER = new RegExp(`\\b(${MONTHS}|${DAYS}|pdf|docx?|sayili|sayisi|sayi|tarihi|tarihli|tarih|gunlu|resmi gazete)\\b`, 'g');
const INSTITUTION_ONLY =
  /^(t\.? ?c\.? )?(turkiye buyuk millet meclisi|turkiye barolar birligi|anayasa mahkemesi|rekabet kurumu|kisisel verileri koruma kurumu|sermaye piyasasi kurulu|(danistay|yargitay)( (baskanligi(ndan)?|resmi sitesi))?)$/;
// Kurum adı çıkarıldığında geriye konu anlatan bir başlık kalmalı.
function meaningfulTitle(title: string, sourceName: string) {
  const own = newsCopy(title, '', sourceName).title;
  const t = fold(own);
  return (
    own.length >= 15 &&
    !/^[-–—]/.test(own) &&
    // Taranmış belgeden bozuk okunan başlık: "n 56100 uyarınca yazılı ola^".
    !/[\^~¬|{}\uFFFD]|^\p{Ll}{1,2}\s+\d/u.test(own) &&
    // "i’ ,ySayı: İ2.2.S.Q": boşluktan sonra harfe yapışık virgül, büyük harfe bitişik tek küçük harf, harf-rakam karışımı.
    !/\s[,;]\p{L}|(?<!\p{L})[a-zçğıöşü]\p{Lu}\p{Ll}{2,}|\p{L}\d\.\d\.\p{L}/u.test(own) &&
    t !== fold(sourceName) &&
    !INSTITUTION_ONLY.test(t) &&
    /[a-z]{3,}/.test(t.replace(TITLE_FILLER, ''))
  );
}
type Candidate = { title: string; sourceName: string; summary: string; detailText?: string; link: string };
export function suitable(item: Candidate) {
  const t = fold(item.title),
    full = fold([t, item.summary, item.detailText].join(' '));
  if (
    !meaningfulTitle(item.title, item.sourceName) ||
    /karar arama|^t\.c\. danistay baskanligi$|^\d+[./-]\d+([./-]\d+)?\s*(\(pdf\))?(\s*[-–—].*)?$/.test(t)
  )
    return false;
  if (
    /kamulastirma|malik(?:ler)?(?:in)? (?:listesi|adi|ad soyad|isimleri)|tasinmaz maliki|tapu ilani|il[aâ]nen tebligat|icradan satilik|\b\d{11}\b/.test(
      full,
    ) ||
    // KVKK duyurusu numaranın kendisini değil, sızan veri türünü yazar.
    (/kimlik numarasi/.test(full) && !/^https:\/\/(www\.)?kvkk\.gov\.tr\//i.test(item.link))
  )
    return false;
  if (
    /taksi.*(cihaz|onayli)|sarj hizmet.*istatistik|\bvap\b.*basvuru|suriye.*anayasa mahkemesi|pankartli mesaj/.test(t)
  )
    return false;
  if (/سانا|\bsana\b/.test(fold(item.sourceName))) return false;
  return true;
}
export function directArticle(item: Candidate) {
  try {
    const url = new URL(item.link),
      host = url.hostname.replace(/\.$/, '').toLowerCase();
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      url.pathname !== '/' &&
      !/(^|\.)google\.(com|com\.tr)$/.test(host) &&
      !/(^|\.)sana\.sy$/.test(host) &&
      (!/resmi gazete/.test(fold(item.sourceName)) || /(^|\.)resmigazete\.gov\.tr$/.test(host))
    );
  } catch {
    return false;
  }
}
// Kategori metinden tahmin edilmez, yayımlayan kurumdan türetilir. "Sektorel" ekranda "Genel" görünür.
export function sourceCategory(link: string, title: string): NewsCategory {
  let host = '';
  try {
    host = new URL(link).hostname.toLowerCase();
  } catch {}
  if (/(^|\.)resmigazete\.gov\.tr$/.test(host)) return 'Mevzuat';
  // Mahkeme sitelerindeki staj, tören gibi kayıtlar içtihat değildir.
  if (/(^|\.)(yargitay|danistay|anayasa)\.gov\.tr$/.test(host))
    return /karar|ictihat|ihlal|iptal/.test(fold(title)) ? 'Ictihat' : 'Duyuru';
  if (/(^|\.)((kvkk|rekabet|spk|tbmm)\.gov|(bddk|barobirlik)\.org)\.tr$/.test(host)) return 'Duyuru';
  return 'Sektorel';
}
export function headlineSeverity(title: string, severity: NewsSeverity): NewsSeverity {
  const t = fold(title);
  if (/barosu|barolar birligi/.test(t) && !/mahkeme|yargitay|danistay|\baym\b/.test(t)) return 'bilgi';
  if (/(\baym\b|anayasa mahkemesi|danistay|yargitay|mahkeme)/.test(t) && /karar|ictihat|ihlal|iptal etti/.test(t)) return 'orta';
  return severity;
}

const UPPER = "\\p{Lu}[\\p{Lu}'’-]+";
const TITLE = "\\p{Lu}\\p{Ll}[\\p{L}'’-]*";
const SEPARATOR = '\\s*(?:[,;]|\\s(?:ve|ile)\\s)\\s*';
const nameList = (name: string, atLeast: number) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${name}(?:${SEPARATOR}${name}){${atLeast - 1},}(?![\\p{L}])`, 'gu');
const NAME_LISTS = [
  nameList(`(?:${TITLE}\\s+){1,3}${UPPER}`, 2), // Ahmet YILMAZ, Ayşe DEMİR
  nameList(`${UPPER}(?:\\s+${UPPER}){1,3}`, 2), // AHMET YILMAZ, AYŞE DEMİR
  nameList(`${TITLE}(?:\\s+${TITLE}){1,2}`, 3), // Ahmet Yılmaz, Ayşe Demir ve Can Kaya
];
const NOT_A_PERSON =
  /bakan|kurum|kurul|mahkeme|baskan|mudur|belediye|universite|fakulte|dernek|vakif|birlig|baro|banka|holding|sirket|anonim|limited|sanayi|ticaret|kanun|yonetmelik|teblig|karar|daire|meclis|turkiye|cumhuriyet|genel|hukuk|ceza|komisyon|gazete|rehber|duyuru|sozlesme|dava|vergi|sigorta|piyasa|hizmet|veri|madde|yargi|istinaf|temyiz|ilce|mahalle|avukat|savci|hakim|noter|icra|idare|proje|program|sistem|koruma|calisma/;
// Resmî ilanlardaki kişi adı listeleri özete taşınmaz; kurum adları olduğu gibi kalır.
export function maskNames(text: string) {
  return NAME_LISTS.reduce(
    // Tırnakla başlayan dizi kişi listesi değil, eser veya etkinlik adıdır.
    (value, pattern) => value.replace(pattern, (list, at: number, whole: string) =>
      NOT_A_PERSON.test(fold(list)) || /["“„«‘]/.test(whole[at - 1] ?? '') ? list : '[isimler gizlendi]'),
    text,
  );
}
export function distinctDetail(title: string, summary: string, detail: string, source = '') {
  if (repeatsHeadline(detail, title, source)) return '';
  const seen = [title, summary].map(fold);
  return detail
    .split(/\n+/)
    .flatMap(splitSentences)
    .filter((sentence) => {
      const key = fold(sentence).replace(/[.!?…]+$/, '');
      if (
        key.length < 25 ||
        repeatsHeadline(sentence, title, source) ||
        /kategorisinde siniflandirildi|^kaynak kurum|onem seviyesi|kaynak .*olarak belirtiliyor|ayrintilar icin|one cikan etiketler|ilgili calisma alanlari/.test(
          key,
        ) ||
        seen.some((x) => x.includes(key) || key.includes(x))
      )
        return false;
      seen.push(key);
      return true;
    })
    .join(' ')
    .trim();
}
