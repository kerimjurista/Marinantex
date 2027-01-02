import type { GazetteIssue, GazetteItem, GazetteKind, GazetteNote } from '@/lib/news/gazette-types';

const ROOT = 'https://www.resmigazete.gov.tr/eskiler';
const FILE = /^(\d{8}(?:M\d{1,2})?)((?:-\d{1,3})+)\.(html?|pdf)$/i;
const EXCERPT = 420;

const lower = (value: string) => value.toLocaleLowerCase('tr-TR');
const squash = (value: string) => value.replace(/[\s\u00a0]+/g, ' ').trim();

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…', acirc: 'â', icirc: 'î', ucirc: 'û', Acirc: 'Â', Icirc: 'Î', Ucirc: 'Û', ccedil: 'ç', Ccedil: 'Ç', ouml: 'ö', Ouml: 'Ö', uuml: 'ü', Uuml: 'Ü', deg: '°', laquo: '«', raquo: '»', shy: '' };
const codePoint = (code: number) => (code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '');
function decodeEntities(value: string) {
  return value.replace(/&(?:#x([\da-f]{1,6})|#(\d{1,7})|([a-z]+));/gi, (whole, hex, dec, name) =>
    hex ? codePoint(parseInt(hex, 16)) : dec ? codePoint(Number(dec)) : (ENTITIES[name] ?? whole));
}
const plain = (html: string) => squash(decodeEntities(html.replace(/<[^>]+>/g, ' ')));
const withoutHidden = (html: string) =>
  html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(style|script|title)\b[\s\S]*?<\/\1>/gi, '');

