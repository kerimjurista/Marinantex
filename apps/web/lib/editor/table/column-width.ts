import type { Editor } from "@tiptap/react";
import { TableMap, isInTable, selectedRect } from "@tiptap/pm/tables";
import { MIN_COLUMN_PX, writeWidths } from "./commands";
import { tableLines } from "./resize";

/** İmlecin olduğu sütunu verilen genişliğe getirir; farkı öteki sütunlar oranlarıyla paylaşır. */
export function setColumnWidth(editor: Editor, width: number) {
  const { state, view } = editor;
  if (!isInTable(state)) return;
  const { tableStart, table, left } = selectedRect(state);
  const lines = tableLines(view, tableStart - 1);
  const element = view.nodeDOM(tableStart - 1);
  const grid = element instanceof HTMLElement ? (element.querySelector("table") ?? element) : null;
  const count = TableMap.get(table).width;
  if (!lines || !grid || count < 2) return;
  const scale = grid.getBoundingClientRect().width / (grid.offsetWidth || 1) || 1;
  const widths = lines.columns.slice(1).map((line, index) => (line - (lines.columns[index] ?? 0)) / scale);
  const total = widths.reduce((sum, value) => sum + value, 0);
  const own = Math.min(total - MIN_COLUMN_PX * (count - 1), Math.max(MIN_COLUMN_PX, width));
  const rest = total - (widths[left] ?? 0);
  const { tr } = state;
  writeWidths(tr, tableStart - 1, widths.map((value, index) => (index === left ? own : Math.max(MIN_COLUMN_PX, (value * (total - own)) / rest))));
  view.dispatch(tr);
  view.focus();
}
