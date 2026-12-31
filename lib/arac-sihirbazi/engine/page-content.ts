import type { PDFPageProxy } from 'pdfjs-dist';
import { FONT_METRICS } from './document-fonts';
import type { TextStyle } from './flow';
import type { Matrix } from './geometry';
import type { OcrWord } from './ocr';
import { readGraphics, type Box, type Fill, type Rule } from './page-graphics';
import { detectGrids, type Grid } from './page-grid';
import { groupLines, lineParts, readRuns, type LineGlyph, type TextLine } from './page-text';
import type { PdfJsModule } from './pdfjs';

// Sayfanın yeniden dizilebilecek içeriği: aynı satırda bitişik duran metin parçaları, tablolar, görseller.
// Ölçüler görünen sayfanın sol üstünden, puntodur.

export interface Piece {
  text: string;
  style: TextStyle;
  from: number;
  to: number;
  field?: 'page' | 'pages';
}

export interface Segment {
  pieces: Piece[];
  left: number;
  right: number;
  baseline: number;
  size: number;
  /** Sözcükler arasındaki en geniş boşluk: iki yana yaslı satırda büyüktür. */
  gap: number;
}

export interface PageContent {
  width: number;
  height: number;
  segments: Segment[];
  grids: Grid[];
  /** Tabloya ve altı çizili yazıya ait olmayan yatay çizgiler. */
  rules: Rule[];
  fills: Fill[];
  images: Box[];
  /** Eğik ya da dikey yazı atlandı. */
  rotated: boolean;
  /** Görsele çevrilemeyen çizim var (içinde yazı olan şema gibi). */
  drawings: boolean;
  /** Sayfayı kaplayan görsel, üstünde yazı olduğu için alınmadı. */
  background: boolean;
}

export const segmentText = (segment: Segment) => segment.pieces.map((piece) => piece.text).join('');
export const topOf = (segment: Segment) => segment.baseline - segment.size * 0.8;
export const bottomOf = (segment: Segment) => segment.baseline + segment.size * 0.22;
const inside = (box: Box, x: number, y: number) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
const areaOf = (box: Box) => Math.max(0, box.right - box.left) * Math.max(0, box.bottom - box.top);

const sameStyle = (a: TextStyle, b: TextStyle) => (Object.keys(a) as (keyof TextStyle)[]).every((key) => a[key] === b[key]);

/** Yazı boyutu PDF'te 11,04 gibi yazılabilir; yarım puntoya yuvarlanır. */
const roundSize = (size: number) => Math.max(1, Math.round(size * 2) / 2);

function toSegments(line: TextLine, rules: readonly Rule[], vertical: readonly Rule[], fills: readonly Fill[], used: Map<Rule, number>): Segment[] {
  const segments: Segment[] = [];
  const { baseline, size, startX } = { baseline: line.origin.y, size: line.size, startX: line.origin.x };
  const cuts = vertical.filter((rule) => rule.from < baseline - size * 0.2 && rule.to > baseline - size * 0.4);
  const across = rules.filter((rule) => rule.at > baseline - size * 0.5 && rule.at < baseline + size * 0.32);
  const styleOf = (glyph: LineGlyph): TextStyle => {
    const { run } = glyph;
    const middle = startX + (glyph.from + glyph.to) / 2;
    const over = across.filter((rule) => middle > rule.from - 0.5 && middle < rule.to + 0.5);
    for (const rule of over) used.set(rule, (used.get(rule) ?? 0) + glyph.to - glyph.from);
    const raised = Math.abs(glyph.rise) > size * 0.05 && run.size < size * 0.85;
    const mark = fills.find((fill) => inside(fill, middle, baseline - size * 0.3) && fill.bottom - fill.top < size * 1.9);
    return {
      family: run.font.family,
      bold: run.font.bold || glyph.copies.length > 0,
      italic: run.font.italic,
      size: roundSize(raised ? size : run.size),
      color: /^#[0-9a-f]{6}$/i.test(run.color) ? run.color.toLowerCase() : '#000000',
      underline: over.some((rule) => rule.at > baseline - size * 0.05),
      strike: over.some((rule) => rule.at <= baseline - size * 0.15),
      highlight: mark && mark.color !== '#ffffff' ? mark.color : null,
      raise: raised ? (glyph.rise < 0 ? 'super' : 'sub') : null,
    };
  };
  let current: Segment | null = null;
  let previous: LineGlyph | null = null;
  let space = false;
  for (const { text, glyph } of lineParts(line)) {
    if (!glyph || glyph.space) {
      space = true;
      continue;
    }
    const from = startX + glyph.from;
    const to = startX + glyph.to;
    const cut = previous && cuts.some((rule) => rule.at > startX + (previous!.from + previous!.to) / 2 && rule.at < (from + to) / 2);
    if (!current || cut) {
      current = { pieces: [], left: from, right: to, baseline, size, gap: 0 };
      segments.push(current);
    } else if (space) current.gap = Math.max(current.gap, from - current.right);
    const style = styleOf(glyph);
    const last: Piece | undefined = current.pieces[current.pieces.length - 1];
    const lead: string = space && last ? ' ' : '';
    if (last && sameStyle(last.style, style)) {
      last.text += lead + text;
      last.to = to;
    } else {
      if (last && lead) last.text += lead;
      current.pieces.push({ text, style, from, to });
    }
    current.right = Math.max(current.right, to);
    previous = glyph;
    space = false;
  }
  // Bazı PDF'ler "ğ"yi harf + işaret olarak iki parçada saklar.
  for (const segment of segments) for (const piece of segment.pieces) piece.text = piece.text.normalize('NFC').replace(/[\u0000-\u001f\u200b-\u200f\ufeff\u00ad]/g, '');
  return segments.filter((segment) => segmentText(segment).trim());
}

