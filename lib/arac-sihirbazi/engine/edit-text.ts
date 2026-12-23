import { PDFDict, PDFName, PDFRef, type PDFDocument, type PDFHexString, type PDFObject, type PDFPage } from 'pdf-lib';
import type { PDFPageProxy } from 'pdfjs-dist';
import { formatNumber, readContent, removeGlyphs, scrubStructure, type ContentNode, type Removal, type ShowText } from './content-stream';
import type { LineEdit, PageLine } from './editor-model';
import { FlowFonts, type TextStyle } from './flow';
import { applyMatrix, visibleSize, visibleToRaw, type Matrix, type PageFrame } from './geometry';
import { groupLines, lineParts, readRuns, type LineGlyph, type TextLine, type TextRun } from './page-text';
import type { PdfJsModule } from './pdfjs';
import { pageFrame, uniqueName } from './stamp';
import { PdfEngineError } from './types';

// Sayfadaki YAZIYI gerçekten siler ve değiştirir. Silinen harfler içerik akışından çıkar; üstü örtülmez.
// Değişmeyen harfler kendi yazı tipiyle kalır. Yeni harfler, belgenin yazı tipinde varsa onunla, yoksa en
// yakın benzeriyle yazılır.

export interface PageText {
  root: ContentNode;
  shows: ShowText[];
  runs: TextRun[];
  lines: TextLine[];
  /** Komut başına bir harfin bayt sayısı; 0 = çözülemedi. */
  glyphLengths: number[];
}

export async function readPageText(pdfjs: PdfJsModule, proxy: PDFPageProxy, page: PDFPage): Promise<PageText> {
  const { runs, showCount } = await readRuns(pdfjs, proxy);
  const { root, shows } = readContent(page);
  // İki okuyucu aynı komutları görmediyse yanlış harf silinebilir; hiç dokunulmaz.
  if (showCount !== shows.length) throw new PdfEngineError('TEXT_NOT_EDITABLE', { reason: 'structure' });
  const glyphLengths = shows.map(() => 0);
  for (const run of runs) {
    const length = shows[run.op].strings.reduce((sum, item) => sum + item.length, 0) / run.glyphCount;
    const whole = (length === 1 || length === 2) && shows[run.op].strings.every((item) => item.length % length === 0);
    glyphLengths[run.op] = whole ? length : 0;
  }
  return { root, shows, runs, lines: groupLines(runs), glyphLengths };
}

function invert([a, b, c, d, e, f]: Matrix): Matrix {
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

const ASCENT = 0.93;
const DESCENT = 0.24;

/** Satırın dikey yönü: aynalanmış içerikte harfler ters taraftadır. */
function upOf(line: TextLine) {
  const { matrix, fontSize } = line.glyphs[0].run;
  const length = Math.hypot(matrix[2], matrix[3]) || 1;
  const sign = fontSize < 0 ? -1 : 1;
  return { x: (matrix[2] / length) * sign, y: (matrix[3] / length) * sign };
}

function corners(line: TextLine, from: number, to: number) {
  const up = upOf(line);
  const at = (along: number, across: number) => ({ x: line.origin.x + line.dir.x * along + up.x * across, y: line.origin.y + line.dir.y * along + up.y * across });
  return [at(from, -DESCENT * line.size), at(to, -DESCENT * line.size), at(to, ASCENT * line.size), at(from, ASCENT * line.size)];
}

export function describeLines({ lines, glyphLengths }: PageText, page: PDFPage): PageLine[] {
  const frame: PageFrame = pageFrame(page);
  const toVisible = invert(visibleToRaw(frame));
  const { height } = visibleSize(frame);
  return lines.flatMap((line, id) => {
    if (line.glyphs.some((glyph) => glyphLengths[glyph.run.op] === 0)) return [];
    const points = corners(line, 0, line.glyphs[line.glyphs.length - 1].to).map(({ x, y }) => applyMatrix(toVisible, x, y));
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => height - point.y);
    const left = Math.min(...xs);
    const top = Math.min(...ys);
    const [first, second] = points;
    const { run } = line.glyphs.find((glyph) => !glyph.space) ?? line.glyphs[0];
    return [
      {
        id,
        text: lineParts(line).map((part) => part.text).join(''),
        left,
        top,
        width: Math.max(...xs) - left,
        height: Math.max(...ys) - top,
        angle: Math.round((Math.atan2(second.y - first.y, second.x - first.x) * 180) / Math.PI) + 0,
        fontSize: line.size,
        family: run.font.family,
        bold: run.font.bold,
        italic: run.font.italic,
        color: run.color,
        scanned: line.glyphs.every((glyph) => glyph.run.invisible),
      },
    ];
  });
}

