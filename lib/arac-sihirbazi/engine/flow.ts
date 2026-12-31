import {
  concatTransformationMatrix,
  drawObject,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFOperator,
  PDFOperatorNames,
  PDFRef,
  popGraphicsState,
  pushGraphicsState,
  rectangle,
  type PDFDocument,
  type PDFFont,
  type PDFImage,
} from 'pdf-lib';
import { faceFit, fontKey, FONT_METRICS, type FaceFit, type FaceFamily, type FontFace } from './document-fonts';
import { embedFace } from './fonts';
import type { Size } from './geometry';
import { assertPageLimit } from './limits';
import { percentOf } from './runtime';

// Akan metni sayfalara dizen motor: satır kırma, iki yana yaslama, sekme, liste, tablo, üst/alt bilgi.
// Word → PDF ve Metin → PDF bunu kullanır. Ölçüler puntodur; y ekseni sayfanın ÜSTÜNDEN aşağı sayılır.

export interface TextStyle extends FontFace {
  /** Elimizde olmayan yazı tipinin belgedeki adı; `family` en yakın benzeridir. */
  missing?: string;
  size: number;
  /** #rrggbb */
  color: string;
  underline: boolean;
  strike: boolean;
  highlight: string | null;
  raise: 'super' | 'sub' | null;
}

export type Inline =
  | { kind: 'text'; text: string; style: TextStyle; field?: 'page' | 'pages' }
  | { kind: 'tab'; style: TextStyle }
  | { kind: 'break'; style: TextStyle }
  | { kind: 'pageBreak'; style: TextStyle }
  | { kind: 'image'; image: number; width: number; height: number; style: TextStyle };

export interface TabStop {
  position: number;
  align: 'left' | 'center' | 'right';
  leader: string | null;
}

export interface Border {
  width: number;
  color: string;
}
export interface Borders {
  top: Border | null;
  right: Border | null;
  bottom: Border | null;
  left: Border | null;
}

export interface Paragraph {
  kind: 'paragraph';
  inlines: Inline[];
  align: 'left' | 'center' | 'right' | 'justify';
  left: number;
  right: number;
  /** Negatifse asılı girinti. */
  firstLine: number;
  before: number;
  after: number;
  line: { rule: 'auto' | 'exact' | 'atLeast'; value: number };
  tabs: TabStop[];
  pageBreakBefore: boolean;
  keepNext: boolean;
  shade: string | null;
  borders: Borders | null;
  /** Boş paragrafın yüksekliği bu biçimden gelir. */
  mark: TextStyle;
}

export interface TableCell {
  blocks: Block[];
  span: number;
  merge: 'start' | 'continue' | null;
  borders: Borders;
  shade: string | null;
  vertical: 'top' | 'center' | 'bottom';
  padding: { top: number; right: number; bottom: number; left: number };
}
export interface TableRow {
  cells: TableCell[];
  /** Soldan atlanan sütun sayısı. */
  skip: number;
  height: number;
  header: boolean;
  keepTogether: boolean;
}
export interface Table {
  kind: 'table';
  widths: number[];
  /** Sabit düzende sütun, içeriği sığmasa da genişlemez. */
  fixed: boolean;
  rows: TableRow[];
  align: 'left' | 'center' | 'right';
  left: number;
}
export type Block = Paragraph | Table;

export interface FlowSection {
  page: Size;
  margins: { top: number; right: number; bottom: number; left: number; header: number; footer: number };
  header: Block[];
  footer: Block[];
  /** İlk sayfanın ayrı üst/alt bilgisi varsa. */
  first: { header: Block[]; footer: Block[] } | null;
  blocks: Block[];
}

const DEFAULT_TAB = 35.4;
const SUBSTITUTES: Record<string, string> = { '\u2010': '-', '\u2011': '-', '\u2028': ' ', '\u2029': ' ', '✓': '√', '✔': '√', '☐': '□', '☑': '■', '☒': '■', '\uf0b7': '•' };

// --- Yazı tipleri ------------------------------------------------------------------------------

interface LoadedFont {
  font: PDFFont;
  name: PDFName;
  characters: Set<number>;
  fit: FaceFit | null;
}

export class FlowFonts {
  private readonly loaded = new Map<string, LoadedFont>();
  /** Hiçbir yazı tipinde bulunmayan karakter "□" ile değiştirildiyse true. */
  missing = false;
  /** Yazıda kullanılan ama elimizde olmayan yazı tipleri. */
  readonly unavailable = new Set<string>();

  constructor(
    private readonly doc: PDFDocument,
    private readonly prefix = 'LexF',
  ) {}

  private async load(face: FontFace): Promise<LoadedFont> {
    const key = fontKey(face);
    let entry = this.loaded.get(key);
    if (!entry) {
      const font = await embedFace(this.doc, face);
      entry = { font, name: PDFName.of(`${this.prefix}${this.loaded.size + 1}`), characters: new Set(font.getCharacterSet()), fit: faceFit(face) };
      this.loaded.set(key, entry);
    }
    return entry;
  }

