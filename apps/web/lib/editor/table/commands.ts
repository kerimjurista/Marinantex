import type { Editor } from "@tiptap/react";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { CellSelection, TableMap, addColumn, addRow, isInTable, selectedRect, type Rect } from "@tiptap/pm/tables";
import { ALL_EDGES, readEdges } from "../udf/tableLayout";

export const MIN_COLUMN_PX = 24;
export const TABLE_SHADES = ["#d9d9d9", "#f2f2f2", "#dbe5f1", "#c6d9f0", "#e2efd9", "#fff2cc", "#fbe4d5", "#f4cccc", "#ead1dc", "#d9d2e9", "#a6a6a6", "#ffffff"] as const;

export type BorderKind = "all" | "none" | "outer" | "inner" | "horizontal" | "top" | "bottom" | "left" | "right";
export type VerticalAlign = "top" | "middle" | "bottom";
export type TableDesign = "grid" | "header" | "banded" | "lines" | "outline" | "none";

type Edge = "t" | "r" | "b" | "l";
/** `pos` tablonun başladığı yer, `start` ilk satırın başladığı yerdir. */
type Place = { table: ProseMirrorNode; pos: number; start: number; map: TableMap; rect: Rect; cells: boolean };

function placeOf(state: EditorState): Place | null {
  if (!isInTable(state)) return null;
  const rect = selectedRect(state);
  return { table: rect.table, pos: rect.tableStart - 1, start: rect.tableStart, map: rect.map, rect, cells: state.selection instanceof CellSelection };
}

const whole = (map: TableMap): Rect => ({ left: 0, top: 0, right: map.width, bottom: map.height });

/** Tablonun bütün satırlarında sayılan sütun genişlikleri; biri bile yazılmamışsa `null`. */
export function readWidths(table: ProseMirrorNode, map = TableMap.get(table)): number[] | null {
  const widths: Array<number | undefined> = Array.from({ length: map.width });
  for (const pos of new Set(map.map)) {
    const { left, right } = map.findCell(pos);
    const own = table.nodeAt(pos)?.attrs.colwidth as number[] | null | undefined;
    for (let column = left; column < right; column += 1) widths[column] ??= own?.[column - left] || undefined;
  }
  return widths.every((width): width is number => Boolean(width)) ? widths : null;
}

export function writeWidths(tr: Transaction, tablePos: number, widths: readonly number[] | null) {
  const table = tr.doc.nodeAt(tablePos);
  if (!table) return;
  const map = TableMap.get(table);
  for (const pos of new Set(map.map)) {
    const { left, right } = map.findCell(pos);
    tr.setNodeAttribute(tablePos + 1 + pos, "colwidth", widths ? widths.slice(left, right).map(Math.round) : null);
  }
}

function lookOf(cell: ProseMirrorNode | null | undefined) {
  return { background: cell?.attrs.background ?? null, verticalAlign: cell?.attrs.verticalAlign ?? null, edges: cell?.attrs.edges ?? null };
}

/**
 * Verilen çizgiye satır veya sütun ekler. Yeni hücreler `like` yönündeki komşusunun çizgisini,
 * rengini ve paragraf hizasını, yeni satır yüksekliğini de alır; sütunların toplam genişliği değişmez.
 */