// --- Uygulama ---------------------------------------------------------------------------------

interface KnownGlyph {
  bytes: Uint8Array;
  /** Yazı boyutu ve yatay ölçek 1 iken genişlik. */
  width: number;
}

interface Piece {
  /** TJ dizisine yazılacak kodlanmış metin; null: yalnızca boşluk bırakılır. */
  code: string | null;
  name: PDFName | null;
  text: string;
  width: number;
}

const hex = (bytes: Uint8Array) => `<${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}>`;

export interface TextEditResult {
  /** Sayfada eklenmesi ve çıkması beklenen karakterler; sonuç bununla doğrulanır. */
  removed: string[];
  added: string[];
  /** Sayfanın üstüne, ham düzlemde yazılacak komutlar. */
  operators: string[];
  fonts: Map<PDFName, PDFRef>;
}

export class TextEditor {
  private readonly glyphs = new Map<PDFObject, Map<string, KnownGlyph>>();
  private readonly names = new Map<PDFObject, PDFName>();
  private readonly result: TextEditResult = { removed: [], added: [], operators: [], fonts: new Map() };
  private readonly removals = new Map<number, Removal>();

  constructor(
    private readonly doc: PDFDocument,
    private readonly page: PDFPage,
    private readonly text: PageText,
    private readonly substitutes: FlowFonts,
  ) {
    for (const run of text.runs) {
      const font = text.shows[run.op].font;
      if (!font || text.glyphLengths[run.op] === 0) continue;
      let known = this.glyphs.get(font);
      if (!known) this.glyphs.set(font, (known = new Map()));
      const scale = Math.abs(run.fontSize * run.horizontal) * Math.hypot(run.matrix[0], run.matrix[1]);
      for (const glyph of run.glyphs) if (glyph.text && !known.has(glyph.text) && scale > 0) known.set(glyph.text, { bytes: this.bytesOf(run.op, glyph.index), width: glyph.advance / scale });
    }
  }

  private bytesOf(op: number, index: number): Uint8Array {
    const length = this.text.glyphLengths[op];
    let at = index * length;
    for (const part of this.text.shows[op].strings) {
      if (at < part.length) return part.subarray(at, at + length);
      at -= part.length;
    }
    throw new PdfEngineError('TEXT_NOT_EDITABLE', { reason: 'structure' });
  }

  private remove(glyph: LineGlyph): void {
    for (const { op, index, shift } of [{ op: glyph.run.op, index: glyph.index, shift: glyph.shift }, ...glyph.copies]) {
      if (this.text.glyphLengths[op] === 0) throw new PdfEngineError('TEXT_NOT_EDITABLE', { reason: 'font' });
      let removal = this.removals.get(op);
      if (!removal) this.removals.set(op, (removal = new Map()));
      if (removal.has(index)) continue;
      removal.set(index, shift);
      this.result.removed.push(glyph.text);
    }
  }