/** Birbirine değen kutuları birleştirir (parça parça çizilmiş görsel). */
function joinBoxes(boxes: readonly Box[], gap: number): Box[] {
  const joined: Box[] = [];
  for (const box of boxes) {
    let current = { ...box };
    for (let i = joined.length - 1; i >= 0; i--) {
      const other = joined[i];
      if (current.left > other.right + gap || current.right < other.left - gap || current.top > other.bottom + gap || current.bottom < other.top - gap) continue;
      current = { left: Math.min(current.left, other.left), top: Math.min(current.top, other.top), right: Math.max(current.right, other.right), bottom: Math.max(current.bottom, other.bottom) };
      joined.splice(i, 1);
      i = joined.length;
    }
    joined.push(current);
  }
  return joined;
}

export async function readPageContent(pdfjs: PdfJsModule, page: PDFPageProxy): Promise<PageContent> {
  const viewport = page.getViewport({ scale: 1 });
  const base = viewport.transform as unknown as Matrix;
  const { width, height } = viewport;
  const { runs } = await readRuns(pdfjs, page, { base, annotations: true });
  const graphics = await readGraphics(pdfjs, page, base);
  // Taranıp yazısı tanınmış belgede metin görünmezdir ve görselin üstündedir; başka yazı yoksa o alınır.
  const visible = runs.filter((run) => !run.invisible);
  const hidden = !visible.some((run) => run.glyphs.some((glyph) => !glyph.space));
  const lines = groupLines((hidden ? runs : visible).map((run) => (hidden ? { ...run, color: '#000000' } : run)));
  const upright = lines.filter((line) => line.dir.x > 0.999 && line.origin.x < width && line.origin.x > -line.size && line.origin.y > 0 && line.origin.y < height + line.size);
  const rotated = lines.some((line) => line.dir.x <= 0.999) || runs.some((run) => run.font.vertical);

  const { grids, rest } = detectGrids(graphics.rules, { width, height });
  const fills = graphics.fills.filter((fill) => areaOf(fill) < width * height * 0.8);
  const vertical = graphics.rules.filter((rule) => rule.vertical);
  const used = new Map<Rule, number>();
  const segments = upright.flatMap((line) => toSegments(line, rest.filter((rule) => !rule.vertical), vertical, fills, used));

  // Tarayıcıların çizerek koyduğu madde imleri (•, ▪) yazıya çevrilir.
  for (const box of [...graphics.drawings, ...fills]) {
    const side = box.right - box.left;
    const middle = (box.top + box.bottom) / 2;
    if (side < 1.5 || side > 8 || Math.abs(side - (box.bottom - box.top)) > 1) continue;
    const next = segments.find((segment) => segment.left > box.right && segment.left - box.right < segment.size * 2 && side < segment.size * 0.6 && middle < segment.baseline && middle > segment.baseline - segment.size * 0.7);
    if (!next || segments.some((segment) => segment !== next && segment.baseline === next.baseline && segment.right > box.left && segment.left < next.left)) continue;
    const { style } = next.pieces[0];
    segments.push({ pieces: [{ text: '•', style: { ...style, bold: false, italic: false, underline: false, strike: false, highlight: null, raise: null }, from: box.left, to: box.right }], left: box.left, right: box.right, baseline: next.baseline, size: next.size, gap: 0 });
  }
  const clip = (box: Box): Box => ({ left: Math.max(0, box.left), top: Math.max(0, box.top), right: Math.min(width, box.right), bottom: Math.min(height, box.bottom) });
  const big = (box: Box) => box.right - box.left >= 8 && box.bottom - box.top >= 8;
  const holdsText = (box: Box) => segments.filter((segment) => inside(box, (segment.left + segment.right) / 2, segment.baseline - segment.size * 0.3)).length;
  /** Yazıların kutuda kapladığı pay: görsele yazı parçası girmesin. */
  const textShare = (box: Box) =>
    segments.reduce((sum, segment) => sum + areaOf({ left: Math.max(box.left, segment.left), right: Math.min(box.right, segment.right), top: Math.max(box.top, topOf(segment)), bottom: Math.min(box.bottom, bottomOf(segment)) }), 0) / Math.max(1, areaOf(box));
  let background = false;
  let drawings = false;
  const images = joinBoxes(graphics.images.map(clip).filter((box) => box.right > box.left && box.bottom > box.top), 1)
    .filter(big)
    .filter((box) => {
      const count = holdsText(box);
      if (segments.length === 0 || (count < 3 && areaOf(box) < width * height * 0.6)) return true;
      if (!hidden && areaOf(box) > width * height * 0.05) background = true;
      return false;
    });
  // Çizgilerden oluşan logo, imza ya da grafik: içinde yazı yoksa görsel olarak alınır.
  for (const box of joinBoxes(graphics.drawings.map(clip), 3)) {
    if (box.right - box.left < 12 || box.bottom - box.top < 6) continue;
    if (images.some((image) => inside(image, (box.left + box.right) / 2, (box.top + box.bottom) / 2))) continue;
    if (areaOf(box) > width * height * 0.5 || textShare(box) > 0.04) drawings = true;
    else images.push({ left: box.left - 1, top: box.top - 1, right: box.right + 1, bottom: box.bottom + 1 });
  }
  return {
    width,
    height,
    segments,
    grids,
    rules: rest.filter((rule) => !rule.vertical && rule.to - rule.from > 20 && (used.get(rule) ?? 0) < (rule.to - rule.from) * 0.3),
    fills,
    images,
    rotated,
    drawings,
    background,
  };
}

