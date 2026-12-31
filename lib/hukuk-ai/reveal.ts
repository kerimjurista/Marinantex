import { readTable, type Row } from './contract';
import { sanitizeCitations, stripNotices } from './guard';
import { renderAnswer } from './markdown';
import { answerSections, readReview, structuredReview } from './review';

// Yanıt tamamlanmış ve denetlenmiş olarak gelir; burada yalnız ekranda kademeli açılması hesaplanır.
const tokens = /<(\/?)([a-z][a-z0-9]*)([^>]*)>|[^<\s]+/g;
const whole = new Set(['a', 'button', 'tr', 'span', 'code', 'pre']);
const empty = new Set(['br', 'hr', 'img']);

/** Kesilebilecek yerler. Bağlantı, düğme ve tablo satırı bölünmez; uyarı işareti önündeki sözcükten ayrılmaz. */
export function stops(html: string, blocks = false): number[] {
  const ends: number[] = [];
  let depth = 0;
  let atom = 0;
  let mark = false;
  const add = (end: number, joined = false) => {
    if (joined && ends.length) ends[ends.length - 1] = end;
    else ends.push(end);
  };
  for (const token of html.matchAll(tokens)) {
    const end = token.index + token[0].length;
    const [, close, name, attributes] = token;
    if (!name) {
      if (!blocks && !atom) add(end);
    } else if (empty.has(name)) {
      if (name === 'hr') add(end);
    } else if (close) {
      if (atom === depth) {
        atom = 0;
        if (!blocks) add(end, mark);
      }
      depth--;
      if (blocks && !depth) add(end);
    } else {
      depth++;
      if (!atom && whole.has(name)) {
        atom = depth;
        mark = attributes.includes('hai-cite');
      }
    }
  }
  return ends;
}
/** İlk "count" birimi verir ve açık kalan etiketleri kapatır. */
export function clip(html: string, count: number, blocks = false): string {
  const ends = stops(html, blocks);
  if (count >= ends.length) return html;
  if (count <= 0) return '';
  const part = html.slice(0, ends[count - 1]);
  const open: string[] = [];
  for (const [, close, name] of part.matchAll(tokens)) {
    if (!name || empty.has(name)) continue;
    if (close) open.pop();
    else open.push(name);
  }
  return part + open.reverse().map((name) => '</' + name + '>').join('');
}

export type Piece = { title?: string; text: string; labels?: boolean; rows?: Row[] };
/** Yanıtın ekrandaki parçaları, ekrandaki sırasıyla. */
export function pieces(text: string): Piece[] {
  const table = readTable(text);
  if (table) return [{ text: table.before }, { text: '', rows: table.rows }, { text: table.after }].filter((piece) => piece.text || piece.rows);
  if (!structuredReview(text)) return [{ text }];
  const [shortName, basisName, riskName, nextName] = answerSections;
  const [analysis, dates, risks, missing, law, decisions] = readReview(text);
  const [summary, ...detail] = analysis.split(/\n\s*\n/);
  const list: Piece[] = [];
  if (summary.trim()) {
    list.push({ title: shortName, text: summary });
    if (detail.length) list.push({ text: detail.join('\n\n') });
  }
  if (law || decisions) list.push({ title: basisName, labels: true, text: [law, decisions].filter(Boolean).join('\n') });
  list.push({ title: riskName, text: risks || 'Bu yanıtta belirtilmedi.' });
  list.push({ title: nextName, text: [missing && 'Eksik bilgileri tamamlayın.\n' + missing, dates && 'Tarihleri kontrol edin.\n' + dates].filter(Boolean).join('\n\n') || 'Atıfları resmî kaynaklardan kontrol edin.' });
  return list;
}
/** Dilekçe sözcük sözcük değil, bölüm bölüm açılır. */
export const inBlocks = (text: string) => !structuredReview(text) && /SONUÇ VE TALEP|NETİCE-?İ TALEP/u.test(text);
export const pieceHtml = (piece: Piece) => renderAnswer(stripNotices(sanitizeCitations(piece.text)).body, piece.labels);
const size = (text: string) => text.match(/\S+/g)?.length ?? 0;
export const rowSize = (row: Row) => Math.max(1, size(row.join(' ')));
export const pieceSizes = (text: string): number[] =>
  pieces(text).map((piece) => piece.rows ? piece.rows.reduce((sum, row) => sum + rowSize(row), 0) : stops(pieceHtml(piece), inBlocks(text)).length);
/** Kısa yanıt bir, uzun yanıt en çok üç saniyede açılır. */
export const revealTime = (text: string) => Math.min(3000, Math.max(1000, size(text) * 10));
