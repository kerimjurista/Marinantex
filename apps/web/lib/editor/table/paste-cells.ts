import { Fragment, type Node as ProseMirrorNode, type Schema } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import { CellSelection, TableMap, __clipCells, __insertCells, __pastedCells, isInTable, selectionCell } from "@tiptap/pm/tables";

/** Birleşik hücreleri tek tek hücrelere ayırır; yazı ilk hücrede kalır, renk ve çizgiler hepsine geçer. */
function withoutMerges(schema: Schema, rows: Fragment[]): Fragment[] {
  const { table: tableType, tableRow } = schema.nodes;
  const table = tableType!.create(null, rows.map((row) => tableRow!.create(null, row)));
  const map = TableMap.get(table);
  return Array.from({ length: map.height }, (_, row) => {
    const cells: ProseMirrorNode[] = [];
    for (let column = 0; column < map.width; column += 1) {
      const pos = map.map[row * map.width + column]!;
      const cell = table.nodeAt(pos)!;
      const { left, top } = map.findCell(pos);
      const attrs = { ...cell.attrs, colspan: 1, rowspan: 1, colwidth: null };
      cells.push(left === column && top === row ? cell.type.create(attrs, cell.content) : cell.type.createAndFill(attrs)!);
    }
    return Fragment.from(cells);
  });
}

/**
 * Kopyalanan hücreleri tablodaki hücrelerin yerine yapıştırır. Kütüphanenin yapıştırması, alt veya sağ
 * kenardaki hücre birleşik olunca hata verip hiçbir şey yapmaz; o zaman hücreler ayrılarak yapıştırılır.
 */
export function pasteCells(): Plugin {
  return new Plugin({
    props: {
      handlePaste: (view, _event, slice) => {
        const { state } = view;
        const copied = isInTable(state) ? __pastedCells(slice) : null;
        if (!copied) return false;
        const $cell = selectionCell(state);
        const start = $cell.start(-1);
        const map = TableMap.get($cell.node(-1));
        const { selection } = state;
        const cells = selection instanceof CellSelection;
        const rect = cells ? map.rectBetween(selection.$anchorCell.pos - start, selection.$headCell.pos - start) : map.findCell($cell.pos - start);
        const paste = (rows: Fragment[]) => {
          const area = { ...copied, rows };
          __insertCells(state, view.dispatch, start, rect, cells ? __clipCells(area, rect.right - rect.left, rect.bottom - rect.top) : area);
        };
        try {
          paste(copied.rows);
        } catch {
          paste(withoutMerges(state.schema, copied.rows));
        }
        return true;
      },
    },
  });
}
