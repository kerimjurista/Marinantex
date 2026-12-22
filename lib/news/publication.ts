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