export function insertAtLine(state: EditorState, tablePos: number, axis: "row" | "column", line: number, like: "before" | "after" = "before"): Transaction | null {
  const table = state.doc.nodeAt(tablePos);
  if (!table || table.type.spec.tableRole !== "table") return null;
  const map = TableMap.get(table);
  const { tr } = state;
  const rect = { map, table, tableStart: tablePos + 1, ...whole(map) };
  const size = axis === "row" ? map.height : map.width;
  const after = line === 0 || (like === "after" && line < size);
  const model = after ? line : line - 1;
  if (axis === "row") addRow(tr, rect, line);
  else addColumn(tr, rect, line);

  const grown = tr.doc.nodeAt(tablePos);
  if (!grown) return null;
  const next = TableMap.get(grown);
  const other = after ? line + 1 : line - 1;
  const seen = new Set<number>();
  const count = axis === "row" ? next.width : next.height;
  for (let index = 0; index < count; index += 1) {
    const at = (value: number) => (axis === "row" ? next.map[value * next.width + index] : next.map[index * next.width + value])!;
    const pos = at(line);
    const beside = at(other);
    // Ortadan geçilen birleşik hücre yeni değildir, yalnızca büyümüştür.
    if (seen.has(pos) || pos === beside) continue;
    seen.add(pos);
    const cell = grown.nodeAt(pos);
    const source = grown.nodeAt(beside);
    if (!cell || cell.textContent) continue;
    tr.setNodeMarkup(tablePos + 1 + pos, undefined, { ...cell.attrs, ...lookOf(source) });
    const paragraph = cell.firstChild;
    const align = source?.firstChild?.attrs.textAlign as string | undefined;
    if (align && paragraph?.type.name === "paragraph") tr.setNodeAttribute(tablePos + 2 + pos, "textAlign", align);
  }
  if (axis === "row") writeRowHeights(tr, tablePos, new Map([[line, (table.child(model).attrs.height as number | null) ?? null]]));
  else {
    const widths = readWidths(table, map);
    if (widths) {
      const total = widths.reduce((sum, width) => sum + width, 0);
      const all = [...widths.slice(0, line), widths[model] ?? MIN_COLUMN_PX, ...widths.slice(line)];
      const factor = total / all.reduce((sum, width) => sum + width, 0);
      writeWidths(tr, tablePos, all.map((width) => Math.max(MIN_COLUMN_PX, width * factor)));
    }
  }
  return tr;
}

function finish(editor: Editor, tr: Transaction) {
  editor.view.dispatch(tr);
  editor.view.focus();
}

export function insertBeside(editor: Editor, side: "above" | "below" | "left" | "right") {
  const place = placeOf(editor.state);
  if (!place) return;
  const { rect, pos } = place;
  const row = side === "above" || side === "below";
  const line = { above: rect.top, below: rect.bottom, left: rect.left, right: rect.right }[side];
  const tr = insertAtLine(editor.state, pos, row ? "row" : "column", line, side === "above" || side === "left" ? "after" : "before");
  if (tr) finish(editor, tr);
}

/** Tablonun kenarındaki artı düğmesi: ekler ve imleci yeni hücreye koyar. */
export function insertAndEnter(editor: Editor, tablePos: number, axis: "row" | "column", line: number) {
  const tr = insertAtLine(editor.state, tablePos, axis, line);
  const table = tr?.doc.nodeAt(tablePos);
  if (!tr || !table) return;
  const map = TableMap.get(table);
  const pos = map.map[axis === "row" ? line * map.width : line]!;
  tr.setSelection(TextSelection.near(tr.doc.resolve(tablePos + 2 + pos)));
  finish(editor, tr);
}

export function selectTable(editor: Editor, tablePos: number, part?: { axis: "row" | "column"; index: number }) {
  const table = editor.state.doc.nodeAt(tablePos);
  if (!table) return;
  const map = TableMap.get(table);
  const rect = whole(map);
  if (part?.axis === "row") Object.assign(rect, { top: part.index, bottom: part.index + 1 });
  if (part?.axis === "column") Object.assign(rect, { left: part.index, right: part.index + 1 });
  const first = map.map[rect.top * map.width + rect.left]!;
  const last = map.map[(rect.bottom - 1) * map.width + rect.right - 1]!;
  finish(editor, editor.state.tr.setSelection(CellSelection.create(editor.state.doc, tablePos + 1 + first, tablePos + 1 + last)));
}

/** Bütün hücrelerin çizgilerini tek tek yazılı hâle getirir, `change` ile değiştirir ve sadeleştirerek saklar. */
function rewriteEdges(tr: Transaction, tablePos: number, change: (edges: Map<number, Set<Edge>>, map: TableMap) => void) {
  const table = tr.doc.nodeAt(tablePos);
  if (!table) return;
  const map = TableMap.get(table);
  const fallback = table.attrs.tableStyle === "borderless" ? "" : ALL_EDGES;
  const edges = new Map<number, Set<Edge>>();
  for (const pos of map.map) edges.set(pos, new Set([...(readEdges(table.nodeAt(pos)?.attrs.edges) ?? fallback)] as Edge[]));
  change(edges, map);
  const values = [...edges.values()];
  const none = values.every((set) => set.size === 0);
  for (const [pos, set] of edges) tr.setNodeAttribute(tablePos + 1 + pos, "edges", none || set.size === 4 ? null : [...ALL_EDGES].filter((edge) => set.has(edge as Edge)).join(""));
  if ((table.attrs.tableStyle === "borderless") !== none) tr.setNodeAttribute(tablePos, "tableStyle", none ? "borderless" : "grid");
}

