import type { TableCellNode, TableNode } from "./types";

export type CellEdges = Record<"top" | "right" | "bottom" | "left", boolean>;
export type TableSlot = {
  cell: TableCellNode | null;
  column: number;
  colSpan: number;
  continues: boolean;
  /** Komşu hücreyle ortak çizgi, ikisinden biri istiyorsa görünür. */
  edges: CellEdges;
};

/** Kenarların belgede yazıldığı sıra. */
export const ALL_EDGES = "trbl";

export function readEdges(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !/^[trbl]*$/.test(raw)) return undefined;
  return [...ALL_EDGES].filter((edge) => raw.includes(edge)).join("");
}

/** Aşağı doğru birleşen hücrelerin kapladığı yerleri boş tutar; yoksa sonraki satırın hücreleri sola kayar. */
export function layoutTable(node: TableNode): { rows: TableSlot[][]; columnCount: number } {
  const rows: TableSlot[][] = node.rows.map(() => []);
  let columnCount = 1;
  node.rows.forEach((row, rowIndex) => {
    let column = 0;
    const skipCovered = () => {
      for (;;) {
        const covered = rows[rowIndex]?.find((slot) => slot.column === column);
        if (!covered) return;
        column += covered.colSpan;
      }
    };
    for (const cell of row.cells) {
      skipCovered();
      const last = Math.min(rows.length, rowIndex + cell.rowSpan) - 1;
      const own = cell.edges ?? (node.border === "none" ? "" : ALL_EDGES);
      for (let index = rowIndex; index <= last; index += 1) {
        rows[index]?.push({
          cell: index === rowIndex ? cell : null,
          column,
          colSpan: cell.colSpan,
          continues: index < last,
          edges: {
            top: index === rowIndex && own.includes("t"),
            right: own.includes("r"),
            bottom: index === last && own.includes("b"),
            left: own.includes("l"),
          },
        });
      }
      column += cell.colSpan;
    }
    skipCovered();
    columnCount = Math.max(columnCount, column);
  });
  for (const slots of rows) slots.sort((a, b) => a.column - b.column);
  joinEdges(rows);
  return { rows, columnCount };
}

function joinEdges(rows: TableSlot[][]) {
  const overlaps = (a: TableSlot, b: TableSlot) => a.column < b.column + b.colSpan && b.column < a.column + a.colSpan;
  rows.forEach((slots, rowIndex) => {
    slots.forEach((slot, index) => {
      const next = slots[index + 1];
      if (next && next.column === slot.column + slot.colSpan) {
        const visible = slot.edges.right || next.edges.left;
        slot.edges.right = visible;
        next.edges.left = visible;
      }
      // Birleşen hücrenin içinden çizgi geçmez.
      if (slot.continues) return;
      const below = (rows[rowIndex + 1] ?? []).filter((other) => overlaps(slot, other));
      if (!below.length) return;
      const covered = below.reduce((sum, other) => sum + Math.min(slot.column + slot.colSpan, other.column + other.colSpan) - Math.max(slot.column, other.column), 0);
      if (slot.edges.bottom) {
        for (const other of below) if (other.column >= slot.column && other.column + other.colSpan <= slot.column + slot.colSpan) other.edges.top = true;
      } else if (covered === slot.colSpan && below.every((other) => other.edges.top)) {
        slot.edges.bottom = true;
      }
    });
  });
}

/** Aşağı doğru birleşen hücrenin alttaki parçaları da aynı renkte görünür. */
export function coveringCell(grid: TableSlot[][], rowIndex: number, column: number): TableCellNode | null {
  for (let row = rowIndex - 1; row >= 0; row -= 1) {
    const slot = grid[row]?.find((item) => item.column === column);
    if (!slot?.continues) return null;
    if (slot.cell) return slot.cell;
  }
  return null;
}
