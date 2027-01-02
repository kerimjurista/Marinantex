import index from './index.json';

/** Yanıttaki madde atıfları. Maddenin var olması yanıtın doğru olduğunu göstermez. */
export type Cite = {
  at: number;
  /** Metindeki yazımı: "TBK m. 347", "Türk Borçlar Kanunu'nun 347. maddesi". */
  label: string;
  /** "TBK 344 ve 347" yazımındaki sonraki numara için kanun adıyla birlikte yazım: "TBK 347". */
  listed?: string;
  no: string;
  article: string;
  /** Atıftaki fıkra numarası; panelde o fıkra vurgulanır. */
  paragraph?: string;
  /** var: metni gösterilir; mülga: yürürlükte değil; yok: kanun veride var, madde yok; dış: kanun veride yok. */
  state: 'var' | 'mülga' | 'yok' | 'dış';
};
export const articleLabel = 'Madde metni';
export const missingArticle = 'Bu madde bulunamadı, numara yanlış olabilir.';
export const goneArticle = 'Yürürlükte değil.';
export const oldText = 'Eski metin, yürürlükte değil';
export const staleText = 'Bu metin güncelliğini yitirmiş olabilir.';
/** Sorunun metni sistemde olmayan kısmı için yanıta yazılan cümle; ekranda resmî kaynak bağlantısıyla gösterilir. */
export const noLaw = 'Bu kısım için sistemde madde metni yok.';
/** Kopyadan sonra yürürlüğe giren iptal kararı: metin o tarihten sonra eskimiş olabilir. */
export const outdated = (annulments: { date: string }[] | undefined, copy: string, today: string) => !!annulments?.some(({ date }) => date > copy && date <= today);
/** Yalnız sunucunun yazdığı, yapay zekâsız madde yanıtının son satırı; yapay zekâ yanıtından silinir. */
export const lawNote = 'Kanun metni resmî mevzuat.gov.tr kopyasından aynen alındı; yapay zekâ kullanılmadı.';

const laws = new Map(index.map((law) => [law.no, { ...law, extra: new Set(law.extra.split(' ')), gone: new Set(law.gone.split(' ')) }]));
// Büyük-küçük yazımda i/ı ayrımı düzenli ifadede kendiliğinden eşleşmez.
const loose = (text: string) => text.replace(/[iıİI]/g, '[iıİI]').replace(/â/g, '[aâ]');
const names: [no: string, tertip: number, ...forms: string[]][] = [
  ['6098', 5, 'TBK', 'Türk Borçlar Kanunu', 'Borçlar Kanunu'],
  ['6100', 5, 'HMK', 'Hukuk Muhakemeleri Kanunu'],
  ['4721', 5, 'TMK', 'Türk Medeni Kanunu'],
  ['5237', 5, 'TCK', 'Türk Ceza Kanunu'],
  ['5271', 5, 'CMK', 'Ceza Muhakemesi Kanunu'],
  ['2004', 3, 'İİK', 'İcra ve İflâs Kanunu', 'İcra İflâs Kanunu'],
  ['6102', 5, 'TTK', 'Türk Ticaret Kanunu'],
  ['6502', 5, 'TKHK', 'Tüketicinin Korunması Hakkında Kanun'],
  ['6698', 5, 'KVKK', 'Kişisel Verilerin Korunması Kanunu'],
  ['2577', 5, 'İYUK', 'İdari Yargılama Usulü Kanunu'],
  ['6325', 5, 'HUAK', 'Hukuk Uyuşmazlıklarında Arabuluculuk Kanunu', 'Arabuluculuk Kanunu'],
  ['7036', 5, 'İş Mahkemeleri Kanunu', 'İş Mahkemeleri K.'],
  ['5326', 5, 'Kabahatler Kanunu', 'Kabahatler K.'],
  ['4857', 5, 'İş Kanunu', 'İş K.'],
  ['1475', 5, '1475 sayılı İş Kanunu', '1475 sayılı İş K.'],
  ['2709', 5, 'Anayasa'],
];
const forms = names.flatMap(([no, , ...list]) => list.map((form) => [no, new RegExp('^' + loose(form.replace(/\./g, '\\.')) + '$', 'iu')] as const));
const numbers = names.map(([no]) => no).join('|');
const nameList = names.flatMap(([, , ...list]) => list).sort((a, b) => b.length - a.length).map((form) => loose(form.replace(/\./g, '\\.')));
const kind = '(?:(ek|geçici)\\s+)?';
const slash = '(?:\\s?\\/\\s?([a-zçğıöşü]{1,2}|\\d{1,2})(?![\\p{L}\\d]))?';
const ordinal = "(?:['’]?\\s?(?:[iıuü]nc[iıuü]|nc[iıuü])|\\.)?";
const pattern = () =>
  new RegExp(
    '(?<![\\p{L}\\d])(' + nameList.join('|') + '|(?:' + numbers + ')\\s+sayılı\\s+(?:kanun|yasa))' +
      // "Kanunu'nun", "Kanununun", "TBK'nın", "Türk Borçlar Kanunu (TBK)"
      "(?:['’]?(?:n?[uıiü]n|n?[dt]a(?:ki|n)?|n?[dt]e(?:ki|n)?|[yn]?[ae]))?(?:\\s*\\([^()\\n]{2,24}\\))?\\s*,?\\s*(?:" +
      kind + '(?:m\\.?|md\\.?|mad\\.|madde(?:si)?)\\s*(\\d{1,4})' + slash +
      '|' + kind + '(\\d{1,4})' + slash + ordinal + '\\s*madde\\p{L}*' +
      // "İİK 62", "TBK 347/1": sayıdan sonra birim, tarih veya "sayılı" gelirse madde değildir.
      '|(\\d{1,3})' + slash + "(?![\\p{L}\\d]|[.,]\\d|['’]?\\s?\\.?\\s*(?:sayılı|yıl|gün|ay(?!\\p{L})|hafta|saat|kişi|lira|tl|bin|milyon|fıkra|ocak|şubat|mart|nisan|mayıs|haziran|temmuz|ağustos|eylül|ekim|kasım|aralık|bölüm|kısım|kitap|bent|[%₺\\d])))(?!\\d)",
    'giu',
  );

