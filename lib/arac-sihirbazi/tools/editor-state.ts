import { EDITOR_LINE_HEIGHT, type EditorItem, type LineEdit, type PageEdit, type Point, type Rect } from '../engine/editor-model';
import type { Size } from '../engine/geometry';
import type { ReadyFile } from './types';

// PDF düzenleyicinin durumu: sayfalara konanlar, yazı değişiklikleri ve geri al/yinele geçmişi.

export type PlacedItem = EditorItem & { id: number; page: number };

export interface EditorDoc {
  items: readonly PlacedItem[];
  /** Sayfa → yazı değişiklikleri. */
  lines: Readonly<Record<number, readonly LineEdit[]>>;
}

export interface EditorImage {
  file: File;
  width: number;
  height: number;
}

export interface EditorOptions {
  fileId: string | null;
  present: EditorDoc;
  past: readonly EditorDoc[];
  future: readonly EditorDoc[];
  /** Eklenen görseller. Geri alınınca da durur ki yinelenebilsin; dosyaya yalnızca kullanılanlar girer. */
  images: readonly EditorImage[];
  /** Arka arkaya gelen küçük değişiklikler (kaydırıcı, yazma) tek geri alma adımı olur. */
  last: { key: string; time: number } | null;
}

const EMPTY: EditorDoc = { items: [], lines: {} };
export const initialEditor: EditorOptions = { fileId: null, present: EMPTY, past: [], future: [], images: [], last: null };

const HISTORY = 100;
const MERGE_MS = 1000;

/** Başka dosya seçildiyse eski değişiklikler ona uygulanmaz. */
export function editorFor(options: EditorOptions, files: readonly ReadyFile[]): EditorOptions {
  const file = files[0];
  return !file || options.fileId === file.id ? options : { ...initialEditor, fileId: file.id };
}

export function commit(options: EditorOptions, present: EditorDoc, key: string | null = null, now = Date.now()): EditorOptions {
  const merge = key !== null && options.last?.key === key && now - options.last.time < MERGE_MS;
  return { ...options, present, past: merge ? options.past : [...options.past, options.present].slice(-HISTORY), future: [], last: key === null ? null : { key, time: now } };
}

export function undo(options: EditorOptions): EditorOptions {
  const previous = options.past[options.past.length - 1];
  return previous ? { ...options, present: previous, past: options.past.slice(0, -1), future: [options.present, ...options.future], last: null } : options;
}

export function redo(options: EditorOptions): EditorOptions {
  const [next, ...future] = options.future;
  return next ? { ...options, present: next, past: [...options.past, options.present], future, last: null } : options;
}

export const nextId = ({ present, past, future }: EditorOptions) => Math.max(0, ...[present, ...past, ...future].flatMap((doc) => doc.items.map((item) => item.id))) + 1;

export function setLine(doc: EditorDoc, page: number, edit: LineEdit): EditorDoc {
  const others = (doc.lines[page] ?? []).filter((line) => line.id !== edit.id);
  const next = edit.text.replace(/\s+/g, ' ').trimEnd() === edit.original ? others : [...others, edit];
  return { ...doc, lines: { ...doc.lines, [page]: next } };
}

const isEmptyText = (item: EditorItem) => item.kind === 'yazi' && item.text.trim() === '';

export function editedPages(doc: EditorDoc): number {
  return new Set([...doc.items.filter((item) => !isEmptyText(item)).map((item) => item.page), ...Object.entries(doc.lines).flatMap(([page, lines]) => (lines.length > 0 ? [Number(page)] : []))]).size;
}

export function editCount(doc: EditorDoc): number {
  return doc.items.filter((item) => !isEmptyText(item)).length + Object.values(doc.lines).reduce((sum, lines) => sum + lines.length, 0);
}

function bare(placed: PlacedItem): EditorItem {
  const item: EditorItem & { id?: number; page?: number } = { ...placed };
  delete item.id;
  delete item.page;
  return item;
}

/** Boş bırakılan yazı kutusunu atar; geri alma geçmişinde de boş bir adım bırakmaz. */
export function dropEmptyTexts(options: EditorOptions): EditorOptions {
  const items = options.present.items.filter((item) => !isEmptyText(item));
  if (items.length === options.present.items.length) return options;
  const previous = options.past[options.past.length - 1];
  const same = previous && previous.lines === options.present.lines && previous.items.length === items.length && previous.items.every((item, index) => item === items[index]);
  return same ? { ...options, present: previous, past: options.past.slice(0, -1), last: null } : { ...options, present: { ...options.present, items }, last: null };
}