  /** Tek satırlık metnin yazı tiplerini yükler. */
  async prepareText(text: string, style: FontFace & { missing?: string }): Promise<void> {
    if (style.missing && text.trim()) this.unavailable.add(style.missing);
    const { characters } = await this.load(style);
    for (const char of new Set(text)) {
      const code = char.codePointAt(0) ?? 0;
      if (characters.has(code)) continue;
      const sans = await this.load({ ...style, family: 'sans' });
      if (!sans.characters.has(code)) await this.load(SYMBOL_FACE);
    }
  }

  /** Metnin tamamı yedekler dahil çizilebiliyor mu? Önce prepareText çağrılır. */
  supports(text: string, style: FontFace): boolean {
    const sets = [style, { ...style, family: 'sans' as const }, SYMBOL_FACE].flatMap((face) => this.loaded.get(fontKey(face))?.characters ?? []);
    return [...text].every((char) => sets.some((set) => set.has(char.codePointAt(0) ?? 0)));
  }

  /** Belgede geçen her yazı tipini, eksik karakterler için yedeğiyle birlikte yükler. */
  async prepare(blocks: readonly Block[]): Promise<void> {
    for (const block of blocks) {
      if (block.kind === 'table') {
        for (const row of block.rows) for (const cell of row.cells) await this.prepare(cell.blocks);
        continue;
      }
      await this.load(block.mark);
      for (const inline of block.inlines) {
        await this.prepareText(inline.kind === 'text' ? inline.text : '', inline.style);
      }
    }
  }

  get(face: FontFace): LoadedFont {
    const entry = this.loaded.get(fontKey(face));
    if (!entry) throw new Error('font-not-prepared');
    return entry;
  }

  /** Metni, her parçası çizilebilir yazı tipinde olacak biçimde böler. */
  split(text: string, style: TextStyle): { text: string; style: TextStyle }[] {
    const parts: { text: string; style: TextStyle }[] = [];
    const push = (value: string, family: FaceFamily) => {
      const last = parts[parts.length - 1];
      if (last && last.style.family === family) last.text += value;
      else parts.push({ text: value, style: family === style.family ? style : { ...style, family } });
    };
    const own = this.get(style).characters;
    const fallback = this.loaded.get(fontKey({ ...style, family: 'sans' }))?.characters;
    const symbols = this.loaded.get(fontKey(SYMBOL_FACE))?.characters;
    for (const char of text) {
      const code = char.codePointAt(0) ?? 0;
      if (own.has(code)) push(char, style.family);
      else if (fallback?.has(code)) push(char, 'sans');
      // ₺ yalnızca yedek yazı tipinde var; ötekiler için bildirilen yedek karakter kullanılır.
      else if (char === '₺' && symbols?.has(code)) push(char, 'symbol');
      else {
        for (const other of SUBSTITUTES[char] ?? '□') {
          if (!SUBSTITUTES[char]) this.missing = true;
          const has = own.has(other.codePointAt(0) ?? 0);
          if (has) push(other, style.family);
          else if (fallback?.has(other.codePointAt(0) ?? 0)) push(other, 'sans');
        }
      }
    }
    return parts;
  }

  /** Kaynak adı bilinen yazı tipinde metnin genişliği (1 punto). */
  widthByName(name: PDFName | null, text: string): number {
    for (const entry of this.loaded.values()) if (entry.name === name) return entry.font.widthOfTextAtSize(text, 1);
    return 0;
  }

  measure(text: string, style: TextStyle): number {
    const { font, fit } = this.get(style);
    if (!fit) return font.widthOfTextAtSize(text, drawnSize(style));
    return [...text].reduce((sum, char) => sum + this.advance(char, font, fit), 0) * drawnSize(style);
  }

  /** Harfin satırda kapladığı yer (em'e göre). */
  advance(char: string, font: PDFFont, fit: FaceFit): number {
    return fit.widthOf(char) ?? font.widthOfTextAtSize(char, 1) * fit.stretch;
  }
}

const SYMBOL_FACE: FontFace = { family: 'symbol', bold: false, italic: false };
const RAISED = 0.65;
/** Benzer harfin iki yanında toplam bırakılabilecek en büyük boşluk (em). */
const MAX_LETTER_GAP = 0.06;
const drawnSize = (style: TextStyle) => (style.raise ? style.size * RAISED : style.size);

// --- Çizim ------------------------------------------------------------------------------------

const num = (value: number) => PDFNumber.of(Math.round(value * 1000) / 1000);

function colorOperands(hex: string): PDFNumber[] {
  return [1, 3, 5].map((at) => num((Number.parseInt(hex.slice(at, at + 2), 16) || 0) / 255));
}

/** Tek sayfanın çizim komutları. */
class Painter {
  readonly operators: PDFOperator[] = [];
  /** Bu sayfada gerçekten kullanılanlar; sayfa ayrı çıkarılırsa diğerlerini taşımaz. */
  readonly used = new Map<PDFName, { kind: 'font' | 'image'; ref: PDFRef }>();
  constructor(
    private readonly doc: PDFDocument,
    readonly page: Size,
    readonly fonts: FlowFonts,
    readonly images: readonly ({ name: PDFName; ref: PDFRef } | null)[],
  ) {}