/** Gazete sayfaları eski Türkçe kodlamayla yayımlanır; utf-8 diye okunursa ş, ğ, ı bozulur. */
export function decodeGazette(bytes: ArrayBuffer | Uint8Array): string {
  const head = new TextDecoder('latin1').decode(bytes.slice(0, 4096));
  return new TextDecoder(/charset\s*=\s*["']?utf-?8/i.test(head) ? 'utf-8' : 'windows-1254').decode(bytes);
}

export function gazetteFolder(date: string) {
  const [year, month] = date.split('-');
  return `${ROOT}/${year}/${month}/`;
}

function kindOf(heading: string, title: string): [GazetteKind, string] {
  const h = lower(heading);
  const t = lower(title);
  if (/üyeliğ|seçme karar|seçim/.test(h) || /üyeliğine.*seçilme/.test(t)) return ['atama', 'Seçim ve atama'];
  if (/anayasa mahkemesi/.test(h)) return ['aym', 'Anayasa Mahkemesi'];
  if (/yargıtay/.test(h)) return ['yargitay', 'Yargıtay'];
  if (/danıştay/.test(h)) return ['danistay', 'Danıştay'];
  if (/atama/.test(h) || /atamalar hakkında|atama kararı/.test(t)) return ['atama', 'Seçim ve atama'];
  if (/kararname/.test(h)) return ['kararname', 'Cumhurbaşkanlığı Kararnamesi'];
  if (/^kanun/.test(h)) return ['kanun', 'Kanun'];
  if (/andlaşma|anlaşma/.test(h)) return ['andlasma', 'Milletlerarası Andlaşma'];
  if (/cumhurbaşkanı karar/.test(h)) return ['cumhurbaskani', 'Cumhurbaşkanı Kararı'];
  if (/yönetmelik/.test(h)) return ['yonetmelik', 'Yönetmelik'];
  if (/genelge/.test(h)) return ['genelge', 'Genelge'];
  if (/tebliğ/.test(h)) return ['teblig', 'Tebliğ'];
  if (/kurul/.test(h)) return ['kurul', 'Kurul Kararı'];
  return ['diger', 'Diğer'];
}

const BASE: Record<GazetteKind, number> = {
  kanun: 100, kararname: 95, aym: 80, yargitay: 78, danistay: 78, genelge: 55, cumhurbaskani: 50,
  yonetmelik: 50, teblig: 45, kurul: 40, diger: 30, andlasma: 15, atama: 10,
};
const PRACTICE = /faiz|asgari ücret|avukat|vekâlet|vekalet|tebligat|istinabe|icra|iflas|konkordato|para ceza|parasal sınır|yeniden değerleme|iş sağlığı|işkol|çalışma|tüketici|kişisel veri|vergi|harç|arabulu|kira|hasta hakları|noter|tapu|sigorta|mahkeme|yargı/;
const NARROW = /üniversitesi|kamulaştır|toplulaştır|riskli alan|enerji nakil|transformatör|siyasi parti mali|ithalat|gözetim uygulan|coğrafi işaret/;

/** Sıralama yalnız tür ve başlıktaki sözcüklere bakar; hukuki önem değerlendirmesi değildir. */
export function gazetteScore(kind: GazetteKind, title: string) {
  const t = lower(title);
  return BASE[kind] + (PRACTICE.test(t) ? 25 : 0) - (NARROW.test(t) ? 30 : 0);
}

function cleanTitle(raw: string, kind: GazetteKind) {
  const title = squash(raw.replace(/^[\s–—-]+/, ''));
  const law = kind === 'kanun' ? /^(\d{4})\s+(.+)$/.exec(title) : null;
  return law ? `${law[2]} (Kanun No: ${law[1]})` : title;
}

/** Gün sayfasındaki başlıkları okur. İlan bölümü alınmaz: kişi adı ve adres içerir. */
export function parseGazetteIssue(html: string, date: string, id: string): GazetteIssue {
  const folder = gazetteFolder(date);
  const items: GazetteItem[] = [];
  const seen = new Map<string, { raw: string; heading: string; file: string }>();
  let heading = '';
  for (const match of withoutHidden(html).matchAll(/<u\b[^>]*>([\s\S]*?)<\/u>|<a\b[^>]*?href\s*=\s*["']?([^"'\s>]+)["']?[^>]*>([\s\S]*?)<\/a>/gi)) {
    if (match[2] === undefined) {
      const text = plain(match[1] ?? '');
      if (!text) continue;
      if (/^il[âa]n/.test(lower(text))) break;
      heading = text;
      continue;
    }
    const link = match[2].replace(/^https?:\/\/www\.resmigazete\.gov\.tr\/eskiler\/\d{4}\/\d{2}\//i, '');
    const file = FILE.exec(link);
    if (!file || file[1]!.toUpperCase() !== id) continue;
    // Başlık bazen aynı dosyaya giden birkaç bağlantıya bölünür.
    const key = (file[1]! + file[2]!).toUpperCase();
    const earlier = seen.get(key);
    if (earlier) earlier.raw += ' ' + plain(match[3] ?? '');
    else seen.set(key, { raw: plain(match[3] ?? ''), heading, file: link });
  }
  for (const [key, entry] of seen) {
    const [kind, label] = kindOf(entry.heading, entry.raw);
    const title = cleanTitle(entry.raw, kind);
    if (!title) continue;
    items.push({ id: key, title, kind, label, url: folder + entry.file, isPdf: /\.pdf$/i.test(entry.file), score: gazetteScore(kind, title) });
  }
  const extra = /M(\d+)$/.exec(id)?.[1];
  return {
    id,
    name: extra ? (extra === '1' ? 'Mükerrer sayı' : `${extra}. mükerrer sayı`) : 'Günlük sayı',
    url: `${folder}${id}.htm`,
    pdfUrl: `${folder}${id}.pdf`,
    pdfBytes: null,
    items,
  };
}

/** Tatil günlerinde site, içinde hiçbir düzenleme bulunmayan boş bir gün sayfası yayımlar. */
export const isEmptyGazette = (html: string, id: string) =>
  /<title>[^<]*resm[îi]\s+gazete/i.test(html) && !new RegExp(`${id}-\\d`, 'i').test(html);

export const gazetteNumber = (html: string) => /(\d{5})\s+(?:mükerrer\s+)?sayılı\s+resm[îi]/i.exec(plain(withoutHidden(html)))?.[1] ?? null;

export function gazetteLines(html: string): string[] {
  return decodeEntities(
    withoutHidden(html).replace(/\r?\n/g, ' ').replace(/<\/(p|tr|h\d|div|li)>|<br\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' '),
  ).split('\n').map(squash).filter(Boolean);
}

function shorten(text: string) {
  if (text.length <= EXCERPT) return text;
  const cut = text.slice(0, EXCERPT);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), EXCERPT - 40)).replace(/[\s,;:]+$/, '') + '…';
}

const CLAUSE = /^MADDE\s+(\d+)\s*[-–—]+\s*(?:\(1\)\s*)?/;

/** Yürürlük maddesi sondadır. Birden çok tarih veya alışılmadık ifade varsa tarih yazılmaz, metne yönlendirilir. */
function effectiveDate(lines: string[]): string | null {
  const index = lines.findLastIndex((line) => CLAUSE.test(line) && /(^|\s)bu\s/i.test(line)
    && (/yürürlüğe girer/.test(line) || /^Bu\s\S+(\s\S+){0,3}[;:]?$/.test(line.replace(CLAUSE, ''))));
  if (index < 0) return null;
  const own = lines[index]!.replace(CLAUSE, '').replace(/\/\s+(?=\d)/g, '/');
  if (!/yürürlüğe girer\.?$/.test(own)) {
    return lines.slice(index, index + 12).some((line) => /yürürlüğe girer/.test(line)) ? 'Farklı tarihlerde, metne bakın' : null;
  }
  if (/yayımı tarihinde yürürlüğe girer\.?$/.test(own) && !/geçerli|\d{1,2}\/\d{1,2}\/\d{4}/.test(own)) return 'Yayımlandığı gün';
  const dates = own.match(/\d{1,2}\/\d{1,2}\/\d{4}/g) ?? [];
  if (dates.length === 1 && /\d{4} tarihinde yürürlüğe girer\.?$/.test(own)) return dates[0]!;
  const later = /yayımı tarihinden (?:itibaren )?(\S+ (?:gün|hafta|ay|yıl) sonra) yürürlüğe girer/.exec(own)?.[1];
  return later ? `Yayımından ${later}` : 'Özel düzenleme var, metne bakın';
}

