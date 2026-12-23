import { Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { TableMap, cellAround } from "@tiptap/pm/tables";
import { MIN_COLUMN_PX, writeRowHeights, writeWidths } from "./commands";

/** Çizginin iki yanında, farenin tuttuğu pay (ekran pikseli). */
const GRIP_PX = 4;
const MIN_ROW_PX = 14;

type Grip = { axis: "column" | "row"; line: number; tablePos: number; table: HTMLElement };
export type TableLines = { columns: number[]; rows: number[] };

/** Tablonun ekrandaki sütun ve satır çizgileri. Birleşik hücrelerin gizlediği çizgi eşit bölünmüş sayılır. */
export function tableLines(view: EditorView, tablePos: number): TableLines | null {
  const table = view.state.doc.nodeAt(tablePos);
  const element = view.nodeDOM(tablePos);
  if (!table || !(element instanceof HTMLElement)) return null;
  const box = (element.querySelector("table") ?? element).getBoundingClientRect();
  const map = TableMap.get(table);
  const columns: Array<number | undefined> = Array.from({ length: map.width + 1 });
  const rows: Array<number | undefined> = Array.from({ length: map.height + 1 });
  columns[0] = box.left;
  columns[map.width] = box.right;
  for (const pos of new Set(map.map)) {
    const cell = view.nodeDOM(tablePos + 1 + pos);
    if (!(cell instanceof HTMLElement)) continue;
    const rect = cell.getBoundingClientRect();
    const at = map.findCell(pos);
    columns[at.left] ??= rect.left;
    columns[at.right] ??= rect.right;
    rows[at.top] ??= rect.top;
    rows[at.bottom] = Math.max(rows[at.bottom] ?? 0, rect.bottom);
  }
  return { columns: fillGaps(columns), rows: fillGaps(rows) };
}

function fillGaps(values: Array<number | undefined>): number[] {
  const output: number[] = [];
  values.forEach((value, index) => {
    if (value !== undefined) return void output.push(value);
    const previous = output[index - 1] ?? 0;
    const nextIndex = values.findIndex((item, at) => at > index && item !== undefined);
    const next = values[nextIndex] ?? previous;
    output.push(previous + (next - previous) / Math.max(1, nextIndex - index + 1));
  });
  return output;
}

function gripAt(view: EditorView, event: MouseEvent): Grip | null {
  const cell = event.target instanceof Element ? event.target.closest<HTMLElement>("td, th") : null;
  const table = cell?.closest("table");
  if (!cell || !table || !view.dom.contains(cell) || cell.closest("[data-page-spacer]")) return null;
  const box = cell.getBoundingClientRect();
  const near = {
    left: event.clientX - box.left <= GRIP_PX,
    right: box.right - event.clientX <= GRIP_PX,
    top: event.clientY - box.top <= GRIP_PX - 1,
    bottom: box.bottom - event.clientY <= GRIP_PX - 1,
  };
  if (!near.left && !near.right && !near.top && !near.bottom) return null;
  const $cell = cellAround(view.state.doc.resolve(view.posAtDOM(cell, 0)));
  if (!$cell) return null;
  const tableNode = $cell.node(-1);
  const map = TableMap.get(tableNode);
  const at = map.findCell($cell.pos - $cell.start(-1));
  const grip = { tablePos: $cell.before(-1), table };
  if (near.right && at.right < map.width) return { ...grip, axis: "column", line: at.right };
  if (near.left && at.left > 0) return { ...grip, axis: "column", line: at.left };
  if (near.bottom) return { ...grip, axis: "row", line: at.bottom };
  if (near.top && at.top > 0) return { ...grip, axis: "row", line: at.top };
  return null;
}

function rowElement(view: EditorView, { tablePos, line }: Grip): HTMLElement | null {
  let pos = tablePos + 1;
  view.state.doc.nodeAt(tablePos)?.forEach((_row, offset, index) => {
    if (index === line - 1) pos = tablePos + 1 + offset;
  });
  const element = view.nodeDOM(pos);
  return element instanceof HTMLElement ? element : null;
}

/** Word'deki kesik çizgi; ölçü, fare bırakılınca belgeye yazılır. */
function drag(view: EditorView, grip: Grip, event: MouseEvent) {
  const lines = tableLines(view, grip.tablePos);
  if (!lines) return;
  const column = grip.axis === "column";
  const along = column ? lines.columns : lines.rows;
  const scale = grip.table.getBoundingClientRect().width / (grip.table.offsetWidth || 1) || 1;
  const origin = along[grip.line] ?? 0;
  // Satır yeni sayfanın başındaysa üstündeki çizgi önceki sayfadadır; bu yüzden kendi boyu ölçülür.
  const row = column ? null : rowElement(view, grip);
  const before = row ? origin - row.getBoundingClientRect().height : (along[grip.line - 1] ?? origin);
  const after = along[grip.line + 1];
  const least = before + (column ? MIN_COLUMN_PX : MIN_ROW_PX) * scale;
  const most = column && after !== undefined ? after - MIN_COLUMN_PX * scale : Infinity;
  const start = column ? event.clientX : event.clientY;
  const box = grip.table.getBoundingClientRect();
  const guide = document.body.appendChild(document.createElement("div"));
  guide.setAttribute("aria-hidden", "true");
  guide.style.cssText = `position:fixed;z-index:400;pointer-events:none;border:0 dashed #1d4ed8;${column ? `top:${box.top}px;height:${box.height}px;border-left-width:1px` : `left:${box.left}px;width:${box.width}px;border-top-width:1px`}`;
  let place = origin;
  const move = (moved: MouseEvent) => {
    place = Math.max(least, Math.min(most, origin + (column ? moved.clientX : moved.clientY) - start));
    guide.style[column ? "left" : "top"] = `${place}px`;
  };
  const stop = (commit: boolean) => {
    guide.remove();
    window.removeEventListener("mousemove", move);
    window.removeEventListener("mouseup", finish);
    window.removeEventListener("keydown", cancel, true);
    if (!commit || Math.abs(place - origin) < 1) return;
    const { tr } = view.state;
    if (column) {
      const all = lines.columns.map((value, index) => (index === grip.line ? place : value));
      writeWidths(tr, grip.tablePos, all.slice(1).map((value, index) => (value - (all[index] ?? 0)) / scale));
    } else {
      writeRowHeights(tr, grip.tablePos, new Map([[grip.line - 1, (place - before) / scale]]));
    }
    view.dispatch(tr);
  };
  const finish = () => stop(true);
  const cancel = (key: KeyboardEvent) => {
    if (key.key !== "Escape") return;
    key.preventDefault();
    key.stopPropagation();
    stop(false);
  };
  move(event);
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", finish);
  window.addEventListener("keydown", cancel, true);
}

/** Sütun çizgisi yalnız iki yanındaki sütunları değiştirir, tablo sayfadan taşmaz. Satırın alt çizgisi yüksekliğini değiştirir. */
export function tableResize(): Plugin {
  const show = (view: EditorView, axis: Grip["axis"] | "") => {
    if (axis) view.dom.dataset.tableGrip = axis;
    else delete view.dom.dataset.tableGrip;
  };
  return new Plugin({
    props: {
      handleDOMEvents: {
        mousemove: (view, event) => {
          if (view.editable && event.buttons === 0) show(view, gripAt(view, event)?.axis ?? "");
          return false;
        },
        mouseleave: (view) => {
          show(view, "");
          return false;
        },
        mousedown: (view, event) => {
          const grip = view.editable && event.button === 0 ? gripAt(view, event) : null;
          if (!grip) return false;
          event.preventDefault();
          drag(view, grip, event);
          return true;
        },
      },
    },
  });
}