  rect(x: number, top: number, width: number, height: number, color: string): void {
    if (width <= 0 || height <= 0) return;
    this.operators.push(
      PDFOperator.of(PDFOperatorNames.NonStrokingColorRgb, colorOperands(color)),
      rectangle(x, this.page.height - top - height, width, height),
      PDFOperator.of(PDFOperatorNames.FillNonZero),
    );
  }

  borders(x: number, top: number, width: number, height: number, borders: Borders): void {
    const { top: t, right: r, bottom: b, left: l } = borders;
    if (t) this.rect(x - t.width / 2, top - t.width / 2, width + t.width, t.width, t.color);
    if (b) this.rect(x - b.width / 2, top + height - b.width / 2, width + b.width, b.width, b.color);
    if (l) this.rect(x - l.width / 2, top, l.width, height, l.color);
    if (r) this.rect(x + width - r.width / 2, top, r.width, height, r.color);
  }

  /** Aynı biçimdeki parçaları tek komutla yazar; boşluklara `gap` eklenir (iki yana yaslama). */
  text(x: number, baseline: number, parts: readonly string[], style: TextStyle, gap: number): void {
    const { font, name, fit } = this.fonts.get(style);
    this.used.set(name, { kind: 'font', ref: font.ref });
    const size = drawnSize(style);
    const shows = fit ? this.fitted(parts, font, fit, gap / size) : [];
    const array = this.doc.context.obj([]);
    for (const part of fit ? [] : parts) {
      array.push(font.encodeText(part) as PDFHexString);
      if (gap !== 0 && part === ' ') array.push(num((-gap / size) * 1000));
    }
    const rise = style.raise === 'super' ? style.size * 0.35 : style.raise === 'sub' ? -style.size * 0.12 : 0;
    this.operators.push(
      PDFOperator.of(PDFOperatorNames.BeginText),
      PDFOperator.of(PDFOperatorNames.NonStrokingColorRgb, colorOperands(style.color)),
      PDFOperator.of(PDFOperatorNames.SetFontAndSize, [name, num(size)]),
      PDFOperator.of(PDFOperatorNames.SetTextMatrix, [num(1), num(0), num(0), num(1), num(x), num(this.page.height - baseline + rise)]),
      ...(fit ? shows : [PDFOperator.of(PDFOperatorNames.ShowTextAdjusted, [array])]),
      PDFOperator.of(PDFOperatorNames.EndText),
    );
  }

  /** Benzer harfleri çizer; her sonraki harf asıl yazı tipindeki yerinden başlar. */
  private fitted(parts: readonly string[], font: PDFFont, fit: FaceFit, gap: number): PDFOperator[] {
    const operators: PDFOperator[] = [];
    let array = this.doc.context.obj([]);
    let current = 0;
    for (const char of parts.join('')) {
      const own = font.widthOfTextAtSize(char, 1);
      const advance = this.fonts.advance(char, font, fit);
      // Harf aralığı açılırsa metin kopyalanırken araya boşluk girer; fark büyükse harfin kendisi ölçeklenir.
      const stretch = own > 0 ? Math.max((advance - MAX_LETTER_GAP) / own, Math.min((advance + MAX_LETTER_GAP) / own, fit.stretch)) : fit.stretch;
      const percent = Math.round(stretch * 1000) / 10;
      if (percent !== current) {
        array = this.doc.context.obj([]);
        operators.push(PDFOperator.of(PDFOperatorNames.SetTextHorizontalScaling, [num(percent)]), PDFOperator.of(PDFOperatorNames.ShowTextAdjusted, [array]));
        current = percent;
      }
      // Kalan boşluğun yarısı harfin soluna, yarısı sağına düşer.
      const side = (own - advance / (percent / 100)) * 500;
      array.push(num(side));
      array.push(font.encodeText(char) as PDFHexString);
      array.push(num(side - (char === ' ' ? (gap / percent) * 100000 : 0)));
    }
    return [...operators, PDFOperator.of(PDFOperatorNames.SetTextHorizontalScaling, [num(100)])];
  }

  image(index: number, x: number, top: number, width: number, height: number): void {
    const image = this.images[index];
    if (!image) return;
    this.used.set(image.name, { kind: 'image', ref: image.ref });
    this.operators.push(
      pushGraphicsState(),
      concatTransformationMatrix(width, 0, 0, height, x, this.page.height - top - height),
      drawObject(image.name),
      popGraphicsState(),
    );
  }
}

/** Sayfaya konan en küçük dikey parça: bir satır ya da bir tablo satırı. */
interface Slab {
  height: number;
  draw: (painter: Painter, x: number, top: number) => void;
  /** Sonraki parçayla aynı sayfada kalsın. */
  keep?: boolean;
  /** Sayfa başına gelirse yüksekliği sayılmaz (paragraf öncesi boşluk). */
  gap?: boolean;
  breakBefore?: boolean;
  split?: (available: number) => [Slab, Slab] | null;
  /** Tablo sonraki sayfaya taşınca yinelenen başlık satırları. */
  repeat?: readonly Slab[];
}

// --- Paragraf ---------------------------------------------------------------------------------