  private originalName(font: PDFObject): PDFName {
    let name = this.names.get(font);
    if (!name) {
      name = uniqueName('LexAsil');
      this.names.set(font, name);
      this.result.fonts.set(name, font instanceof PDFRef ? font : this.doc.context.register(font instanceof PDFDict ? font.clone(this.doc.context) : font));
    }
    return name;
  }

  /** Metni belgenin kendi yazı tipiyle yazar; bir harf bile yoksa null. */
  private inOriginal(text: string, run: TextRun, space: number): Piece[] | null {
    const font = this.text.shows[run.op].font;
    const known = font && this.glyphs.get(font);
    if (!font || !known || run.invisible) return null;
    const pieces: Piece[] = [];
    for (const char of text) {
      const glyph = known.get(char);
      if (char === ' ') pieces.push({ code: glyph ? hex(glyph.bytes) : null, name: this.originalName(font), text: ' ', width: space });
      else if (!glyph) return null;
      else pieces.push({ code: hex(glyph.bytes), name: this.originalName(font), text: char, width: glyph.width });
    }
    return pieces;
  }

  private async canSubstitute(parts: readonly { text: string }[], run: TextRun): Promise<boolean> {
    const text = parts.map((part) => part.text).join('');
    const face = { family: run.font.family, bold: run.font.bold, italic: run.font.italic };
    await this.substitutes.prepareText(text, face);
    return this.substitutes.supports(text, face);
  }

  private async inSubstitute(text: string, run: TextRun, space: number): Promise<Piece[]> {
    const style: TextStyle = { family: run.font.family, bold: run.font.bold, italic: run.font.italic, size: 1, color: run.color, underline: false, strike: false, highlight: null, raise: null };
    await this.substitutes.prepareText(text, style);
    return this.substitutes.split(text, style).flatMap((part) => {
      const { font, name } = this.substitutes.get(part.style);
      this.result.fonts.set(name, font.ref);
      return [...part.text].map((char) => ({ code: String(font.encodeText(char) as PDFHexString), name, text: char, width: char === ' ' ? space : font.widthOfTextAtSize(char, 1) }));
    });
  }

  /** Harfleri, her birinin yeri belli olacak biçimde tek metin bloğunda yazar. */
  private show(line: TextLine, run: TextRun, from: number, pieces: readonly Piece[], natural: (piece: Piece) => number, rise = 0): void {
    const scale = Math.hypot(run.matrix[2], run.matrix[3]);
    const stretch = scale > 0 ? (Math.hypot(run.matrix[0], run.matrix[1]) * run.horizontal) / scale : 1;
    const size = run.size;
    const up = upOf(line);
    let along = from;
    for (let i = 0; i < pieces.length; ) {
      const { name } = pieces[i];
      const parts: string[] = [];
      const start = along;
      for (; i < pieces.length && pieces[i].name === name; i++) {
        const piece = pieces[i];
        const own = piece.code ? natural(piece) : 0;
        if (piece.code) parts.push(piece.code);
        const extra = piece.width - own;
        if (Math.abs(extra) > 0.0005) parts.push(formatNumber(-extra * 1000));
        along += piece.width * size * stretch;
      }
      if (!name) continue;
      const x = line.origin.x + line.dir.x * start - line.dir.y * rise;
      const y = line.origin.y + line.dir.y * start + line.dir.x * rise;
      const matrix = [line.dir.x * stretch, line.dir.y * stretch, up.x, up.y, x, y].map(formatNumber).join(' ');
      this.result.operators.push(`BT 0 Tc 0 Tw 100 Tz 0 Ts 0 Tr ${rgbOperator(run.color)} ${name} ${formatNumber(size)} Tf ${matrix} Tm [${parts.join(' ')}] TJ ET`);
    }
  }