/** Motorun beklediği biçim ve kullanılan görseller. */
export function toPageEdits({ present, images }: EditorOptions): { pages: PageEdit[]; images: File[] } {
  const used: number[] = [];
  const pages = new Map<number, PageEdit>();
  const at = (page: number) => {
    let entry = pages.get(page);
    if (!entry) pages.set(page, (entry = { page, lines: [], items: [] }));
    return entry;
  };
  for (const [page, lines] of Object.entries(present.lines)) if (lines.length > 0) at(Number(page)).lines.push(...lines);
  for (const placed of present.items.filter((entry) => !isEmptyText(entry))) {
    const { page } = placed;
    const item = bare(placed);
    if (item.kind === 'gorsel') {
      let index = used.indexOf(item.image);
      if (index < 0) index = used.push(item.image) - 1;
      at(page).items.push({ ...item, image: index });
    } else at(page).items.push(item);
  }
  return { pages: [...pages.values()].sort((a, b) => a.page - b.page), images: used.map((index) => images[index].file) };
}

// --- Geometri ---------------------------------------------------------------------------------

export type MeasureLine = (text: string, item: { family: string; bold: boolean; italic: boolean }) => number;

export function itemBounds(item: EditorItem, measure: MeasureLine): Rect {
  if ('points' in item) return boundsOf(item.points, item.width / 2);
  if ('from' in item) return boundsOf([item.from, item.to], Math.max(item.stroke, 3));
  if ('text' in item) {
    const lines = item.text.split('\n');
    return { left: item.left, top: item.top, width: Math.max(4, ...lines.map((line) => measure(line, item) * item.fontSize)), height: lines.length * EDITOR_LINE_HEIGHT * item.fontSize };
  }
  return { left: item.left, top: item.top, width: item.width, height: item.height };
}

function boundsOf(points: readonly Point[], margin: number): Rect {
  const xs = points.map((point) => point[0]);
  const ys = points.map((point) => point[1]);
  const left = Math.min(...xs) - margin;
  const top = Math.min(...ys) - margin;
  return { left, top, width: Math.max(...xs) + margin - left, height: Math.max(...ys) + margin - top };
}

export function moveItem<T extends EditorItem>(item: T, dx: number, dy: number): T {
  if ('points' in item) return { ...item, points: item.points.map(([x, y]) => [x + dx, y + dy] as Point) };
  if ('from' in item) return { ...item, from: [item.from[0] + dx, item.from[1] + dy], to: [item.to[0] + dx, item.to[1] + dy] };
  return { ...item, left: item.left + dx, top: item.top + dy };
}

/** Kutu sayfadan taşmasın; sayfadan büyükse en az bir kısmı içeride kalsın. */
export function keepInside(bounds: Rect, dx: number, dy: number, page: Size): { dx: number; dy: number } {
  const limit = (start: number, size: number, delta: number, total: number) => {
    const low = Math.min(0, total - size);
    const high = Math.max(0, total - size);
    return Math.max(low, Math.min(high, start + delta)) - start;
  };
  return { dx: limit(bounds.left, bounds.width, dx, page.width), dy: limit(bounds.top, bounds.height, dy, page.height) };
}

const MIN_SIDE = 6;

/** Sağ alt köşeden boyutlandırma. Görsel oranını korur, yazı puntosunu değiştirir. */
export function resizeItem<T extends EditorItem>(item: T, bounds: Rect, dx: number, dy: number): T {
  if ('points' in item || 'from' in item) return item;
  if ('text' in item) {
    const scale = Math.max((bounds.width + dx) / bounds.width, (bounds.height + dy) / bounds.height);
    return { ...item, fontSize: Math.round(Math.max(5, Math.min(144, item.fontSize * scale)) * 2) / 2 };
  }
  if (item.kind === 'gorsel') {
    const scale = Math.max(MIN_SIDE / Math.min(item.width, item.height), Math.max((item.width + dx) / item.width, (item.height + dy) / item.height));
    return { ...item, width: item.width * scale, height: item.height * scale };
  }
  return { ...item, width: Math.max(MIN_SIDE, item.width + dx), height: Math.max(MIN_SIDE, item.height + dy) };
}

export function rectFrom(a: Point, b: Point): Rect {
  return { left: Math.min(a[0], b[0]), top: Math.min(a[1], b[1]), width: Math.abs(a[0] - b[0]), height: Math.abs(a[1] - b[1]) };
}