interface WordAtom {
  type: 'word' | 'space';
  text: string;
  style: TextStyle;
  width: number;
}
interface TabAtom {
  type: 'tab';
  style: TextStyle;
  width: number;
  leader: string | null;
}
type Atom = WordAtom | TabAtom | { type: 'image'; image: number; height: number; style: TextStyle; width: number };

interface Line {
  atoms: Atom[];
  /** Satır sonu komutuyla ya da paragrafla bitti: iki yana yaslanmaz. */
  last: boolean;
  breakAfter: boolean;
  start: number;
  available: number;
}

const contentWidth = (atoms: readonly Atom[]) => atoms.reduce((sum, atom) => sum + atom.width, 0);

/** Uzun sözcüğü satıra sığan parçalara böler (ör. uzun bağlantı). */
function chop(fonts: FlowFonts, atom: WordAtom, width: number): Atom[] {
  const pieces: Atom[] = [];
  let text = '';
  for (const char of atom.text) {
    if (text && fonts.measure(text + char, atom.style) > width) {
      pieces.push({ ...atom, text, width: fonts.measure(text, atom.style) });
      text = '';
    }
    text += char;
  }
  if (text) pieces.push({ ...atom, text, width: fonts.measure(text, atom.style) });
  return pieces;
}

function breakLines(paragraph: Paragraph, width: number, fonts: FlowFonts, field: (name: 'page' | 'pages') => string): Line[] {
  const lines: Line[] = [];
  const lineStart = () => paragraph.left + (lines.length === 0 ? paragraph.firstLine : 0);
  const room = () => Math.max(20, width - paragraph.right - lineStart());
  let atoms: Atom[] = [];
  let used = 0;
  /** Sağa/ortaya hizalı sekme: ardından gelen metin sekmenin genişliğinden yer. */
  let pending: { tab: TabAtom; share: number } | null = null;

  const finish = (last: boolean, breakAfter = false) => {
    while (atoms.length > 0 && atoms[atoms.length - 1].type === 'space') atoms.pop();
    lines.push({ atoms, last, breakAfter, start: lineStart(), available: room() });
    atoms = [];
    used = 0;
    pending = null;
  };
  const add = (atom: Atom) => {
    atoms.push(atom);
    used += atom.width;
    if (pending) {
      const taken = Math.min(pending.tab.width, atom.width * pending.share);
      pending.tab.width -= taken;
      used -= taken;
    }
  };

  // Aralarında boşluk olmayan parçalar (biçimi değişen sözcük) birlikte taşınır.
  let word: Atom[] = [];
  const flush = () => {
    if (word.length === 0) return;
    const size = contentWidth(word);
    const slack = pending ? Math.min(pending.tab.width, size * pending.share) : 0;
    if (atoms.length > 0 && used + size - slack > room() + 0.01) finish(false);
    if (size > room()) {
      for (const atom of word) {
        for (const piece of atom.type === 'word' ? chop(fonts, atom, room()) : [atom]) {
          if (atoms.length > 0 && used + piece.width > room() + 0.01) finish(false);
          add(piece);
        }
      }
    } else for (const atom of word) add(atom);
    word = [];
  };

  for (const inline of paragraph.inlines) {
    switch (inline.kind) {
      case 'text': {
        const text = inline.field ? field(inline.field) : inline.text;
        for (const part of fonts.split(text, inline.style)) {
          for (const token of part.text.match(/ |[^ -]*-|[^ -]+/g) ?? []) {
            if (token === ' ') {
              flush();
              add({ type: 'space', text: ' ', style: part.style, width: fonts.measure(' ', part.style) });
            } else {
              word.push({ type: 'word', text: token, style: part.style, width: fonts.measure(token, part.style) });
              if (token.endsWith('-') && token.length > 1) flush();
            }
          }
        }
        break;
      }
      case 'image': {
        const scale = Math.min(1, room() / inline.width);
        word.push({ type: 'image', image: inline.image, style: inline.style, width: inline.width * scale, height: inline.height * scale });
        break;
      }
      case 'tab': {
        flush();
        const at = lineStart() + used;
        // Asılı girintide girinti kendisi de bir sekme durağıdır (liste numarasından sonraki yer).
        const stops = [...paragraph.tabs, ...(paragraph.firstLine < 0 && lines.length === 0 ? [{ position: paragraph.left, align: 'left' as const, leader: null }] : [])]
          .filter((stop) => stop.position > at + 0.5)
          .sort((a, b) => a.position - b.position);
        const stop = stops[0] ?? { position: (Math.floor((at + 0.5) / DEFAULT_TAB) + 1) * DEFAULT_TAB, align: 'left' as const, leader: null };
        const end = Math.min(stop.position, width - paragraph.right);
        if (end <= at) {
          finish(false);
          break;
        }
        const tab: TabAtom = { type: 'tab', style: inline.style, width: end - at, leader: stop.leader };
        pending = null;
        add(tab);
        if (stop.align !== 'left') pending = { tab, share: stop.align === 'right' ? 1 : 0.5 };
        break;
      }
      case 'break':
        flush();
        finish(true);
        break;
      case 'pageBreak':
        flush();
        finish(true, true);
        break;
    }
  }
  flush();
  // Sayfa sonuyla biten paragraf yeni sayfada boş satır bırakmaz.
  if (atoms.length > 0 || lines.length === 0 || !lines[lines.length - 1].breakAfter) finish(true);
  return lines;
}

