import type { PDFPageProxy } from 'pdfjs-dist';
import type { Matrix } from './geometry';
import { multiply } from './page-text';
import type { PdfJsModule } from './pdfjs';

// Sayfadaki çizgi, dolgu ve görsellerin yeri. PDF'te tablo diye bir şey yoktur; tablo, altı çizili yazı
// ve görsel yerleri buradan çıkarılır. Ölçüler görünen sayfanın sol üstünden, puntodur.

export interface Rule {
  vertical: boolean;
  /** Yataysa y, dikeyse x. */
  at: number;
  from: number;
  to: number;
  width: number;
  color: string;
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Fill extends Box {
  color: string;
}

export interface PageGraphics {
  rules: Rule[];
  fills: Fill[];
  images: Box[];
  /** Çizgi ya da dikdörtgen olmayan çizimler (grafik, logo, el yazısı). */
  drawings: Box[];
}

/** Bundan ince dolgu, dolgu değil çizgidir. */
const RULE_WIDTH = 3;
/** Bundan kalın düz çizgi dolgu sayılır. */
const THICK = 5;
const FLAT = 0.6;

const DRAW = { move: 0, line: 1, curve: 2, close: 3 };

interface State {
  ctm: Matrix;
  lineWidth: number;
  stroke: string;
  fill: string;
  fillAlpha: number;
  strokeAlpha: number;
}

type Point = [number, number];

/** Yarı saydam rengin beyaz kâğıttaki görünüşü. */
function onPaper(color: string, alpha: number): string {
  if (alpha >= 0.99 || !/^#[0-9a-f]{6}$/i.test(color)) return color;
  return `#${[1, 3, 5].map((at) => Math.round(255 - (255 - Number.parseInt(color.slice(at, at + 2), 16)) * alpha).toString(16).padStart(2, '0')).join('')}`;
}

const apply = (m: Matrix, x: number, y: number): Point => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

function boxOf(points: readonly Point[]): Box {
  // Harita gibi çizimlerde yüz binlerce nokta olur; hepsi tek çağrıya argüman verilemez.
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const [x, y] of points) {
    box.left = Math.min(box.left, x);
    box.top = Math.min(box.top, y);
    box.right = Math.max(box.right, x);
    box.bottom = Math.max(box.bottom, y);
  }
  return box;
}

/** Kenarları eksenlere koşut dörtgen mi? */
function asBox(points: readonly Point[]): Box | null {
  const box = boxOf(points);
  const near = (a: number, b: number) => Math.abs(a - b) < FLAT;
  if (points.length < 4 || !points.every(([x, y]) => (near(x, box.left) || near(x, box.right)) && (near(y, box.top) || near(y, box.bottom)))) return null;
  return box;
}

export async function readGraphics(pdfjs: PdfJsModule, page: PDFPageProxy, base: Matrix): Promise<PageGraphics> {
  const { OPS } = pdfjs;
  const { fnArray, argsArray } = await page.getOperatorList({ annotationMode: pdfjs.AnnotationMode.ENABLE });
  const result: PageGraphics = { rules: [], fills: [], images: [], drawings: [] };
  let state: State = { ctm: base, lineWidth: 1, stroke: '#000000', fill: '#000000', fillAlpha: 1, strokeAlpha: 1 };
  const stack: State[] = [];
  const fills = new Set<number>([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const strokes = new Set<number>([OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);

  const rule = (vertical: boolean, at: number, from: number, to: number, width: number, color: string) => {
    if (Math.abs(to - from) > 0.5) result.rules.push({ vertical, at, from: Math.min(from, to), to: Math.max(from, to), width: Math.max(0.25, Math.min(width, 6)), color });
  };
  const frame = (outer: Box, inner: Box, color: string) => {
    const between = (a: number, b: number) => [(a + b) / 2, Math.abs(a - b)] as const;
    for (const [side, vertical] of [['left', true], ['right', true], ['top', false], ['bottom', false]] as const) {
      const [at, width] = between(outer[side], inner[side]);
      rule(vertical, at, vertical ? outer.top : outer.left, vertical ? outer.bottom : outer.right, width, color);
    }
  };
  const paintFill = (subpaths: { points: Point[]; curved: boolean }[]) => {
    if (state.fillAlpha < 0.05) return;
    const boxes = subpaths.map(({ points, curved }) => (curved ? null : asBox(points)));
    const [a, b] = boxes;
    // İç içe iki dörtgen: içi boş çerçeve.
    if (boxes.length === 2 && a && b) {
      const [outer, inner] = a.right - a.left > b.right - b.left ? [a, b] : [b, a];
      const gaps = [inner.left - outer.left, inner.top - outer.top, outer.right - inner.right, outer.bottom - inner.bottom];
      if (gaps.every((gap) => gap > -FLAT && gap < RULE_WIDTH) && gaps.some((gap) => gap > 0)) {
        frame(outer, inner, state.fill);
        return;
      }
    }
    subpaths.forEach(({ points }, index) => {
      const box = boxes[index];
      if (!box) {
        if (points.length > 1) result.drawings.push(boxOf(points));
        return;
      }
      const width = box.right - box.left;
      const height = box.bottom - box.top;
      if (height <= RULE_WIDTH && width > height * 2) rule(false, (box.top + box.bottom) / 2, box.left, box.right, height, state.fill);
      else if (width <= RULE_WIDTH && height > width * 2) rule(true, (box.left + box.right) / 2, box.top, box.bottom, width, state.fill);
      else if (width > 1 && height > 1) result.fills.push({ ...box, color: onPaper(state.fill, state.fillAlpha) });
    });
  };
  const paintStroke = (subpaths: { points: Point[]; curved: boolean }[]) => {
    if (state.strokeAlpha < 0.05) return;
    const width = state.lineWidth * Math.sqrt(Math.abs(state.ctm[0] * state.ctm[3] - state.ctm[1] * state.ctm[2]));
    for (const { points, curved } of subpaths) {
      const slanted = points.some((point, index) => index > 0 && Math.abs(point[0] - points[index - 1][0]) > FLAT && Math.abs(point[1] - points[index - 1][1]) > FLAT);
      if (curved || slanted) {
        result.drawings.push(boxOf(points));
        continue;
      }
      for (let i = 1; i < points.length; i++) {
        const [x1, y1] = points[i - 1];
        const [x2, y2] = points[i];
        // Kalın çizgi (fosforlu kalem) çizgi değil dolgudur.
        if (width > THICK && Math.abs(y1 - y2) <= FLAT) result.fills.push({ left: Math.min(x1, x2), right: Math.max(x1, x2), top: y1 - width / 2, bottom: y1 + width / 2, color: onPaper(state.stroke, state.strokeAlpha) });
        else if (Math.abs(x1 - x2) <= FLAT) rule(true, (x1 + x2) / 2, y1, y2, width, state.stroke);
        else rule(false, (y1 + y2) / 2, x1, x2, width, state.stroke);
      }
    }
  };
  const image = (matrix: Matrix) => result.images.push(boxOf([apply(matrix, 0, 0), apply(matrix, 1, 0), apply(matrix, 0, 1), apply(matrix, 1, 1)]));

  for (let i = 0; i < fnArray.length; i++) {
    const args = (argsArray[i] ?? []) as unknown[];
    switch (fnArray[i]) {
      case OPS.save:
      case OPS.beginGroup:
        stack.push({ ...state });
        break;
      case OPS.restore:
      case OPS.endGroup:
      case OPS.paintFormXObjectEnd:
      case OPS.endAnnotation:
        state = stack.pop() ?? state;
        break;
      case OPS.paintFormXObjectBegin:
        stack.push({ ...state });
        if (args[0]) state.ctm = multiply(state.ctm, Array.from(args[0] as ArrayLike<number>) as Matrix);
        break;
      case OPS.beginAnnotation:
        stack.push({ ...state });
        state.ctm = multiply(multiply(base, args[2] as Matrix), args[3] as Matrix);
        break;
      case OPS.transform:
        state.ctm = multiply(state.ctm, args as unknown as Matrix);
        break;
      case OPS.setLineWidth:
        state.lineWidth = args[0] as number;
        break;
      case OPS.setStrokeRGBColor:
        if (typeof args[0] === 'string') state.stroke = args[0];
        break;
      case OPS.setFillRGBColor:
        if (typeof args[0] === 'string') state.fill = args[0];
        break;
      case OPS.setGState:
        for (const [key, value] of args[0] as [string, unknown][]) {
          if (key === 'LW') state.lineWidth = value as number;
          else if (key === 'ca') state.fillAlpha = value as number;
          else if (key === 'CA') state.strokeAlpha = value as number;
        }
        break;
      case OPS.constructPath: {
        const [op, [data]] = args as [number, [ArrayLike<number> | null]];
        if (!data || (!fills.has(op) && !strokes.has(op))) break;
        const subpaths: { points: Point[]; curved: boolean }[] = [];
        let current: { points: Point[]; curved: boolean } | null = null;
        for (let k = 0; k < data.length; ) {
          const kind = data[k++];
          if (kind === DRAW.move) {
            current = { points: [apply(state.ctm, data[k], data[k + 1])], curved: false };
            subpaths.push(current);
            k += 2;
          } else if (kind === DRAW.line) {
            current?.points.push(apply(state.ctm, data[k], data[k + 1]));
            k += 2;
          } else if (kind === DRAW.curve) {
            if (current) {
              current.curved = true;
              for (let j = 0; j < 6; j += 2) current.points.push(apply(state.ctm, data[k + j], data[k + j + 1]));
            }
            k += 6;
          } else if (kind === DRAW.close) current?.points.push(current.points[0]);
          else break;
        }
        const drawn = subpaths.filter((item) => item.points.length > 1);
        if (fills.has(op)) paintFill(drawn);
        if (strokes.has(op)) paintStroke(drawn);
        break;
      }
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
      case OPS.paintImageMaskXObject:
        image(state.ctm);
        break;
      case OPS.paintImageXObjectRepeat: {
        const [, scaleX, scaleY, positions] = args as [string, number, number, ArrayLike<number>];
        for (let k = 0; k < positions.length; k += 2) image(multiply(state.ctm, [scaleX, 0, 0, scaleY, positions[k], positions[k + 1]]));
        break;
      }
      case OPS.paintImageMaskXObjectRepeat: {
        const [, a, b, c, d, positions] = args as [unknown, number, number, number, number, ArrayLike<number>];
        for (let k = 0; k < positions.length; k += 2) image(multiply(state.ctm, [a, b, c, d, positions[k], positions[k + 1]]));
        break;
      }
      case OPS.paintInlineImageXObjectGroup:
      case OPS.paintImageMaskXObjectGroup:
        for (const item of (args[args.length - 1] ?? []) as { transform?: Matrix }[]) if (item.transform) image(multiply(state.ctm, item.transform));
        break;
    }
  }
  result.rules = mergeRules(result.rules);
  return result;
}

/** Hücre hücre çizilmiş ya da kesikli çizgileri tek çizgi yapar. */
function mergeRules(rules: readonly Rule[]): Rule[] {
  const sorted = [...rules].sort((a, b) => Number(a.vertical) - Number(b.vertical) || a.at - b.at || a.from - b.from);
  const merged: Rule[] = [];
  for (const rule of sorted) {
    let target: Rule | undefined;
    for (let i = merged.length - 1; i >= 0 && merged[i].vertical === rule.vertical && rule.at - merged[i].at < 1.2; i--) {
      if (rule.from <= merged[i].to + 2.5 && rule.to >= merged[i].from - 2.5 && merged[i].color === rule.color) {
        target = merged[i];
        break;
      }
    }
    if (target) {
      target.from = Math.min(target.from, rule.from);
      target.to = Math.max(target.to, rule.to);
      target.width = Math.max(target.width, rule.width);
    } else merged.push({ ...rule });
  }
  return merged;
}