/** Bir hücrenin kenarını değiştirirken o çizgiyi paylaşan komşuları da değiştirir. */
function setEdge(edges: Map<number, Set<Edge>>, map: TableMap, pos: number, edge: Edge, visible: boolean) {
  const rect = map.findCell(pos);
  const mark = (target: number, side: Edge) => (visible ? edges.get(target)?.add(side) : edges.get(target)?.delete(side));
  mark(pos, edge);
  const opposite: Record<Edge, Edge> = { t: "b", b: "t", l: "r", r: "l" };
  const neighbours: number[] = [];
  if (edge === "t" || edge === "b") {
    const row = edge === "t" ? rect.top - 1 : rect.bottom;
    if (row >= 0 && row < map.height) for (let column = rect.left; column < rect.right; column += 1) neighbours.push(map.map[row * map.width + column]!);
  } else {
    const column = edge === "l" ? rect.left - 1 : rect.right;
    if (column >= 0 && column < map.width) for (let row = rect.top; row < rect.bottom; row += 1) neighbours.push(map.map[row * map.width + column]!);
  }
  for (const other of neighbours) mark(other, opposite[edge]);
}

function applyBorders(tr: Transaction, tablePos: number, area: Rect | null, kind: BorderKind) {
  rewriteEdges(tr, tablePos, (edges, map) => {
    const rect = area ?? whole(map);
    const cells = map.cellsInRect(rect).map((pos) => ({ pos, at: map.findCell(pos) }));
    const sides = (at: Rect): Record<Edge, boolean> => ({ t: at.top <= rect.top, r: at.right >= rect.right, b: at.bottom >= rect.bottom, l: at.left <= rect.left });
    const single: Partial<Record<BorderKind, Edge>> = { top: "t", bottom: "b", left: "l", right: "r" };
    const one = single[kind];
    if (one) {
      // Word'deki gibi: çizgi varsa kaldırır, yoksa koyar.
      const targets = cells.filter(({ at }) => sides(at)[one]);
      const visible = !targets.every(({ pos }) => edges.get(pos)?.has(one));
      for (const { pos } of targets) setEdge(edges, map, pos, one, visible);
      return;
    }
    for (const { pos, at } of cells) {
      const outer = sides(at);
      for (const edge of ["t", "r", "b", "l"] as const) {
        if (kind === "inner" && outer[edge]) continue;
        const visible = kind === "all" || kind === "inner" || (kind === "outer" && outer[edge]) || (kind === "horizontal" && (edge === "t" || edge === "b"));
        setEdge(edges, map, pos, edge, visible);
      }
    }
  });
}

/** Hücre seçiliyse o hücrelere, yalnızca imleç tablodaysa tablonun tamamına uygulanır. */
export function setBorders(editor: Editor, kind: BorderKind) {
  const place = placeOf(editor.state);
  if (!place) return;
  const { tr } = editor.state;
  applyBorders(tr, place.pos, place.cells ? place.rect : null, kind);
  finish(editor, tr);
}

function setCellLook(editor: Editor, name: "background" | "verticalAlign", value: string | null) {
  const place = placeOf(editor.state);
  if (!place) return;
  const { tr } = editor.state;
  for (const pos of place.map.cellsInRect(place.rect)) tr.setNodeAttribute(place.start + pos, name, value);
  finish(editor, tr);
}

export const setShading = (editor: Editor, color: string | null) => setCellLook(editor, "background", color === "#ffffff" ? null : color);
export const setVerticalAlign = (editor: Editor, align: VerticalAlign) => setCellLook(editor, "verticalAlign", align === "top" ? null : align);