function lineMetrics(line: Line, paragraph: Paragraph): { height: number; baseline: number } {
  let ascent = 0;
  let descent = 0;
  let gap = 0;
  const styles = line.atoms.length > 0 ? line.atoms : [{ type: 'space' as const, style: paragraph.mark }];
  for (const atom of styles) {
    if (atom.type === 'image') {
      ascent = Math.max(ascent, atom.height);
      continue;
    }
    const metrics = FONT_METRICS[atom.style.family];
    ascent = Math.max(ascent, metrics.ascent * atom.style.size);
    descent = Math.max(descent, metrics.descent * atom.style.size);
    gap = Math.max(gap, metrics.gap * atom.style.size);
  }
  const natural = ascent + descent + gap;
  const { rule, value } = paragraph.line;
  // Satır aralığı katı görseli büyütmez.
  const hasImage = line.atoms.some((atom) => atom.type === 'image');
  if (rule === 'exact' && !hasImage) return { height: value, baseline: value - (value - ascent - descent) / 2 - descent };
  const height = rule === 'auto' ? natural * (hasImage ? 1 : value) : Math.max(natural, value);
  return { height, baseline: height - descent - gap };
}

function drawLine(painter: Painter, line: Line, paragraph: Paragraph, x: number, baseline: number, top: number, height: number): void {
  const extra = line.available - contentWidth(line.atoms);
  let gap = 0;
  let left = x + line.start;
  if (paragraph.align === 'center') left += Math.max(0, extra / 2);
  else if (paragraph.align === 'right') left += Math.max(0, extra);
  else if (paragraph.align === 'justify' && !line.last) {
    const from = line.atoms.map((atom) => atom.type).lastIndexOf('tab') + 1;
    const spaces = line.atoms.slice(from).filter((atom) => atom.type === 'space').length;
    if (spaces > 0 && extra > 0) gap = extra / spaces;
  }
  const lastTab = line.atoms.map((atom) => atom.type).lastIndexOf('tab');
  for (let i = 0; i < line.atoms.length; ) {
    const atom = line.atoms[i];
    if (atom.type === 'image') {
      painter.image(atom.image, left, baseline - atom.height, atom.width, atom.height);
      left += atom.width;
      i++;
      continue;
    }
    if (atom.type === 'tab') {
      if (atom.leader && atom.width > 0) {
        const step = painter.fonts.measure(atom.leader, atom.style);
        const count = step > 0 ? Math.floor((atom.width - 2) / step) : 0;
        if (count > 0) painter.text(left + atom.width - count * step - 1, baseline, [atom.leader.repeat(count)], { ...atom.style, underline: false }, 0);
      }
      if (atom.style.underline) painter.rect(left, baseline + atom.style.size * 0.1, atom.width, Math.max(0.5, atom.style.size / 18), atom.style.color);
      left += atom.width;
      i++;
      continue;
    }
    const spread = i > lastTab ? gap : 0;
    const parts: string[] = [];
    let width = 0;
    let j = i;
    for (; j < line.atoms.length; j++) {
      const next = line.atoms[j];
      if ((next.type !== 'word' && next.type !== 'space') || next.style !== atom.style) break;
      parts.push(next.text);
      width += next.width + (next.type === 'space' ? spread : 0);
    }
    const { style } = atom;
    if (style.highlight) painter.rect(left, top, width, height, style.highlight);
    painter.text(left, baseline, parts, style, spread);
    if (style.underline) painter.rect(left, baseline + style.size * 0.1, width, Math.max(0.5, style.size / 18), style.color);
    if (style.strike) painter.rect(left, baseline - style.size * 0.28, width, Math.max(0.5, style.size / 20), style.color);
    left += width;
    i = j;
  }
}

function paragraphSlabs(paragraph: Paragraph, width: number, fonts: FlowFonts, field: (name: 'page' | 'pages') => string): Slab[] {
  const lines = breakLines(paragraph, width, fonts, field);
  const slabs: Slab[] = [];
  if (paragraph.before > 0) slabs.push({ height: paragraph.before, draw: () => {}, gap: true, keep: true });
  let breakNext = paragraph.pageBreakBefore;
  lines.forEach((line, index) => {
    const { height, baseline } = lineMetrics(line, paragraph);
    const boxLeft = paragraph.left + Math.min(0, paragraph.firstLine);
    const boxWidth = width - paragraph.right - boxLeft;
    slabs.push({
      height,
      breakBefore: breakNext,
      // Dul/yetim denetimi: paragrafın ilk iki ve son iki satırı ayrılmaz.
      keep: (lines.length > 1 && (index === 0 || index === lines.length - 2)) || (index === lines.length - 1 && paragraph.keepNext),
      draw: (painter, x, top) => {
        if (paragraph.shade) painter.rect(x + boxLeft, top, boxWidth, height, paragraph.shade);
        if (paragraph.borders) {
          const { top: t, bottom: b, left: l, right: r } = paragraph.borders;
          painter.borders(x + boxLeft, top, boxWidth, height, { left: l, right: r, top: index === 0 ? t : null, bottom: index === lines.length - 1 ? b : null });
        }
        drawLine(painter, line, paragraph, x, top + baseline, top, height);
      },
    });
    breakNext = line.breakAfter;
  });
  if (paragraph.pageBreakBefore && slabs[0].gap) {
    slabs[0].breakBefore = true;
    slabs[1].breakBefore = false;
  }
  if (paragraph.after > 0) slabs.push({ height: paragraph.after, draw: () => {}, gap: true, keep: paragraph.keepNext });
  // Paragrafı bitiren sayfa sonu bir sonraki bloğa geçer.
  if (breakNext) slabs.push({ height: 0, draw: () => {}, gap: true, breakBefore: true });
  return slabs;
}

