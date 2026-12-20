export function isRecentPublication(value: string, now = Date.now()) {
  const age = now - Date.parse(value);
  return age >= 0 && age < 30 * 86400000;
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