// "344 ve 347", "18, 20 ve 21": ilk maddeden sonra gelen numaralar. Ardından gelen sözcük maddeden söz etmiyorsa sayılmaz.
const after = '(?:uyarınca|gereğince|gereği|hük[üm]|hükm|kapsam|madde|ve(?!\\p{L})|veya|ya da|ile(?!\\p{L})|ne(?!\\p{L})|neler|nedir|nasıl|göre|dayan|dayalı|çerçeve|bağlam|birlikte|anlam|düzenle|uygula|metn|metin|karşılaştır|arasında|hakkında|ilişkin|esas|gibi|de(?!\\p{L})|da(?!\\p{L})|göster|getir|oku(?!\\p{L})|yaz(?!\\p{L})|aç(?!\\p{L})|say(?:ılı madde)|\\(|[-–])';
const next = () =>
  new RegExp(
    "^(?:['’]?\\s?(?:[iıuü]nc[iıuü]|nc[iıuü])|\\.|['’]\\p{L}{1,4})?\\s*(?:,\\s*(?:ve\\s+|veya\\s+)?|;\\s*|\\s(?:ve|veya|ya da|ile)\\s+|\\s?[-–]\\s?)" +
      kind + '(?:(?:m\\.?|md\\.?|mad\\.|madde)\\s*)?(\\d{1,4})' + slash +
      "(?![.,]?\\d)(?=(?:['’]?\\s?(?:[iıuü]nc[iıuü]|nc[iıuü])|\\.(?!\\d)|['’]\\p{L}{1,4})?(?:\\s*(?:$|[.,;:!?)\\]*»”\"]\\s*(?!\\d*[.,]?\\d*\\s*(?:fıkra|bent|cümle))|\\n)|\\s*" + after + '))',
    'iu',
  );

export function lawNumber(label: string) {
  const text = label.trim();
  return /^\d{4}/.exec(text)?.[0] ?? forms.find(([, form]) => form.test(text))?.[0];
}
export const lawUrl = (no: string) =>
  'https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=' + no + '&MevzuatTur=1&MevzuatTertip=' + (names.find(([number]) => number === no)?.[1] ?? 5);