// --- Tablo ------------------------------------------------------------------------------------

const heightOf = (slabs: readonly Slab[]) => slabs.reduce((sum, slab) => sum + slab.height, 0);

interface CellBox {
  cell: TableCell;
  x: number;
  width: number;
  slabs: Slab[];
  /** Dikey birleşen hücrenin toplam yüksekliği. */
  merged: number | null;
}

function rowSlab(boxes: CellBox[], height: number, row: TableRow): Slab {
  return {
    height,
    draw: (painter, x, top) => {
      for (const { cell, x: left, width, slabs, merged } of boxes) {
        if (cell.merge === 'continue') continue;
        const full = merged ?? height;
        if (cell.shade) painter.rect(x + left, top, width, full, cell.shade);
        const space = full - cell.padding.top - cell.padding.bottom - heightOf(slabs);
        let y = top + cell.padding.top + (cell.vertical === 'center' ? Math.max(0, space / 2) : cell.vertical === 'bottom' ? Math.max(0, space) : 0);
        for (const slab of slabs) {
          slab.draw(painter, x + left + cell.padding.left, y);
          y += slab.height;
        }
        painter.borders(x + left, top, width, full, cell.borders);
      }
    },
    split: (available) => {
      if (row.keepTogether || boxes.some((box) => box.merged !== null || box.cell.merge === 'continue')) return null;
      const heads: CellBox[] = [];
      const tails: CellBox[] = [];
      let moved = false;
      for (const box of boxes) {
        const room = available - box.cell.padding.top - box.cell.padding.bottom;
        let count = 0;
        let sum = 0;
        while (count < box.slabs.length && sum + box.slabs[count].height <= room) sum += box.slabs[count++].height;
        // Bir hücrenin tek satırı bile sığmıyorsa satır bölünmez, sonraki sayfaya geçer.
        if (count === 0 && box.slabs.length > 0) return null;
        if (count < box.slabs.length) moved = true;
        heads.push({ ...box, slabs: box.slabs.slice(0, count) });
        tails.push({ ...box, slabs: box.slabs.slice(count) });
      }
      if (!moved) return null;
      const need = (list: CellBox[]) => Math.max(...list.map((box) => heightOf(box.slabs) + box.cell.padding.top + box.cell.padding.bottom));
      return [rowSlab(heads, need(heads), row), rowSlab(tails, need(tails), row)];
    },
  };
}

/** Hücrenin en uzun sözcüğü ve en uzun paragrafı; sütun ilkinden dar olursa sözcük ortadan bölünür. */
function cellContent(cell: TableCell, fonts: FlowFonts): { min: number; full: number } {
  let min = 0;
  let full = 0;
  for (const block of cell.blocks) {
    if (block.kind === 'table') {
      const inner = block.widths.reduce((sum, value) => sum + value, 0);
      min = Math.max(min, inner);
      full = Math.max(full, inner);
      continue;
    }
    const side = block.left + block.right;
    let word = 0;
    let line = side + Math.max(0, block.firstLine);
    for (const inline of block.inlines) {
      if (inline.kind === 'image') {
        word += inline.width;
        line += inline.width;
      } else if (inline.kind === 'text') {
        for (const token of inline.text.split(/(\s+)/)) {
          const size = fonts.split(token, inline.style).reduce((sum, part) => sum + fonts.measure(part.text, part.style), 0);
          word = /^\s*$/.test(token) ? 0 : word + size;
          line += size;
          min = Math.max(min, side + word);
        }
      } else {
        word = 0;
        if (inline.kind !== 'tab') line = side;
      }
      min = Math.max(min, side + word);
      full = Math.max(full, line);
    }
  }
  const padding = cell.padding.left + cell.padding.right + 0.5;
  return { min: min + padding, full: full + padding };
}