  async apply(edit: LineEdit): Promise<void> {
    const line = this.text.lines[edit.id];
    if (!line) throw new PdfEngineError('TEXT_NOT_EDITABLE', { reason: 'line' });
    const parts = lineParts(line);
    const original = parts.map((part) => part.text).join('');
    if (original !== edit.original) throw new PdfEngineError('TEXT_NOT_EDITABLE', { reason: 'line' });
    const next = edit.text.replace(/\s+/g, ' ').trimEnd();
    if (next === original) return;
    const reference = line.glyphs.find((glyph) => !glyph.space) ?? line.glyphs[0];
    const scanned = line.glyphs.every((glyph) => glyph.run.invisible);

    if (scanned) {
      // Yazının kendisi görüntünün içinde: OCR katmanı silinir, görüntü o satırda kapatılır.
      for (const glyph of line.glyphs) this.remove(glyph);
      const end = line.glyphs[line.glyphs.length - 1].to;
      const box = corners(line, -line.size * 0.1, end + line.size * 0.1);
      this.result.operators.push(`${rgbOperator(edit.cover ?? '#ffffff')} ${box.map((point, index) => `${formatNumber(point.x)} ${formatNumber(point.y)} ${index === 0 ? 'm' : 'l'}`).join(' ')} h f`);
      if (next.trim()) await this.write(line, next, { ...reference.run, invisible: false, color: '#000000' }, 0, 0.25);
      return;
    }

    // Baştan ve sondan değişmeyen harfler yerinde kalır.
    const lengths = parts.map((part) => part.text.length);
    let head = 0;
    for (let used = 0; head < parts.length && next.startsWith(original.slice(0, used + lengths[head])); head++) used += lengths[head];
    let tail = parts.length;
    for (let used = 0; tail > head; tail--) {
      const size = used + lengths[tail - 1];
      const before = parts.slice(0, head).reduce((sum, part) => sum + part.text.length, 0);
      if (size > next.length - before || !next.endsWith(original.slice(original.length - size))) break;
      used = size;
    }
    const middleOf = () => next.slice(parts.slice(0, head).reduce((sum, part) => sum + part.text.length, 0), next.length - parts.slice(tail).reduce((sum, part) => sum + part.text.length, 0));
    const gaps = line.glyphs.flatMap((glyph, index) => {
      const after = line.glyphs[index + 1];
      if (glyph.space || !after) return [];
      const following = after.space ? line.glyphs[index + 2] : after;
      return following && !following.space && (after.space || following.from - glyph.to > line.size * 0.16) ? [following.from - glyph.to] : [];
    });
    const stretchOf = (run: TextRun) => {
      const scale = Math.hypot(run.matrix[2], run.matrix[3]);
      return scale > 0 ? (Math.hypot(run.matrix[0], run.matrix[1]) * run.horizontal) / scale : 1;
    };
    // Yeni harflerin biçimi: yerine geçtikleri ilk harf, yoksa hemen önceki harf.
    const solid = (list: typeof parts) => list.flatMap((part) => (part.glyph && !part.glyph.space ? [part.glyph] : []));
    const nearest: LineGlyph = solid(parts.slice(head, tail))[0] ?? solid(parts.slice(0, head)).pop() ?? reference;
    const { run } = nearest;
    // Ortalama sözcük aralığı: iki yana yaslı satırda yeni sözcükler de aynı aralıkla durur.
    const space = gaps.length > 0 ? gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length / (run.size * stretchOf(run)) : 0.25;
    let pieces = this.inOriginal(middleOf(), run, space);
    if (!pieces) {
      // Harf belgenin yazı tipinde yok: sözcüğün tamamı benzer yazı tipiyle yazılsın, içinde tip değişmesin.
      // Biçimi ya da rengi başka olan komşu harfe dokunulmaz.
      const same = ({ text, glyph }: (typeof parts)[number]) => text !== ' ' && glyph !== null && glyph.run.font.id === run.font.id && glyph.run.color === run.color && glyph.run.size === run.size;
      const inner = { head, tail };
      while (head > 0 && same(parts[head - 1])) head--;
      while (tail < parts.length && same(parts[tail])) tail++;
      // Benzer yazı tipi komşu harfleri çizemiyorsa (ör. Çince) onlar olduğu gibi kalır.
      if (!(await this.canSubstitute(parts.slice(head, inner.head), run)) || !(await this.canSubstitute(parts.slice(inner.tail, tail), run))) ({ head, tail } = inner);
      pieces = await this.inSubstitute(middleOf(), run, space);
    }
    const last = line.glyphs[line.glyphs.length - 1].to;
    const fromOf = (index: number): number => {
      const glyph = parts[index]?.glyph;
      if (glyph) return glyph.from;
      return index >= parts.length ? last : (parts[index - 1]?.glyph?.to ?? 0);
    };
    let start = fromOf(head);
    for (const part of parts.slice(head, tail)) if (part.glyph) this.remove(part.glyph);
    const width = pieces.reduce((sum, piece) => sum + piece.width, 0) * run.size * stretchOf(run);
    const delta = start + width - fromOf(tail);
    const rest = parts.slice(tail);
    const spaces = rest.filter((part) => part.text === ' ').length;
    const align = this.alignment(line);
    // İki yana yaslı satırda fark sözcük aralarına dağıtılır; satırın sonu yerinden oynamaz.
    const absorb = align === 'justify' && spaces > 0 && delta / spaces < line.size * 0.1 && delta / spaces > -line.size * 0.4;
    // Sağa ya da ortaya hizalı satır, değişince de hizalı kalsın: baştaki harfler geriye kayar.
    const back = next.trim() === '' ? 0 : align === 'right' ? -delta : align === 'center' ? -delta / 2 : 0;
    start += back;
    if (pieces.length > 0) {
      this.result.added.push(...pieces.map((piece) => piece.text));
      this.show(line, run, start, pieces, this.naturalWidth(pieces, run), nearest.rise);
    }
    if (Math.abs(delta) < line.size * 0.01) return;
    let passed = 0;
    const groups: { run: TextRun; glyphs: LineGlyph[]; shift: number }[] = [];
    let joined = false;
    for (const [index, part] of [...parts.slice(0, head), ...rest].entries()) {
      const leading = index < head;
      const shift: number = leading ? back : absorb ? delta * (1 - passed / spaces) : delta + back;
      if (!leading && part.text === ' ') passed++;
      if (index === head) joined = false;
      if (!part.glyph || Math.abs(shift) < 0.001) {
        joined = false;
        continue;
      }
      const group = groups[groups.length - 1];
      if (joined && group.run === part.glyph.run && group.shift === shift) group.glyphs.push(part.glyph);
      else groups.push({ run: part.glyph.run, glyphs: [part.glyph], shift });
      joined = true;
      this.remove(part.glyph);
      this.result.added.push(part.glyph.text);
    }
    for (const group of groups) this.moveGlyphs(line, group);
  }

