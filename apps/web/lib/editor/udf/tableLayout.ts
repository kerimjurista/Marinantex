import type { TableCellNode, TableNode } from "./types";

export type TableSlot = { cell: TableCellNode | null; column: number; colSpan: number; continues: boolean };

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
      for (let index = rowIndex; index <= last; index += 1) {
        rows[index]?.push({ cell: index === rowIndex ? cell : null, column, colSpan: cell.colSpan, continues: index < last });
      }
      column += cell.colSpan;
    }
    skipCovered();
    columnCount = Math.max(columnCount, column);
  });
  for (const slots of rows) slots.sort((a, b) => a.column - b.column);
  return { rows, columnCount };
}
