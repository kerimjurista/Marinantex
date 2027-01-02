import { readTable, type Row } from './contract';
import { branchWarning } from '@/lib/mevzuat/topics';
import { sanitizeCitations, stripNotices, unverified } from './guard';
import { renderAnswer } from './markdown';
import { answerSections, missingAsks, readReview, structuredReview, type Ask } from './review';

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

export type Piece = { title?: string; text: string; labels?: boolean; rows?: Row[]; asks?: Ask[] };
/** Yanıtın ekrandaki parçaları, ekrandaki sırasıyla. */
export function pieces(text: string): Piece[] {
  const table = readTable(text);
  if (table) return [{ text: table.before }, { text: '', rows: table.rows }, { text: table.after }].filter((piece) => piece.text || piece.rows);
  if (!structuredReview(text)) return [{ text }];
  const [shortName, detailName, basisName, riskName, nextName] = answerSections;
  const [analysis, dates, risks, missing, law, decisions] = readReview(text);
  const list: Piece[] = [];
  if (analysis.trim()) {
    const [summary, detail] = splitShort(analysis);
    list.push({ title: shortName, text: summary });
    if (detail) list.push({ title: detailName, text: detail });
  }
  if (law || decisions) list.push({ title: basisName, labels: true, text: [law, decisions].filter(Boolean).join('\n') });
  // Boş bölüm gösterilmez.
  if (risks) list.push({ title: riskName, text: risks });
  const { asks, rest } = missingAsks(missing);
  const next = [rest, dates].filter(Boolean).join('\n');
  if (asks.length || next) list.push({ title: nextName, text: next, asks });
  return list;
}
/** Dilekçe sözcük sözcük değil, bölüm bölüm açılır. */
export const inBlocks = (text: string) => !structuredReview(text) && /SONUÇ VE TALEP|NETİCE-?İ TALEP/u.test(text);
export const pieceHtml = (piece: Piece) => renderAnswer(stripNotices(sanitizeCitations(piece.text)).body, piece.labels);
/** Kısa cevap en çok üç cümledir; uzun cümlelerde daha az. Kalanı "Ayrıntı" başlığına iner, hiçbir söz atılmaz. */
export function splitShort(text: string): [string, string] {
  const blocks = text.trim().split(/\n\s*\n/);
  // Yargı kolu uyarısı cevabın kendisi değildir; cevabın önünde durur.
  const lead = blocks.length > 1 && blocks[0].startsWith(branchWarning) ? blocks.shift() + '\n\n' : '';
  const [first, ...rest] = blocks;
  const list = /^\s*(?:[-*•]|\d+[.)])\s/.test(first);
  const parts = list ? first.split(/\n(?=\s*(?:[-*•]|\d+[.)])\s)/) : sentences(first);
  let take = 1;
  while (take < Math.min(3, parts.length) && parts.slice(0, take + 1).join(' ').length <= 450) take++;
  const glue = list ? '\n' : ' ';
  let short = parts.slice(0, take).join(glue).trim();
  // Uyarı işareti satırın sonundadır; cümleler ayrılınca iki parçada da kalır.
  if (take < parts.length && first.includes(unverified) && !short.includes(unverified)) short += ' ' + unverified;
  return [lead + short, [parts.slice(take).join(glue).trim(), ...rest].filter(Boolean).join('\n\n')];
}
// Nokta; madde, daire ve sıra numarasında, kısaltmada veya kalın yazının içinde cümleyi bitirmez.
const shortened = /(?:^|[\s(])(?:\d+|\p{L}|m|md|vb|vd|vs|bkz|örn|no|dr|av|prof|doç|yy|mad|fık|r\.g|t\.c)\.$/iu;
function sentences(text: string): string[] {
  const list: string[] = [];
  for (const part of text.split(/(?<=[.!?][)”"’*]*)\s+(?=[*“"(]*[\p{Lu}\d])/u)) {
    const last = list.at(-1);
    if (last !== undefined && (shortened.test(last) || (last.match(/\*\*/g)?.length ?? 0) % 2)) list[list.length - 1] = last + ' ' + part;
    else list.push(part);
  }
  return list;
}
const size = (text: string) => text.match(/\S+/g)?.length ?? 0;
export const rowSize = (row: Row) => Math.max(1, size(row.join(' ')));
export const pieceSizes = (text: string): number[] =>
  pieces(text).map((piece) => piece.rows ? piece.rows.reduce((sum, row) => sum + rowSize(row), 0) : stops(pieceHtml(piece), inBlocks(text)).length);
/** Kısa yanıt bir, uzun yanıt en çok üç saniyede açılır. */
export const revealTime = (text: string) => Math.min(3000, Math.max(1000, size(text) * 10));