  /** Satırın hizası, sayfadaki öteki satırların kenarlarına bakılarak anlaşılır. */
  private alignment(line: TextLine): 'left' | 'right' | 'center' | 'justify' {
    const edges = (item: TextLine) => {
      const from = item.origin.x * line.dir.x + item.origin.y * line.dir.y;
      return { from, to: from + item.glyphs[item.glyphs.length - 1].to };
    };
    const own = edges(line);
    const others = this.text.lines.filter((item) => item !== line && item.dir.x * line.dir.x + item.dir.y * line.dir.y > 0.999).map(edges);
    const near = (a: number, b: number) => Math.abs(a - b) < 0.8;
    const count = (test: (item: { from: number; to: number }) => boolean) => others.filter(test).length;
    const left = count((item) => near(item.from, own.from));
    const right = count((item) => near(item.to, own.to));
    // Tutar sütunu: boyları eşit sayılar iki yana yaslı sanılmasın.
    const text = line.glyphs.map((glyph) => glyph.text).join('');
    if (right >= 1 && /\d/.test(text) && !/\p{L}{4}/u.test(text)) return 'right';
    if (right >= 2 && right > left) {
      // Sağ kenar ortaksa: satırların başı da ortaksa iki yana yaslıdır, değilse sağa.
      const partners = others.filter((item) => near(item.to, own.to));
      const shared = partners.filter((item) => partners.some((other) => other !== item && near(other.from, item.from))).length;
      return left > 0 || shared > partners.length / 2 ? 'justify' : 'right';
    }
    if (right >= 1 && left >= 1) return 'justify';
    if (left === 0) {
      const frame = pageFrame(this.page);
      const middle = (own.from + own.to) / 2;
      const center = (frame.x + frame.width / 2) * line.dir.x + (frame.y + frame.height / 2) * line.dir.y;
      if (Math.abs(middle - center) < 2 || count((item) => near((item.from + item.to) / 2, middle)) >= 1) return 'center';
    }
    return 'left';
  }

