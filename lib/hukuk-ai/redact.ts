import { injection } from './guard';
import { blocked, nameRanges, riskPatterns, sanitize, sensitive } from './context';
import { redactDocument } from './local-tools';

// Büyük harfli hukuk terimleri kişi adı sanılıp silinirse belgenin türü ve mercii kaybolur.
// Yalnız bu terimler korunur; aynı dizideki diğer her sözcük yine [KİŞİ] olur.
const terms =
  /(?<!\p{L})(?:(?:ödeme|icra|tahliye) emr\p{L}*|icra (?:hukuk |ceza )?(?:müdürlü|daire|mahkeme)\p{L}*|(?:asliye|sulh|ağır)(?: hukuk| ceza| ticaret)?(?: mahkeme\p{L}*| h[âa]kimli\p{L}*)|(?:iş|aile|idare|vergi|tüketici|kadastro|bölge adliye) mahkeme\p{L}*|vergi daire\p{L}*|vergi ceza\p{L}*|ihbarname\p{L}*|(?:idari )?para ceza\p{L}*|idari yaptırım\p{L}*|bilirkişi\p{L}*|hakem heyet\p{L}*|ihtiyati (?:haciz|haczi|tedbir)\p{L}*|kambiyo senet\p{L}*|türk lirası|türk borçlar|cumhuriyet (?:baş)?savcılı\p{L}*|davacı\p{L}*|davalı\p{L}*|alacaklı\p{L}*|borçlu\p{L}*|kiracı\p{L}*|kiralayan|vekil\p{L}*|taraf(?:lar)?\p{L}*|konu(?:su)?|delil\p{L}*|açıklama\p{L}*|olaylar|sonuç|netice|istem|talep\p{L}*|ek(?:ler)?|tarih\p{L}*|tebliğ\p{L}*|karar(?:ı|ın)?|dosya|esas|no|numarası|tutar\p{L}*|toplam|bedel\p{L}*|faiz\p{L}*|borç|asıl|alacak|alacağı|takip|takibi|sözleşme\p{L}*|fatura\p{L}*|ek raporu|rapor\p{L}*|mahkeme\p{L}*|dilekçe\p{L}*|itiraz\p{L}*|cevap|dava|davası|hukuki|sebepler\p{L}*|nedenler\p{L}*|tutanak|tutanağı|kira|cezası|kanun\p{L}*|tl)(?!\p{L})/gu;

function keepTerms(text: string) {
  let result = '',
    start = 0;
  for (const { start: from, end } of nameRanges(text)) {
    const chain = text.slice(from, end);
    const lower = chain.toLocaleLowerCase('tr-TR');
    let kept = '',
      at = 0;
    // Satır sonları korunur; her satırdaki tanınmayan sözcükler tek etikete iner.
    const mask = (part: string) => part.replace(/\p{L}+(?:[^\S\n]+\p{L}+)*/gu, '[KİŞİ]');
    if (lower.length === chain.length)
      for (const match of lower.matchAll(terms)) {
        kept += mask(chain.slice(at, match.index)) + (match[0] === 'tl' ? '₺' : match[0]);
        at = match.index + match[0].length;
      }
    // Terim yoksa dizi olduğu gibi redactDocument'a kalır.
    result += text.slice(start, from) + (at ? kept + mask(chain.slice(at)) : chain);
    start = end;
  }
  return result + text.slice(start);
}

// "12.03.2026 48.500,00" gibi yan yana tarih ve tutarlar telefon numarası sanılır.
// Yalnız tam tarih ve binlik ayraçlı tutar dizilerinde araya noktalama konur.
const date = '\\d{1,2}\\.\\d{1,2}\\.\\d{4}';
const amount = '\\d{1,3}(?:\\.\\d{3})+(?![\\d.])';
const runs = new RegExp('(?<![\\d.])(' + date + '|' + amount + ')([ \\t]*-[ \\t]*|[ \\t]+|\\n)(?=(?:' + date + '|' + amount + ')(?!\\d))', 'g');
const separate = (text: string) =>
  text.replace(runs, (_all, value: string, gap: string) => value + (gap.includes('-') ? ' – ' : gap === '\n' ? ',\n' : ', '));

/** Ham metin yalnız bu fonksiyona girer; dönen maskeli metin dışında hiçbir yerde tutulmaz. */
export function prepareDocument(raw: string) {
  return separate(redactDocument(keepTerms(sanitize(raw)))).trim();
}

/** İstekte belgenin adı yer almaz; yalnız bilinen uzantısı gider. */
export function anonymousName(name: string) {
  const ext = /\.(pdf|docx|udf|txt|jpe?g|png)$/i.exec(name.replace(/\.udf\.zip$/i, '.udf'))?.[1].toLowerCase();
  return 'belge.' + (ext || 'txt');
}

export type Risk = { start: number; end: number; kind: 'party' | 'value' };
/** Sunucunun reddedeceği bütün bölümler; önizlemede işaretlenir. */
export function riskRanges(text: string): Risk[] {
  const found: Risk[] = nameRanges(text).map((range) => ({ ...range, kind: 'party' }));
  const lower = riskPatterns.view(text);
  for (const match of lower.matchAll(new RegExp(riskPatterns.words, 'gu'))) {
    const lead = match[0].length - match[0].trimStart().length;
    let end = match.index + match[0].length;
    while (/[\p{L}\d]/u.test(text[end] || '')) end++;
    found.push({ start: match.index + lead, end, kind: /m[üu]vekkil/u.test(match[0]) ? 'party' : 'value' });
  }
  for (const match of text.matchAll(new RegExp(riskPatterns.labelled, 'giu'))) {
    // Etiket kalır, yalnız değeri işaretlenir.
    const start = match.index + match[0].length - 1;
    const rest = /^[^\n,;[]*/.exec(text.slice(start))![0].trimEnd();
    found.push({ start, end: start + Math.max(1, rest.length), kind: 'party' });
  }
  for (const match of text.matchAll(riskPatterns.identifiers)) found.push({ start: match.index, end: match.index + match[0].length, kind: 'value' });
  const merged: Risk[] = [];
  for (const risk of found.sort((a, b) => a.start - b.start || b.end - a.end)) {
    const last = merged.at(-1);
    if (last && risk.start < last.end) last.end = Math.max(last.end, risk.end);
    else merged.push({ ...risk });
  }
  return merged;
}
export function maskRisks(text: string) {
  let result = text;
  for (let i = 0; i < 6; i++) {
    const risks = riskRanges(result);
    if (!risks.length) break;
    for (const { start, end, kind } of risks.reverse())
      result = result.slice(0, start) + (kind === 'party' ? '[KİŞİ]' : '[MASKELENDİ]') + result.slice(end);
  }
  return result;
}

/** Onay düğmesinin ön koşulu: istemcideki sonuç sunucudaki kontrollerle aynıdır. */
export function approvalProblem(text: string): string | null {
  if (!text.trim()) return 'Belgede metin kalmadı.';
  if (text.length > 100000) return 'Metin 100.000 karakteri aşıyor. Gerekmeyen bölümleri silin.';
  if (sanitize(text) !== text || sensitive(text) || blocked(text)) return 'İşaretli bölümlerde kişisel bilgi olabilir. Silin veya maskeleyin.';
  if (injection(text)) return 'Belgede yapay zekâya verilmiş talimat gibi duran bir bölüm var. Gönderilmeden önce bu bölümü silin.';
  return null;
}
