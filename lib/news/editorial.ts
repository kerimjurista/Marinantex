import type { NewsCategory, NewsSeverity } from './types';
const fold = (s: string) =>
  s.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i').replace(/\s+/g, ' ').trim();
type Candidate = { title: string; sourceName: string; summary: string; detailText?: string; link: string };
export function suitable(item: Candidate) {
  const t = fold(item.title),
    full = fold([t, item.summary, item.detailText].join(' '));
  if (
    !/[a-z]{3,}/.test(t.replace(/\b(pdf|docx?|sayili|tarih(li)?)\b/g, '')) ||
    /karar arama|^t\.c\. danistay baskanligi$|^\d+[./-]\d+([./-]\d+)?\s*(\(pdf\))?(\s*[-–—].*)?$/.test(t)
  )
    return false;
  if (
    /kamulastirma|malik(?:ler)?(?:in)? (?:listesi|adi|ad soyad|isimleri)|tasinmaz maliki|tapu ilani|il[aâ]nen tebligat|icradan satilik|kimlik numarasi|\b\d{11}\b/.test(
      full,
    )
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
export function classifyHeadline(title: string, category: NewsCategory, severity: NewsSeverity) {
  const t = fold(title);
  if (/barosu|barolar birligi/.test(t) && !/mahkeme|yargitay|danistay|\baym\b/.test(t))
    return { category: 'Duyuru' as const, severity: 'bilgi' as const };
  if (/(\baym\b|anayasa mahkemesi|danistay|yargitay|mahkeme)/.test(t) && /karar|ictihat|ihlal|iptal etti/.test(t))
    return { category: 'Ictihat' as const, severity: 'orta' as const };
  return { category, severity };
}
export function distinctDetail(title: string, summary: string, detail: string) {
  const seen = [title, summary].map(fold);
  return detail
    .split(/(?<=[.!?])\s+|\n+/)
    .filter((sentence) => {
      const key = fold(sentence).replace(/[.!?…]+$/, '');
      if (
        key.length < 25 ||
        /kategorisinde siniflandirildi|onem seviyesi|kaynak .*olarak belirtiliyor|ayrintilar icin|one cikan etiketler|ilgili calisma alanlari/.test(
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
