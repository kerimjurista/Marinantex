export function isRecentPublication(value: string, now = Date.now(), days = 30) {
  const age = now - Date.parse(value);
  return age >= 0 && age < days * 86400000;
}

export function publishable(item: {sourceId: string; sourceUrl:string; link:string}) {
  if (item.sourceId === 'x-twitter') return false;
  try {
    const url = new URL(item.link);
    return (url.pathname !== '/' || !!url.search) && [url, new URL(item.sourceUrl)].every(u =>
      /^https?:$/.test(u.protocol) && !/(^|\.)(x\.com|twitter\.com|t\.co|twimg\.com)\.?$/i.test(u.hostname));
  } catch { return false; }
}

// Missing dates must not turn an archived article into breaking news.
export function publicationDate(raw: string) {
  const timestamp = Date.parse(raw);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

// Yayın günü bulunamayan meclis tutanağı, önerge ve PDF arşiv belgesidir; güncel haber gibi gösterilmez.
// Barolar Birliği her haberine tarih yazar: okunamadıysa haber yıllar öncesine ait olabilir.
// Anayasa Mahkemesinin emsal karar sayfaları da haber değil, sürekli duran konu listeleridir.
export function undatedArchive(item: { link: string; dateVerified?: boolean }) {
  if (item.dateVerified) return false;
  try {
    const url = new URL(item.link);
    return /\.(pdf|docx?|tiff?)$/i.test(url.pathname) ||
      /(^|\.)barobirlik\.org\.tr$/i.test(url.hostname) ||
      (/(^|\.)anayasa\.gov\.tr$/i.test(url.hostname) && /emsal-kararlar/i.test(url.pathname)) ||
      // Meclisin haber sayfası arşiv değildir; tarihi o an okunamamış olabilir.
      (/(^|\.)tbmm\.gov\.tr$/i.test(url.hostname) && !/^\/haber\//i.test(url.pathname));
  } catch {
    return true;
  }
}

// Arama servisi eski bir sayfayı yeni taradığında bugünün tarihini verir; sayfanın kendi tarihi esas alınır.
export function outdatedPage(item: {title: string; link: string; publishedAt: string}, maxDays = 14) {
  const published = Date.parse(item.publishedAt);
  const year = new Date(published).getUTCFullYear();
  const years = (item.title.match(/(?<!\d)20\d\d(?!\d)/g) ?? []).map(Number);
  if (years.length && Math.max(...years) < year - 1) return true;
  const path = /resmigazete\.gov\.tr\/(?:eskiler\/\d{4}\/\d\d\/(\d{4})(\d\d)(\d\d)|(\d\d)\.(\d\d)\.(\d{4}))/i.exec(item.link);
  if (!path) return false;
  const issue = path[1] ? Date.UTC(+path[1], +path[2] - 1, +path[3]) : Date.UTC(+path[6], +path[5] - 1, +path[4]);
  return published - issue > maxDays * 86400000;
}

const MONTHS = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];
const DATE_TEXT = `(20\\d\\d-\\d\\d-\\d\\d|\\d{1,2}[./]\\d{1,2}[./]20\\d\\d|\\d{1,2}\\s+(?:${MONTHS.join('|')})\\s+20\\d\\d)`;
function dayKey(text: string, now: number) {
  const t = text.toLocaleLowerCase('tr-TR');
  const iso = /^(\d{4})-(\d\d)-(\d\d)/.exec(t), dotted = /^(\d{1,2})[./](\d{1,2})[./](\d{4})/.exec(t), named = /^(\d{1,2})\s+(\S+)\s+(\d{4})/.exec(t);
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]] : dotted ? [dotted[3], dotted[2], dotted[1]] : named ? [named[3], MONTHS.indexOf(named[2]) + 1, named[1]] : [0, 0, 0];
  const key = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, day = new Date(key + 'T00:00:00Z');
  // Takvimde olmayan veya gelecekteki tarih yayın tarihi sayılmaz.
  return Number.isFinite(day.getTime()) && day.toISOString().startsWith(key) && Date.parse(key + 'T00:00:00+03:00') <= now ? key : null;
}
// Kurumun adresine veya sayfasına yazdığı yayın günü. Metinde geçen başka tarihler sayılmaz; bulunamazsa null.
export function sourceDay(link: string, html = '', now = Date.now()) {
  const url = /resmigazete\.gov\.tr\/eskiler\/\d{4}\/\d\d\/(\d{4})(\d\d)(\d\d)/i.exec(link) ?? /tbmm\.gov\.tr\/Haber\/[^?#]*-(20\d\d)(\d\d)(\d\d)\d{6}(?:[?#]|$)/i.exec(link);
  if (url) return dayKey(url.slice(1).join('-'), now);
  const gazette = /resmigazete\.gov\.tr\/(\d\d\.\d\d\.\d{4})/i.exec(link);
  if (gazette) return dayKey(gazette[1], now);
  const page = html.replace(/&nbsp;/g, ' ');
  const labelled = [
    new RegExp(`"datePublished"\\s*:\\s*"${DATE_TEXT}`, 'iu'),
    new RegExp(`<meta[^>]+(?:article:published_time|datePublished)["'][^>]+content=["']${DATE_TEXT}`, 'iu'),
    new RegExp(`yayı(?:n|m)lanma tarihi\\s*:?\\s*(?:<[^>]*>\\s*)*${DATE_TEXT}`, 'iu'),
    new RegExp(`id="haber-detay-saat-dakika"[^>]*>\\s*${DATE_TEXT}`, 'iu'),
  ];
  for (const pattern of labelled) {
    const found = pattern.exec(page);
    if (found) return dayKey(found[1], now);
  }
  // Etiketsiz tarih alanı ancak sayfada tek bir tarih varsa haberin kendisine aittir.
  for (const pattern of [`<time\\b[^>]*\\bdatetime="${DATE_TEXT}`, `<(?:p|div|span)\\b[^>]*\\bclass="(?:date|tarih)"[^>]*>\\s*${DATE_TEXT}`]) {
    const days = new Set([...page.matchAll(new RegExp(pattern, 'giu'))].map((m) => m[1]));
    if (days.size === 1) return dayKey([...days][0], now);
  }
  return null;
}
const dayLabel = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'medium' });
export const publicationLabel = (item: { publishedAt: string; dateVerified?: boolean }) =>
  item.dateVerified && Number.isFinite(Date.parse(item.publishedAt)) ? dayLabel.format(new Date(item.publishedAt)) : 'Tarih doğrulanamadı';