/** Kayıtlı sütunlar sözcüklere dar geliyorsa Word gibi içeriğe göre genişletir; yetiyorsa hiç dokunmaz. */
function fitColumns(table: Table, width: number, fonts: FlowFonts): number[] {
  const total = table.widths.reduce((sum, value) => sum + value, 0);
  const widths = table.widths.map((value) => value * (total > width ? width / total : 1));
  if (table.fixed) return widths;
  const min = widths.map(() => 8);
  const full = widths.map(() => 8);
  for (const row of table.rows) {
    let column = row.skip;
    for (const cell of row.cells) {
      if (cell.span === 1 && cell.merge !== 'continue' && column < widths.length) {
        const content = cellContent(cell, fonts);
        min[column] = Math.max(min[column], content.min);
        full[column] = Math.max(full[column], content.full);
      }
      column += cell.span;
    }
  }
  const sum = (list: readonly number[]) => list.reduce((all, value) => all + value, 0);
  if (widths.every((value, index) => value >= min[index] - 1) || sum(min) > width) return widths;
  const target = widths.map((value, index) => (value < min[index] ? full[index] : value));
  const share = Math.min(1, (width - sum(min)) / Math.max(0.001, sum(target.map((value, index) => value - min[index]))));
  return target.map((value, index) => min[index] + (value - min[index]) * share);
}

function tableSlabs(table: Table, width: number, fonts: FlowFonts, field: (name: 'page' | 'pages') => string): Slab[] {
  const widths = fitColumns(table, width, fonts);
  const total = table.widths.reduce((sum, value) => sum + value, 0);
  const offsets = widths.reduce<number[]>((list, value) => [...list, list[list.length - 1] + value], [0]);
  const tableWidth = offsets[offsets.length - 1];
  const shift = table.align === 'center' ? (width - tableWidth) / 2 : table.align === 'right' ? width - tableWidth : total > width || table.left + tableWidth > width ? Math.min(0, table.left) : table.left;

  const rows = table.rows.map((row) => {
    let column = row.skip;
    return row.cells.map((cell): CellBox & { column: number } => {
      const from = Math.min(column, widths.length - 1);
      const to = Math.min(widths.length, from + cell.span);
      column += cell.span;
      const cellWidth = Math.max(8, offsets[to] - offsets[from]);
      const inner = Math.max(8, cellWidth - cell.padding.left - cell.padding.right);
      const slabs = cell.merge === 'continue' ? [] : layoutBlocks(cell.blocks, inner, fonts, field);
      // Hücrenin ilk satırındaki paragraf boşluğu Word'de de korunur.
      return { cell, column: from, x: shift + offsets[from], width: cellWidth, slabs, merged: null };
    });
  });
  const heights = rows.map((boxes, index) =>
    Math.max(
      table.rows[index].height,
      ...boxes.filter((box) => box.cell.merge === null).map((box) => heightOf(box.slabs) + box.cell.padding.top + box.cell.padding.bottom),
      4,
    ),
  );
  rows.forEach((boxes, index) => {
    for (const box of boxes) {
      if (box.cell.merge !== 'start') continue;
      let end = index + 1;
      while (end < rows.length && rows[end].some((other) => other.column === box.column && other.cell.merge === 'continue')) end++;
      const need = heightOf(box.slabs) + box.cell.padding.top + box.cell.padding.bottom;
      const have = heights.slice(index, end).reduce((sum, value) => sum + value, 0);
      if (need > have) heights[end - 1] += need - have;
      box.merged = Math.max(need, have);
    }
  });
  // Dikey birleşen hücrenin son satırındaki yükseklik değişmiş olabilir.
  rows.forEach((boxes, index) => {
    for (const box of boxes) {
      if (box.merged === null) continue;
      let end = index + 1;
      while (end < rows.length && rows[end].some((other) => other.column === box.column && other.cell.merge === 'continue')) end++;
      box.merged = heights.slice(index, end).reduce((sum, value) => sum + value, 0);
    }
  });
  const slabs = rows.map((boxes, index) => {
    const slab = rowSlab(boxes, heights[index], table.rows[index]);
    // Birleşen hücre sayfa sonunda ikiye bölünmesin.
    const next = rows[index + 1];
    slab.keep = next?.some((box) => box.cell.merge === 'continue') ?? false;
    return slab;
  });
  let headers = 0;
  while (headers < table.rows.length && table.rows[headers].header) headers++;
  if (headers > 0 && headers < slabs.length) {
    const repeat = slabs.slice(0, headers);
    for (let i = headers; i < slabs.length; i++) slabs[i].repeat = repeat;
  }
  return slabs;
}

function layoutBlocks(blocks: readonly Block[], width: number, fonts: FlowFonts, field: (name: 'page' | 'pages') => string): Slab[] {
  return blocks.flatMap((block) => (block.kind === 'table' ? tableSlabs(block, width, fonts, field) : paragraphSlabs(block, width, fonts, field)));
}

// --- Sayfalama --------------------------------------------------------------------------------

export interface FlowContext {
  doc: PDFDocument;
  fonts: FlowFonts;
  /** null: açılamadı, yeri boş kalır. */
  images: readonly (PDFImage | null)[];
  checkpoint: (percent: number) => Promise<void>;
  from: number;
  to: number;
}

