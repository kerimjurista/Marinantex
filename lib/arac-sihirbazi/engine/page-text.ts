import type { PDFPageProxy } from 'pdfjs-dist';
import { matchFamily, type FontFamily } from './font-families';
import type { Matrix } from './geometry';
import type { PdfJsModule } from './pdfjs';

// Sayfadaki metnin harf harf yeri. pdf.js'in komut listesi yeniden oynatılır; çizimle aynı hesap kullanılır.

export interface FontInfo {
  id: string;
  name: string;
  family: FontFamily;
  bold: boolean;
  italic: boolean;
  /** Dikey yazılan ya da harf çizimi olan yazı tipleri taşınmaz, yalnızca silinir. */
  type3: boolean;
  vertical: boolean;
}

export interface Glyph {
  /** Bağlı harflerde birden fazla karakter olabilir. */
  text: string;
  /** Komuttaki sırası. */
  index: number;
  /** Harfin başladığı nokta ve harfin genişliği, ham sayfa düzleminde. */
  x: number;
  y: number;
  advance: number;
  /** Komuttan çıkarılınca yerine yazılacak TJ sayısı. */
  shift: number;
  space: boolean;
}

export interface TextRun {
  /** Metin komutunun sırası (content-stream.ts → ShowText). */
  op: number;
  /** Komuttaki toplam harf sayısı. */
  glyphCount: number;
  glyphs: Glyph[];
  /** Metin düzleminden ham sayfa düzlemine; yazı boyutu dahil değil. */
  matrix: Matrix;
  /** Tf'teki boyut ve yatay ölçek (1 = %100). */
  fontSize: number;
  horizontal: number;
  /** Ham düzlemde yazı boyutu. */
  size: number;
  font: FontInfo;
  color: string;
  invisible: boolean;
}

export const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

interface State {
  ctm: Matrix;
  font: FontInfo;
  fontMatrix: number;
  fontSize: number;
  charSpacing: number;
  wordSpacing: number;
  horizontal: number;
  leading: number;
  rise: number;
  mode: number;
  color: string;
}

interface PdfJsFont {
  name?: string;
  bold?: boolean;
  black?: boolean;
  italic?: boolean;
  isType3Font?: boolean;
  isMonospace?: boolean;
  isSerifFont?: boolean;
  vertical?: boolean;
  fontMatrix?: number[];
}

interface PdfJsGlyph {
  unicode: string;
  width: number;
  isSpace: boolean;
}

export interface ReadRunsOptions {
  /** Harf yerlerinin verileceği düzlem; verilmezse ham sayfa düzlemi. */
  base?: Matrix;
  /** Form alanlarına ve notlara yazılmış metin de okunur. */
  annotations?: boolean;
}

