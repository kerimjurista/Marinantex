import type { FontFamily } from './font-families';

// PDF düzenleyicinin ortak modeli. Arayüz ve motor aynı tipleri ve AYNI eğri hesabını kullanır; ekranda
// çizilen, dosyaya yazılanla birebir aynıdır. Koordinatlar punto, sayfanın görünen sol ÜST köşesinden.

export type Point = readonly [number, number];

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type InkItem = { kind: 'kalem' | 'fosfor'; points: Point[]; color: string; width: number };
export type TextItem = { kind: 'yazi'; left: number; top: number; text: string; fontSize: number; family: FontFamily; bold: boolean; italic: boolean; color: string };
/** image: görselin girdi listesindeki sırası (0 = ilk görsel). */
export type ImageItem = Rect & { kind: 'gorsel'; image: number };
export type ShapeItem = Rect & { kind: 'dikdortgen' | 'elips'; color: string; stroke: number };
export type LineItem = { kind: 'cizgi' | 'ok'; from: Point; to: Point; color: string; stroke: number };
/** ortu: altındakini yalnızca kapatır. karart: sayfayı görüntüye çevirip altındakini gerçekten yok eder. */
export type BlockItem = Rect & { kind: 'ortu' | 'karart'; color: string };

export type EditorItem = InkItem | TextItem | ImageItem | ShapeItem | LineItem | BlockItem;

/** Sayfada duran bir yazı satırının değişikliği. text boşsa satır silinir. */
export interface LineEdit {
  id: number;
  original: string;
  text: string;
  /** Taranmış sayfada altta kalan görüntüyü kapatacak zemin rengi. */
  cover?: string;
  /** Taranmış satır: eski görüntü örtünün altında kalır, kullanıcıya söylenir. */
  scanned?: boolean;
}

export interface PageEdit {
  page: number;
  lines: LineEdit[];
  items: EditorItem[];
}

/** Sayfadaki yazı satırı, arayüze gösterildiği haliyle. */
export interface PageLine extends Rect {
  id: number;
  text: string;
  /** Saat yönünün tersine derece; 0 = düz okunur. */
  angle: number;
  fontSize: number;
  family: FontFamily;
  bold: boolean;
  italic: boolean;
  color: string;
  /** Taranmış belgedeki görünmez OCR yazısı: asıl yazı görüntünün içindedir. */
  scanned: boolean;
}

export const FOSFOR_OPACITY = 0.45;
export const EDITOR_LINE_HEIGHT = 1.2;
export const EDITOR_ASCENT = 0.93;

export type Segment = { to: Point; c1?: Point; c2?: Point };

/** El çizgisini yumuşatır (Catmull-Rom → Bézier). Tek nokta, kısacık bir çizgi olur. */
export function smoothInk(points: readonly Point[]): { from: Point; segments: Segment[] } {
  const from = points[0];
  if (points.length < 2) return { from, segments: [{ to: [from[0] + 0.01, from[1]] }] };
  if (points.length === 2) return { from, segments: [{ to: points[1] }] };
  const segments: Segment[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    segments.push({
      c1: [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6],
      c2: [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6],
      to: p2,
    });
  }
  return { from, segments };
}

/** Birbirine çok yakın noktaları atar; dosya şişmez, çizgi değişmez. */
export function thinPoints(points: readonly Point[], minimum = 0.8): Point[] {
  const kept: Point[] = [];
  points.forEach((point, index) => {
    const last = kept[kept.length - 1];
    if (!last || index === points.length - 1 || Math.hypot(point[0] - last[0], point[1] - last[1]) >= minimum) kept.push([Math.round(point[0] * 100) / 100, Math.round(point[1] * 100) / 100]);
  });
  return kept;
}

const K = 0.5522847498;

export function ellipsePath({ left, top, width, height }: Rect): { from: Point; segments: Segment[] } {
  const rx = width / 2;
  const ry = height / 2;
  const cx = left + rx;
  const cy = top + ry;
  return {
    from: [cx + rx, cy],
    segments: [
      { c1: [cx + rx, cy + ry * K], c2: [cx + rx * K, cy + ry], to: [cx, cy + ry] },
      { c1: [cx - rx * K, cy + ry], c2: [cx - rx, cy + ry * K], to: [cx - rx, cy] },
      { c1: [cx - rx, cy - ry * K], c2: [cx - rx * K, cy - ry], to: [cx, cy - ry] },
      { c1: [cx + rx * K, cy - ry], c2: [cx + rx, cy - ry * K], to: [cx + rx, cy] },
    ],
  };
}

/** Ok: çizgi, ucun içinde biter; uç dolu üçgendir. */
export function arrowParts(from: Point, to: Point, stroke: number): { end: Point; head: [Point, Point, Point] } {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  const ux = (to[0] - from[0]) / length;
  const uy = (to[1] - from[1]) / length;
  const size = Math.min(length, 6 + stroke * 3);
  const base: Point = [to[0] - ux * size, to[1] - uy * size];
  const half = size * 0.45;
  return { end: [to[0] - ux * size * 0.8, to[1] - uy * size * 0.8], head: [to, [base[0] - uy * half, base[1] + ux * half], [base[0] + uy * half, base[1] - ux * half]] };
}

export function svgPath({ from, segments }: { from: Point; segments: readonly Segment[] }): string {
  return `M${from[0]} ${from[1]}${segments.map(({ c1, c2, to }) => (c1 && c2 ? `C${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${to[0]} ${to[1]}` : `L${to[0]} ${to[1]}`)).join('')}`;
}