  private naturalWidth(pieces: readonly Piece[], run: TextRun): (piece: Piece) => number {
    const font = this.text.shows[run.op].font;
    const known = font ? this.glyphs.get(font) : undefined;
    const original = font ? this.names.get(font) : undefined;
    return (piece) => {
      if (piece.text !== ' ') return piece.width;
      if (piece.name === original) return known?.get(' ')?.width ?? 0;
      return this.substitutes.widthByName(piece.name, ' ');
    };
  }

  private async write(line: TextLine, text: string, run: TextRun, from: number, space: number): Promise<void> {
    const pieces = await this.inSubstitute(text, run, space);
    this.result.added.push(...pieces.map((piece) => piece.text));
    this.show(line, run, from, pieces, (piece) => (piece.text === ' ' ? this.substitutes.widthByName(piece.name, ' ') : piece.width));
  }

  /** Değişmeyen harfleri kendi yazı tipiyle, kaydırılmış yerine yeniden yazar. */
  private moveGlyphs(line: TextLine, { run, glyphs, shift }: { run: TextRun; glyphs: LineGlyph[]; shift: number }): void {
    const font = this.text.shows[run.op].font;
    if (!font) throw new PdfEngineError('TEXT_NOT_EDITABLE', { reason: 'font' });
    const name = this.originalName(font);
    const unit = Math.abs(run.fontSize * run.horizontal) * Math.hypot(run.matrix[0], run.matrix[1]);
    const parts: string[] = [];
    glyphs.forEach((glyph, index) => {
      parts.push(hex(this.bytesOf(run.op, glyph.index)));
      const next = glyphs[index + 1];
      if (!next) return;
      const extra = (next.from - glyph.to) / unit;
      if (Math.abs(extra) > 0.0005) parts.push(formatNumber(-extra * 1000));
    });
    const [first] = glyphs;
    const x = first.x + line.dir.x * shift;
    const y = first.y + line.dir.y * shift;
    const matrix = [run.matrix[0], run.matrix[1], run.matrix[2], run.matrix[3], x, y].map(formatNumber).join(' ');
    this.result.operators.push(
      `BT 0 Tc 0 Tw ${formatNumber(run.horizontal * 100)} Tz 0 Ts ${run.invisible ? 3 : 0} Tr ${rgbOperator(run.color)} ${name} ${formatNumber(run.fontSize)} Tf ${matrix} Tm [${parts.join(' ')}] TJ ET`,
    );
  }

  finish(removedLines: readonly string[]): TextEditResult {
    removeGlyphs(this.doc, this.page, this.text.root, this.removals, this.text.glyphLengths);
    scrubStructure(this.doc, removedLines);
    return this.result;
  }
}

function rgbOperator(color: string): string {
  return `${[1, 3, 5].map((at) => formatNumber((Number.parseInt(color.slice(at, at + 2), 16) || 0) / 255)).join(' ')} rg`;
}
