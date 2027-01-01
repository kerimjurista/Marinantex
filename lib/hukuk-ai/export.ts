import { caution, official, sanitizeCitations, stripNotices, tbk, unverified } from './guard';
import { readTable, rowText } from './contract';
import { pieces } from './reveal';
import { structuredReview } from './review';

export const plain = (text: string) =>
  text
    .replaceAll(unverified, '(doğrulanmadı — resmî kaynaktan teyit edin)')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

// Yanıtın tamamı, sohbetteki başlıklar ve aynı sırayla düz metin olarak. Boş bölüm yazılmaz.
export function answerText(answer: string): string {
  // Sözleşme tablosu düz metinde satır satır, sütun adlarıyla yazılır; çizgili ham tablo kalmaz.
  const table = readTable(answer);
  if (table) return [table.before && answerText(table.before), ...table.rows.map((row) => plain(rowText(row))), table.after && answerText(table.after)].filter(Boolean).join('\n\n');
  const body = stripNotices(sanitizeCitations(answer)).body;
  if (!structuredReview(body)) return plain(body);
  return pieces(body).map((piece) => piece.title + '\n' + plain([...(piece.asks ?? []).map((ask) => '- ' + ask.label), piece.text].filter(Boolean).join('\n')).replace(/^[-*]\s+/gm, '• ')).join('\n\n');
}

// Çıktı sonundaki resmî kaynaklar "Etiket: URL" biçimindedir; PDF ve Word'de etiket bağlantıya dönüşür.
const links: Record<string, string> = { ...official, 'TBK m. 344 metni': tbk };
const line = (label: string) => label + ': ' + links[label];
export function sourceLink(text: string): { label: string; url: string } | null {
  const label = Object.keys(links).find((name) => text.trim() === line(name));
  return label ? { label, url: links[label] } : null;
}
export function exportText(answer: string): string {
  const text = answerText(answer);
  return [text, '', caution, ...(text.includes('TBK m. 344') ? [line('TBK m. 344 metni')] : []), ...Object.keys(official).map(line)].join('\n');
}
