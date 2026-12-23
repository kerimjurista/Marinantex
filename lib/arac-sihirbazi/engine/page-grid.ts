import type { Border, Borders } from './flow';
import type { Box, Rule } from './page-graphics';

// Kesişen çizgilerden tablo bulur: satır ve sütun yerleri, birleşik hücreler, hangi kenarın çizili olduğu.

export interface GridCell {
  row: number;
  column: number;
  rowSpan: number;
  colSpan: number;
  box: Box;
  borders: Borders;
}

export interface Grid {
  box: Box;
  /** Sütun ve satır sınırları (sütun sayısı + 1, satır sayısı + 1). */
  xs: number[];
  ys: number[];
  cells: GridCell[];
}

const NEAR = 3;
/** İki sınır bundan yakınsa çift çizgidir, ayrı satır ya da sütun değildir. */
const MIN_CELL = 4;

function cluster(values: readonly number[]): number[] {
  const groups: number[][] = [];
  for (const value of [...values].sort((a, b) => a - b)) {
    const last = groups[groups.length - 1];
    if (last && value - last[0] < MIN_CELL) last.push(value);
    else groups.push([value]);
  }
  return groups.map((group) => group.reduce((sum, value) => sum + value, 0) / group.length);
}

function components(rules: readonly Rule[]): Rule[][] {
  const parent = rules.map((_, index) => index);
  const root = (index: number): number => (parent[index] === index ? index : (parent[index] = root(parent[index])));
  const vertical = rules.flatMap((rule, index) => (rule.vertical ? [index] : []));
  const horizontal = rules.flatMap((rule, index) => (rule.vertical ? [] : [index]));
  for (const h of horizontal) {
    for (const v of vertical) {
      const a = rules[h];
      const b = rules[v];
      if (b.at > a.from - NEAR && b.at < a.to + NEAR && a.at > b.from - NEAR && a.at < b.to + NEAR) parent[root(h)] = root(v);
    }
  }
  const groups = new Map<number, Rule[]>();
  rules.forEach((rule, index) => groups.set(root(index), [...(groups.get(root(index)) ?? []), rule]));
  return [...groups.values()];
}

function buildGrid(rules: readonly Rule[]): Grid | null {
  const horizontal = rules.filter((rule) => !rule.vertical);
  const vertical = rules.filter((rule) => rule.vertical);
  if (horizontal.length < 2 || vertical.length === 0) return null;
  const xs = cluster(vertical.map((rule) => rule.at));
  const ys = cluster(horizontal.map((rule) => rule.at));
  // Yan kenarı çizilmemiş tabloda ilk ve son sütun, yatay çizgilerin ucuna kadar sürer.
  const left = Math.min(...horizontal.map((rule) => rule.from));
  const right = Math.max(...horizontal.map((rule) => rule.to));
  const top = Math.min(...vertical.map((rule) => rule.from));
  const bottom = Math.max(...vertical.map((rule) => rule.to));
  if (left < xs[0] - 6) xs.unshift(left);
  if (right > xs[xs.length - 1] + 6) xs.push(right);
  if (top < ys[0] - 6) ys.unshift(top);
  if (bottom > ys[ys.length - 1] + 6) ys.push(bottom);
  const columns = xs.length - 1;
  const rows = ys.length - 1;
  if (columns < 1 || rows < 1 || columns * rows > 20_000) return null;

  const find = (list: readonly Rule[], at: number, from: number, to: number): Border | null => {
    const middle = (from + to) / 2;
    const rule = list.find((item) => Math.abs(item.at - at) <= NEAR && item.from <= middle && item.to >= middle);
    return rule ? { width: Math.max(0.25, Math.min(3, rule.width)), color: rule.color } : null;
  };
  const verticalAt = ys.slice(1).map((_, row) => xs.map((x) => find(vertical, x, ys[row], ys[row + 1])));
  const horizontalAt = ys.map((y) => xs.slice(1).map((_, column) => find(horizontal, y, xs[column], xs[column + 1])));

  // Arasında çizgi olmayan komşu hücreler birleşiktir; birleşik bölge her zaman dikdörtgene tamamlanır.
  const owner: (GridCell | null)[][] = Array.from({ length: rows }, () => Array<GridCell | null>(columns).fill(null));
  const cells: GridCell[] = [];
  const area = (row: number, column: number) => {
    let r1 = row;
    let r2 = row;
    let c1 = column;
    let c2 = column;
    for (let changed = true; changed; ) {
      changed = false;
      for (let r = r1; r <= r2; r++) {
        if (c2 + 1 < columns && !verticalAt[r][c2 + 1]) { c2++; changed = true; break; }
        if (c1 > 0 && !verticalAt[r][c1]) { c1--; changed = true; break; }
      }
      for (let c = c1; c <= c2; c++) {
        if (r2 + 1 < rows && !horizontalAt[r2 + 1][c]) { r2++; changed = true; break; }
        if (r1 > 0 && !horizontalAt[r1][c]) { r1--; changed = true; break; }
      }
    }
    return { r1, r2, c1, c2 };
  };
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      if (owner[row][column]) continue;
      let { r1, r2, c1, c2 } = area(row, column);
      // Düzensiz çizimde başka bir hücrenin alanına taşan bölge tek hücreye indirilir.
      if (owner.slice(r1, r2 + 1).some((line) => line.slice(c1, c2 + 1).some(Boolean))) {
        r1 = r2 = row;
        c1 = c2 = column;
      }
      const cell: GridCell = {
        row: r1,
        column: c1,
        rowSpan: r2 - r1 + 1,
        colSpan: c2 - c1 + 1,
        box: { left: xs[c1], right: xs[c2 + 1], top: ys[r1], bottom: ys[r2 + 1] },
        borders: { top: horizontalAt[r1][c1], bottom: horizontalAt[r2 + 1][c1], left: verticalAt[r1][c1], right: verticalAt[r1][c2 + 1] },
      };
      for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) owner[r][c] = cell;
      cells.push(cell);
    }
  }
  return { box: { left: xs[0], right: xs[columns], top: ys[0], bottom: ys[rows] }, xs, ys, cells };
}

/** Çizgileri tablolara ve tabloya ait olmayanlara ayırır. Sayfayı çevreleyen süs çerçevesi tablo sayılmaz. */
export function detectGrids(rules: readonly Rule[], page: { width: number; height: number }): { grids: Grid[]; rest: Rule[] } {
  const grids: Grid[] = [];
  const rest: Rule[] = [];
  for (const group of components(rules)) {
    const grid = buildGrid(group);
    if (!grid) {
      rest.push(...group);
      continue;
    }
    const { box, cells } = grid;
    const single = cells.length === 1;
    if (single && (box.right - box.left) * (box.bottom - box.top) > page.width * page.height * 0.5) continue;
    grids.push(grid);
  }
  return { grids: grids.sort((a, b) => a.box.top - b.box.top), rest };
}