/** OCR sözcüklerini sayfa düzenine çevirir. scale: pikselden puntoya. */
export function ocrSegments(lines: readonly (readonly OcrWord[])[], scale: number): Segment[] {
  const heights = lines.flatMap((line) => (line.length > 0 ? [Math.max(...line.map((word) => word.bottom)) - Math.min(...line.map((word) => word.top))] : [])).sort((a, b) => a - b);
  // Kuyruklu ve tepeli harfleri olan satırın kutusu, yazı boyutunun yaklaşık onda dokuzudur.
  const body = roundSize(Math.max(6, Math.min(40, ((heights[heights.length >> 1] ?? 40) * scale) / 0.9)));
  return lines.flatMap((words): Segment[] => {
    if (words.length === 0) return [];
    const top = Math.min(...words.map((word) => word.top)) * scale;
    const bottom = Math.max(...words.map((word) => word.bottom)) * scale;
    const size = (bottom - top) / 0.9 > body * 1.35 ? roundSize((bottom - top) / 0.9) : body;
    const style: TextStyle = { family: 'serif', bold: false, italic: false, size, color: '#000000', underline: false, strike: false, highlight: null, raise: null };
    const baseline = bottom - size * FONT_METRICS.serif.descent * 0.9;
    const segments: Segment[] = [];
    for (const word of words) {
      const from = word.left * scale;
      const to = word.right * scale;
      const last = segments[segments.length - 1];
      if (last && from - last.right < size * 1.8) {
        last.gap = Math.max(last.gap, from - last.right);
        last.pieces[0].text += ` ${word.text}`;
        last.pieces[0].to = last.right = to;
      } else segments.push({ pieces: [{ text: word.text, style, from, to }], left: from, right: to, baseline, size, gap: 0 });
    }
    return segments;
  });
}