/** Bölümleri sayfalara dizip belgeye ekler. */
export async function renderFlow(sections: readonly FlowSection[], { doc, fonts, images, checkpoint, from, to }: FlowContext): Promise<void> {
  for (const section of sections) {
    for (const blocks of [section.header, section.footer, section.first?.header ?? [], section.first?.footer ?? [], section.blocks]) await fonts.prepare(blocks);
  }
  const names = images.map((image, index) => image && { name: PDFName.of(`LexI${index + 1}`), ref: image.ref });
  const sheets: { painter: Painter; section: FlowSection; header: Block[]; footer: Block[] }[] = [];
  // Gövdedeki sayfa numarası alanları dizilirken bilinmez; üst/alt bilgide gerçek değer yazılır.
  const cached = () => '1';

  let done = 0;
  const total = sections.reduce((sum, section) => sum + section.blocks.length, 0);
  for (const section of sections) {
    const width = section.page.width - section.margins.left - section.margins.right;
    let painter!: Painter;
    let y = 0;
    let bottom = 0;
    let empty = true;
    let firstPage = true;
    const open = () => {
      assertPageLimit(sheets.length + 1);
      const use = firstPage && section.first ? section.first : section;
      firstPage = false;
      painter = new Painter(doc, section.page, fonts, names);
      sheets.push({ painter, section, header: use.header, footer: use.footer });
      const above = section.margins.header + heightOf(layoutBlocks(use.header, width, fonts, cached));
      const below = section.margins.footer + heightOf(layoutBlocks(use.footer, width, fonts, cached));
      y = use.header.length > 0 ? Math.max(section.margins.top, above) : section.margins.top;
      bottom = section.page.height - (use.footer.length > 0 ? Math.max(section.margins.bottom, below) : section.margins.bottom);
      // Bozuk ya da aşırı büyük kenar boşluğu metne yer bırakmıyorsa sayfanın tamamı kullanılır.
      if (bottom - y < 40) {
        y = 20;
        bottom = section.page.height - 20;
      }
      empty = true;
    };
    open();

    /** Parçayı ve ona bağlı olanları taşımadan sığdırmak için gereken yükseklik. */
    const needed = (slabs: readonly Slab[], index: number) => {
      let sum = slabs[index].height;
      for (let i = index; slabs[i].keep && i + 1 < slabs.length && i < index + 8; i++) sum += slabs[i + 1].height;
      return sum;
    };

    const slabs: Slab[] = [];
    for (const block of section.blocks) {
      slabs.push(...layoutBlocks([block], width, fonts, cached));
      await checkpoint(percentOf(++done, Math.max(1, total), from, from + (to - from) * 0.7));
    }
    const queue = slabs;
    for (let i = 0; i < queue.length; i++) {
      const slab = queue[i];
      if (slab.breakBefore && !empty) open();
      if (slab.gap && empty && sheets.length > 1 && !slab.breakBefore) continue;
      const space = bottom - y;
      const group = needed(queue, i);
      const pageRoom = section.page.height - section.margins.top - section.margins.bottom;
      if (slab.height > space + 0.01 || (group > space + 0.01 && group <= pageRoom && !empty)) {
        if (slab.gap && slab.height > space) {
          // Sayfa sonuna denk gelen boşluk taşınmaz.
          open();
          continue;
        }
        const parts = slab.height > space ? slab.split?.(space) : null;
        if (parts) {
          parts[0].draw(painter, section.margins.left, y);
          parts[1].repeat = slab.repeat;
          queue[i] = parts[1];
          open();
        } else if (!empty) open();
        if (slab.repeat && !parts?.[1].breakBefore) {
          for (const head of slab.repeat) {
            head.draw(painter, section.margins.left, y);
            y += head.height;
          }
          empty = false;
        }
        if (parts) {
          // Kalan parça yeni sayfada yeniden değerlendirilir; hiç ilerleme olmazsa olduğu gibi çizilir.
          const rest = queue[i];
          if (rest.height > bottom - y && rest.split?.(bottom - y)) {
            i--;
            continue;
          }
          rest.draw(painter, section.margins.left, y);
          y += rest.height;
          empty = false;
          continue;
        }
      }
      slab.draw(painter, section.margins.left, y);
      y += slab.height;
      if (!slab.gap) empty = false;
    }
  }

  // Üst ve alt bilgi, toplam sayfa sayısı belli olunca yazılır.
  for (let i = 0; i < sheets.length; i++) {
    const { painter, section, header, footer } = sheets[i];
    const field = (name: 'page' | 'pages') => String(name === 'page' ? i + 1 : sheets.length);
    const width = section.page.width - section.margins.left - section.margins.right;
    let y = section.margins.header;
    for (const slab of layoutBlocks(header, width, fonts, field)) {
      slab.draw(painter, section.margins.left, y);
      y += slab.height;
    }
    const slabs = layoutBlocks(footer, width, fonts, field);
    y = section.page.height - section.margins.footer - heightOf(slabs);
    for (const slab of slabs) {
      slab.draw(painter, section.margins.left, y);
      y += slab.height;
    }
    const page = doc.addPage([section.page.width, section.page.height]);
    page.node.normalize();
    for (const [name, { kind, ref }] of painter.used) {
      if (kind === 'font') page.node.setFontDictionary(name, ref);
      else page.node.setXObject(name, ref);
    }
    page.node.addContentStream(doc.context.register(doc.context.flateStream(painter.operators.map(String).join('\n'))));
    await checkpoint(percentOf(i + 1, sheets.length, from + (to - from) * 0.7, to));
  }
}

export const NO_BORDERS: Borders = { top: null, right: null, bottom: null, left: null };