/** `showCount`: listedeki tüm metin komutları (content-stream.ts ile karşılaştırılır). */
export async function readRuns(pdfjs: PdfJsModule, page: PDFPageProxy, { base = [1, 0, 0, 1, 0, 0], annotations = false }: ReadRunsOptions = {}): Promise<{ runs: TextRun[]; showCount: number }> {
  const { OPS } = pdfjs;
  const { fnArray, argsArray } = await page.getOperatorList({ annotationMode: annotations ? pdfjs.AnnotationMode.ENABLE : pdfjs.AnnotationMode.DISABLE });
  const fonts = new Map<string, FontInfo & { matrix: number }>();
  const readFont = (id: string) => {
    const known = fonts.get(id);
    if (known) return known;
    const raw = (page.commonObjs.has(id) ? page.commonObjs.get(id) : {}) as PdfJsFont;
    const name = raw.name ?? '';
    const fallback: FontFamily = raw.isMonospace ? 'mono' : raw.isSerifFont ? 'serif' : 'sans';
    const info = {
      id,
      name,
      family: matchFamily(name, fallback),
      bold: Boolean(raw.bold || raw.black || /bold|black|heavy|demi/i.test(name)),
      italic: Boolean(raw.italic || /italic|oblique/i.test(name)),
      type3: Boolean(raw.isType3Font),
      vertical: Boolean(raw.vertical),
      matrix: raw.fontMatrix?.[0] ?? 0.001,
    };
    fonts.set(id, info);
    return info;
  };
  const none: FontInfo = { id: '', name: '', family: 'sans', bold: false, italic: false, type3: false, vertical: false };
  let state: State = { ctm: base, font: none, fontMatrix: 0.001, fontSize: 0, charSpacing: 0, wordSpacing: 0, horizontal: 1, leading: 0, rise: 0, mode: 0, color: '#000000' };
  const stack: State[] = [];
  let textMatrix: Matrix = [1, 0, 0, 1, 0, 0];
  let lineX = 0;
  let lineY = 0;
  let x = 0;
  let y = 0;
  let masks = 0;
  const groups: boolean[] = [];
  const runs: TextRun[] = [];
  let showCount = 0;
  const move = (dx: number, dy: number) => {
    lineX += dx;
    lineY += dy;
    x = lineX;
    y = lineY;
  };
  const setFont = (id: string, size: number) => {
    const font = readFont(id);
    state.font = font;
    state.fontMatrix = font.matrix;
    state.fontSize = size;
  };

  for (let i = 0; i < fnArray.length; i++) {
    const args = (argsArray[i] ?? []) as unknown[];
    switch (fnArray[i]) {
      case OPS.save:
        stack.push({ ...state });
        break;
      case OPS.restore:
        state = stack.pop() ?? state;
        break;
      case OPS.beginGroup: {
        stack.push({ ...state });
        const mask = Boolean((args[0] as { smask?: unknown } | undefined)?.smask);
        groups.push(mask);
        if (mask) masks++;
        break;
      }
      case OPS.endGroup:
        state = stack.pop() ?? state;
        if (groups.pop()) masks--;
        break;
      case OPS.paintFormXObjectBegin:
        stack.push({ ...state });
        if (args[0]) state.ctm = multiply(state.ctm, Array.from(args[0] as ArrayLike<number>) as Matrix);
        break;
      case OPS.paintFormXObjectEnd:
        state = stack.pop() ?? state;
        break;
      case OPS.beginAnnotation:
        stack.push({ ...state });
        state.ctm = multiply(multiply(base, args[2] as Matrix), args[3] as Matrix);
        break;
      case OPS.endAnnotation:
        state = stack.pop() ?? state;
        break;
      case OPS.transform:
        state.ctm = multiply(state.ctm, args as unknown as Matrix);
        break;
      case OPS.beginText:
        textMatrix = [1, 0, 0, 1, 0, 0];
        lineX = lineY = x = y = 0;
        break;
      case OPS.setTextMatrix:
        textMatrix = Array.from((args.length === 1 ? args[0] : args) as ArrayLike<number>) as Matrix;
        lineX = lineY = x = y = 0;
        break;
      case OPS.moveText:
        move(args[0] as number, args[1] as number);
        break;
      case OPS.setLeadingMoveText:
        state.leading = args[1] as number;
        move(args[0] as number, args[1] as number);
        break;
      case OPS.setLeading:
        state.leading = -(args[0] as number);
        break;
      case OPS.nextLine:
        move(0, state.leading);
        break;
      case OPS.setCharSpacing:
        state.charSpacing = args[0] as number;
        break;
      case OPS.setWordSpacing:
        state.wordSpacing = args[0] as number;
        break;
      case OPS.setHScale:
        state.horizontal = (args[0] as number) / 100;
        break;
      case OPS.setTextRise:
        state.rise = args[0] as number;
        break;
      case OPS.setTextRenderingMode:
        state.mode = args[0] as number;
        break;
      case OPS.setFont:
        setFont(args[0] as string, args[1] as number);
        break;
      case OPS.setGState:
        for (const [key, value] of args[0] as [string, unknown][]) if (key === 'Font') setFont((value as [string, number])[0], (value as [string, number])[1]);
        break;
      case OPS.setFillRGBColor:
        if (typeof args[0] === 'string') state.color = args[0];
        break;
      case OPS.setFillColorN:
      case OPS.setFillTransparent:
        state.color = '#000000';
        break;
      case OPS.showText: {
        const op = showCount++;
        const { fontSize, horizontal, font, fontMatrix, charSpacing, wordSpacing, rise } = state;
        const matrix = multiply(state.ctm, textMatrix);
        const glyphs: Glyph[] = [];
        let count = 0;
        for (const item of (args[0] as (PdfJsGlyph | number | null)[]) ?? []) {
          if (typeof item === 'number') {
            if (font.vertical) y -= (item * fontSize) / 1000;
            else x -= ((item * fontSize) / 1000) * horizontal;
            continue;
          }
          if (!item) continue;
          const spacing = charSpacing + (item.isSpace ? wordSpacing : 0);
          const own = item.width * fontMatrix * fontSize;
          glyphs.push({
            text: item.unicode,
            index: count++,
            x: matrix[0] * x + matrix[2] * (y + rise) + matrix[4],
            y: matrix[1] * x + matrix[3] * (y + rise) + matrix[5],
            advance: Math.abs(own * horizontal) * Math.hypot(matrix[0], matrix[1]),
            shift: fontSize === 0 ? 0 : -((own + spacing) / fontSize) * 1000,
            space: item.isSpace || /^\s*$/.test(item.unicode),
          });
          if (!font.vertical) x += (own + spacing) * horizontal;
        }
        if (masks === 0 && glyphs.length > 0) {
          runs.push({
            op,
            glyphCount: count,
            glyphs,
            matrix,
            fontSize,
            horizontal,
            size: Math.abs(fontSize) * Math.hypot(matrix[2], matrix[3]),
            font,
            color: state.color,
            invisible: state.mode === 3 || state.mode === 7,
          });
        }
        break;
      }
    }
  }
  return { runs, showCount };
}

