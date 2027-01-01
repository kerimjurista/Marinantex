import { injection } from './guard';
import { blocked, nameRanges, riskPatterns, sanitize, sensitive } from './context';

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
    found.push({ start: match.index + lead, end, kind: 'value' });
  }
  for (const range of riskPatterns.identified(text)) found.push({ ...range, kind: 'value' });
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
/** Onay düğmesinin ön koşulu: istemcideki sonuç sunucudaki kontrollerle aynıdır. */
export function approvalProblem(text: string, limit = 100000): string | null {
  if (!text.trim()) return 'Metin boş.';
  if (text.length > limit) return 'Metin ' + limit.toLocaleString('tr-TR') + ' karakteri aşıyor. Gerekmeyen bölümleri silin.';
  if (sanitize(text) !== text || sensitive(text) || blocked(text)) return 'İşaretli bölümlerde kişisel bilgi olabilir. Silin veya maskeleyin.';
  if (injection(text)) return 'Metinde yapay zekâya verilmiş talimat gibi duran bir bölüm var. Göndermeden önce bu bölümü silin.';
  return null;
}