/** İmlecin olduğu hücrenin görünüşü ve ölçüsü; tablo dışında `null`. */
export function activeCell(editor: Editor): { background: string | null; verticalAlign: VerticalAlign; rowHeight: number | null; columnWidth: number | null; cells: boolean } | null {
  const place = placeOf(editor.state);
  if (!place) return null;
  const { table, map, rect } = place;
  const cell = table.nodeAt(map.map[rect.top * map.width + rect.left]!);
  return {
    background: (cell?.attrs.background as string | null) ?? null,
    verticalAlign: (cell?.attrs.verticalAlign as VerticalAlign | null) ?? "top",
    rowHeight: (table.child(rect.top).attrs.height as number | null) ?? null,
    columnWidth: readWidths(table, map)?.[rect.left] ?? null,
    cells: place.cells,
  };
}

function rowPositions(table: ProseMirrorNode, start: number): number[] {
  const positions: number[] = [];
  table.forEach((_row, offset) => positions.push(start + offset));
  return positions;
}

export function writeRowHeights(tr: Transaction, tablePos: number, heights: ReadonlyMap<number, number | null>) {
  const table = tr.doc.nodeAt(tablePos);
  if (!table) return;
  const rows = rowPositions(table, tablePos + 1);
  for (const [row, height] of heights) if (rows[row] !== undefined) tr.setNodeAttribute(rows[row], "height", height ? Math.round(height * 10) / 10 : null);
}

/** `null` satırı yazının yüksekliğine geri döndürür. */
export function setRowHeight(editor: Editor, height: number | null) {
  const place = placeOf(editor.state);
  if (!place) return;
  const { tr } = editor.state;
  writeRowHeights(tr, place.pos, new Map(Array.from({ length: place.rect.bottom - place.rect.top }, (_, index) => [place.rect.top + index, height])));
  finish(editor, tr);
}

/** Bütün satırları en yüksek satırın boyuna getirir. */
export function equalizeRows(editor: Editor) {
  const place = placeOf(editor.state);
  if (!place) return;
  const rows = rowPositions(place.table, place.start).map((pos) => {
    const element = editor.view.nodeDOM(pos);
    return element instanceof HTMLElement ? element.offsetHeight : 0;
  });
  const height = Math.max(...rows);
  const { tr } = editor.state;
  writeRowHeights(tr, place.pos, new Map(rows.map((_, index) => [index, height])));
  finish(editor, tr);
}

export function selectAround(editor: Editor, part: "row" | "column" | "table") {
  const place = placeOf(editor.state);
  if (!place) return;
  selectTable(editor, place.pos, part === "table" ? undefined : { axis: part, index: part === "row" ? place.rect.top : place.rect.left });
}

/** Hazır tablo görünümleri; yazıya ve birleştirmelere dokunmaz. */
export function writeDesign(tr: Transaction, pos: number, design: TableDesign) {
  const table = tr.doc.nodeAt(pos);
  if (!table) return;
  const map = TableMap.get(table);
  const headed = design === "header" || design === "banded" || design === "lines";
  for (const cellPos of new Set(map.map)) {
    const { top } = map.findCell(cellPos);
    const cell = table.nodeAt(cellPos)!;
    const shade = design === "header" || design === "banded" ? (top === 0 ? "#d9d9d9" : design === "banded" && top % 2 === 0 ? "#f2f2f2" : null) : null;
    const type = table.type.schema.nodes[headed && top === 0 ? "tableHeader" : "tableCell"];
    tr.setNodeMarkup(pos + 1 + cellPos, type, { ...cell.attrs, background: shade });
  }
  if (design === "outline") {
    applyBorders(tr, pos, null, "none");
    applyBorders(tr, pos, null, "outer");
  } else {
    applyBorders(tr, pos, null, design === "none" ? "none" : design === "lines" ? "horizontal" : "all");
  }
}

export function applyDesign(editor: Editor, design: TableDesign) {
  const place = placeOf(editor.state);
  if (!place) return;
  const { tr } = editor.state;
  writeDesign(tr, place.pos, design);
  finish(editor, tr);
}