// --- Satırlar ---------------------------------------------------------------------------------

export interface LineGlyph extends Glyph {
  run: TextRun;
  /** Aynı harfin üst üste basılmış kopyaları (sahte kalın yazı). */
  copies: { op: number; index: number; shift: number }[];
  /** Satır yönündeki yeri; satır başından. */
  from: number;
  to: number;
  /** Taban çizgisinden yüksekliği: üst ve alt simgede sıfırdan farklıdır. */
  rise: number;
}

export interface TextLine {
  glyphs: LineGlyph[];
  /** Satırın yönü (ham düzlemde birim vektör) ve başlangıç noktası. */
  dir: { x: number; y: number };
  origin: { x: number; y: number };
  size: number;
}

/** Bu kadar em'den geniş boşluk yeni sütun ya da hücredir; ayrı düzenlenir. */
const COLUMN_GAP = 1;
const WORD_GAP = 0.16;

/** Aynı taban çizgisinde birbirini izleyen harfleri satır yapar. */
export function groupLines(runs: readonly TextRun[]): TextLine[] {
  const lines: TextLine[] = [];
  for (const run of runs) {
    if (run.font.vertical || !(run.size > 0)) continue;
    const length = Math.hypot(run.matrix[0], run.matrix[1]);
    if (length === 0) continue;
    const sign = run.fontSize < 0 ? -1 : 1;
    const dir = { x: (run.matrix[0] / length) * sign, y: (run.matrix[1] / length) * sign };
    for (const glyph of run.glyphs) {
      if (glyph.text === '') continue;
      const place = (line: TextLine) => {
        const dx = glyph.x - line.origin.x;
        const dy = glyph.y - line.origin.y;
        return { along: dx * line.dir.x + dy * line.dir.y, across: -dx * line.dir.y + dy * line.dir.x };
      };
      const fits = (line: TextLine) => line.dir.x * dir.x + line.dir.y * dir.y > 0.999 && run.size < line.size * 1.35 && run.size > line.size * 0.5;
      let target: TextLine | undefined;
      let copy: LineGlyph | undefined;
      for (let i = lines.length - 1; i >= 0 && i >= lines.length - 200; i--) {
        const line = lines[i];
        if (!fits(line)) continue;
        const { along, across } = place(line);
        const raised = Math.abs(across) > line.size * 0.12;
        // Üst/alt simge (dipnot numarası gibi) bitiştiği satırın parçasıdır.
        if (raised && !(run.size < line.size * 0.85 && Math.abs(across) < line.size * 0.6)) continue;
        copy = line.glyphs.find((other) => other.run !== run && other.text === glyph.text && Math.abs(other.from - along) < line.size * 0.08);
        if (copy) break;
        const gap = along - line.glyphs[line.glyphs.length - 1].to;
        if (gap > -line.size * 0.3 && gap < line.size * (raised ? 0.35 : COLUMN_GAP)) {
          target = line;
          break;
        }
      }
      if (copy) {
        copy.copies.push({ op: run.op, index: glyph.index, shift: glyph.shift });
        continue;
      }
      if (!target) {
        // Boşlukla satır başlamaz.
        if (glyph.space) continue;
        target = { glyphs: [], dir, origin: { x: glyph.x, y: glyph.y }, size: run.size };
        lines.push(target);
      }
      const { along, across } = place(target);
      target.glyphs.push({ ...glyph, run, copies: [], from: along, to: along + glyph.advance, rise: Math.abs(across) > target.size * 0.05 ? across : 0 });
    }
  }
  for (const line of lines) while (line.glyphs.length > 1 && line.glyphs[line.glyphs.length - 1].space) line.glyphs.pop();
  return mergeSegments(lines).filter((line) => lineText(line).trim().length > 0);
}