/** Özeti yazmaz, belgenin kendi sözünü alır; yapay zekâ kapalıyken de yanlış bilgi üretmez. */
export function gazetteExcerpt(html: string): GazetteNote | null {
  const lines = gazetteLines(html);
  const first = lines.find((line) => CLAUSE.test(line))?.replace(CLAUSE, '') ?? lines.find((line) => /^Bu kapsamda,?\s/.test(line));
  if (!first || first.length < 25) return null;
  return { text: shorten(first), origin: 'metin', effective: effectiveDate(lines) };
}

/** Aynı sayının iki yazılışı eşit sayılır: 2.190,00 ile 2190, 01.01.2027 ile 1/1/2027. */
const plainNumber = (value: string) => value
  .replace(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/, '$1/$2/$3')
  .split('/').map((piece) => piece.replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(/,0+$/, '').replace(/^0+(?=\d)/, '')).join('/');
const numbers = (text: string) => new Set((text.match(/\d+(?:[.,/]\d+)*/g) ?? []).map(plainNumber));
const PERSON = /(?:başvurucu|davacı|davalı|sanık|müşteki|katılan|borçlu|alacaklı)(?:lar)?\s+(?:\p{Lu}\p{L}+\s+)+\p{Lu}\p{L}+/u;

const CHANGE_WORDS = new Set(['deği', 'günc', 'beli', 'yeni', 'düze', 'uzat', 'artt', 'artı', 'tesp', 'yayı', 'oldu', 'yapı', 'yıll', 'bazı']);
const stems = (text: string) => (text.toLocaleLowerCase('tr').match(/\p{L}{4,}/gu) ?? []).map((word) => word.slice(0, 4));
/**
 * Kısa başlık yeni bir şey söyleyemez: her anlamlı sözcüğü denetlenmiş özette veya resmî başlıkta geçmelidir.
 * Model, kararda yazmayan sonucu en çok başlığa ekliyor ("ücretsiz seyahatten muaf" gibi).
 */
export function headlineSupported(headline: string, summary: string, title: string): boolean {
  const known = new Set(stems(`${title} ${summary}`));
  return stems(headline).every((stem) => known.has(stem) || CHANGE_WORDS.has(stem));
}

/** Belgede geçmeyen kısaltma taşıyan kısa başlık gösterilmez; resmî başlık kalır. */
export function usableHeadline(headline: string, source: string | null): string | null {
  const text = usableSummary(headline, source, [12, 120]);
  if (!text || (source !== null && (text.match(/\p{Lu}{3,}/gu) ?? []).some((word) => !source.includes(word)))) return null;
  return text.replace(/\.$/, '');
}

/**
 * Modelin yazdığı özet gösterilmeden önce elenir. Metni okunabilen belgede, metinde geçmeyen bir sayı
 * taşıyan özet atılır. Taranmış PDF'de bu karşılaştırma yapılamaz.
 */
export function usableSummary(summary: string, source: string | null, [min, max] = [40, 700]): string | null {
  const text = squash(summary.replace(/[*_#`]+/g, ''))
    // Model bazen kuruşu noktayla yazar: 2.190.00 → 2.190,00 ve yüzde 41.00 → yüzde 41,00.
    .replace(/(\d\.\d{3})\.(\d\d)(?!\d)/g, '$1,$2').replace(/(yüzde \d+)\.(\d\d)(?!\d)/gi, '$1,$2');
  // Türkçe harfsiz yazılmış metin ("Gec odemelerde") gösterilmez.
  if (text.length > 30 && (text.match(/[çğıöşüÇĞİÖŞÜ]/g)?.length ?? 0) < text.length * 0.01) return null;
  if (text.length < min! || text.length > max!) return null;
  if (/\b\d{11}\b/.test(text) || PERSON.test(text)) return null;
  if (/yapay zek[âa] modeli|okunam[ıa]|belgeye erişe/i.test(text)) return null;
  if (source !== null) {
    // Belgede 1/1/2027 yazan tarih özette "1 Ocak 2027" diye geçebilir.
    const known = new Set([...numbers(source)].flatMap((value) => [value, ...value.split('/')]));
    for (const value of numbers(text)) if (!known.has(value)) return null;
  }
  return text;
}