export const lawShort = (no: string) => laws.get(no)?.short ?? names.find(([number]) => number === no)?.[2] ?? no;
export const lastArticle = (no: string) => laws.get(no)?.last;
export const articleTitle = (no: string, article: string) => lawShort(no) + ' ' + article.replace(/^(ek|geçici)-/, '$1 ').replace(/(\d+)(?=$|\/)/, 'm. $1').replace(/\/(.+)$/, (all) => (no === '2004' ? all : all.toLocaleUpperCase('tr-TR')));
export function articleState(no: string, article: string): Cite['state'] {
  const law = laws.get(no);
  if (!law) return 'dış';
  if (law.gone.has(article)) return 'mülga';
  return law.extra.has(article) || (/^\d+$/.test(article) && Number(article) > 0 && Number(article) <= law.last) ? 'var' : 'yok';
}
/** Metindeki madde atıfları, geçtikleri sırayla. */
export function cites(text: string): Cite[] {
  const found: Cite[] = [];
  for (const match of text.matchAll(pattern())) {
    const [label, name] = match;
    const [kindA, numberA, slashA, kindB, numberB, slashB, numberC, slashC] = match.slice(2);
    const no = lawNumber(name.replace(/\s+/g, ' '));
    const number = String(Number(numberA ?? numberB ?? numberC));
    if (!no || number === '0' || (numberC && number === no)) continue;
    const prefix = (kindA ?? kindB)?.toLocaleLowerCase('tr-TR');
    const tail = (slashA ?? slashB ?? slashC)?.toLocaleLowerCase('tr-TR');
    const base = (prefix ? prefix + '-' : '') + number;
    // "İİK 54/a" ayrı maddedir, "TBK 347/1" 347. maddenin birinci fıkrasıdır.
    const own = tail && !/\d/.test(tail) && laws.get(no)?.extra.has(base + '/' + tail);
    const article = own ? base + '/' + tail : base;
    found.push({ at: match.index, label: label.trimEnd(), no, article, ...(tail && /\d/.test(tail) && { paragraph: tail }), state: articleState(no, article) });
    let paragraph = !!tail && /\d/.test(tail);
    for (let at = match.index + label.trimEnd().length, more = next().exec(text.slice(at, at + 80)); more; more = next().exec(text.slice(at, at + 80))) {
      const [all, moreKind, digits, moreTail] = more;
      const value = String(Number(digits));
      // "TBK 344/1 ve 2" aynı maddenin ikinci fıkrasıdır; dört haneli kanun numarası madde değildir.
      if (value === '0' || names.some(([known]) => known === value) || (paragraph && !moreTail && Number(value) < 10)) break;
      const extra = moreTail?.toLocaleLowerCase('tr-TR');
      const root = (moreKind ? moreKind.toLocaleLowerCase('tr-TR') + '-' : '') + value;
      const separate = extra && !/\d/.test(extra) && laws.get(no)?.extra.has(root + '/' + extra);
      const id = separate ? root + '/' + extra : root;
      const shown = (moreKind ? all.slice(all.search(new RegExp(moreKind + '\\s', 'iu'))) : all.slice(all.search(/\d/))).trimEnd();
      paragraph = !!extra && /\d/.test(extra);
      found.push({ at: at + all.trimEnd().length - shown.length, label: shown, listed: lawShort(no) + ' ' + shown, no, article: id, ...(paragraph && { paragraph: extra }), state: articleState(no, id) });
      at += all.length;
    }
  }
  return found;
}
const filler =
  /^(?:(?:ne|neler|nedir|neyi|der|diyor|diyo|demek|denir|yazar|yazıyor|söyler|söylüyor|düzenler|düzenliyor|içerir|içeriyor|madde|maddesi|maddeyi|maddesini|metni|metnini|metin|tam|içeriği|içeriğini|hükmü|hükmünü|göster|gösterir|misin|mısın|getir|aç|oku|yaz|ver|bana|bul|lütfen|kanun|kanunu|kanununun|sayılı|\d{4}|peki|ya|ve|ile)(?:$|\s+))*$/u;
/** "TBK 347 ne diyor?" gibi yalnız madde soran soru; yorum istenen soru değildir. */
export function onlyArticles(question: string): Cite[] {
  const found = cites(question);
  if (!found.length || found.length > 3 || found.some((item) => item.state === 'dış')) return [];
  let rest = question;
  for (const item of [...found].reverse()) rest = rest.slice(0, item.at) + ' ' + rest.slice(item.at + item.label.length);
  // "347. maddesinin birinci fıkrası ne diyor" yine yalnız maddeyi sorar.
  rest = rest.toLocaleLowerCase('tr-TR').replace(/(?:birinci|ikinci|üçüncü|dördüncü|beşinci|son|\d+\.)\s+fıkra\p{L}*/gu, ' ').replace(/['’](?:de|da|te|ta|nin|nın|nun|nün|yi|yı|yu|yü|in|ın|un|ün|i|ı|u|ü)(?!\p{L})/gu, ' ').replace(/[^\p{L}\d]+/gu, ' ').trim();
  return filler.test(rest) ? found : [];
}