/** Sağdan sola ya da karışık sırayla yazılmış parçaları birleştirir. */
function mergeSegments(lines: TextLine[]): TextLine[] {
  const merged: TextLine[] = [];
  for (const line of lines) {
    const end = line.glyphs[line.glyphs.length - 1].to;
    const other = merged.find((item) => {
      if (item.dir.x * line.dir.x + item.dir.y * line.dir.y < 0.999 || Math.abs(item.size - line.size) > item.size * 0.35) return false;
      const dx = item.origin.x - line.origin.x;
      const dy = item.origin.y - line.origin.y;
      if (Math.abs(-dx * line.dir.y + dy * line.dir.x) > line.size * 0.12) return false;
      const gap = dx * line.dir.x + dy * line.dir.y - end;
      return gap > -line.size * 0.1 && gap < line.size * COLUMN_GAP;
    });
    if (!other) {
      merged.push(line);
      continue;
    }
    const offset = (other.origin.x - line.origin.x) * line.dir.x + (other.origin.y - line.origin.y) * line.dir.y;
    other.glyphs = [...line.glyphs, ...other.glyphs.map((glyph) => ({ ...glyph, from: glyph.from + offset, to: glyph.to + offset }))];
    other.origin = line.origin;
  }
  return merged;
}

/** Satırın metni; sözcük arası boşluk harf olarak yazılmamışsa eklenir. */
export function lineParts(line: TextLine): { text: string; glyph: LineGlyph | null }[] {
  const parts: { text: string; glyph: LineGlyph | null }[] = [];
  line.glyphs.forEach((glyph, index) => {
    const previous = line.glyphs[index - 1];
    if (previous && !previous.space && !glyph.space && glyph.from - previous.to > line.size * WORD_GAP) parts.push({ text: ' ', glyph: null });
    parts.push({ text: glyph.space ? ' ' : glyph.text, glyph });
  });
  return parts;
}

export const lineText = (line: TextLine) => lineParts(line).map((part) => part.text).join('');
