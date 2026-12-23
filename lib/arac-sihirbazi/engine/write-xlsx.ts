import { parseCellValue } from './cell-value';
import type { PdfToExcelOptions } from './excel-options';
import { buildZip, escapeXml, XML_HEAD } from './office-zip';
import { segmentText, type Segment } from './page-content';
import type { Grid, GridCell } from './page-grid';
import { buildParagraphs, isListRow, toRows, type Row } from './page-paragraphs';
import { splitColumns, type ReadPage, type ReadPdfResult } from './pdf-flow';
import { PdfEngineError } from './types';

// PDF sayfaları → Excel (.xlsx). Çizgili tablolar hücre hücre, çizgisiz tablolar sütun hizasına göre alınır.

interface OutCell {
  text: string;
  bold: boolean;
  align: 'left' | 'center' | 'right' | null;
  wrap: boolean;
  bordered: boolean;
  fill: string | null;
}
interface OutTable {
  page: number;
  top: number;
  bottom: number;
  ruled: boolean;
  widths: number[];
  rows: (OutCell | null)[][];
  merges: { row: number; column: number; rows: number; columns: number }[];
}

const near = (a: number, b: number, limit: number) => Math.abs(a - b) <= limit;
const isBold = (segments: readonly Segment[]) => segments.length > 0 && segments.every((segment) => segment.pieces.every((piece) => piece.style.bold || !/[\p{L}\p{N}]/u.test(piece.text)));

function cellFrom(rows: readonly Row[], box: { left: number; right: number }, padding: number, extra: Pick<OutCell, 'bordered' | 'fill'>): OutCell {
  const built = buildParagraphs(rows, { left: box.left + padding, right: box.right - padding }, { cell: true });
  const text = built.map(({ paragraph }) => paragraph.inlines.map((inline) => (inline.kind === 'text' ? inline.text : ' ')).join('')).join('\n');
  const aligns = new Set(built.map(({ paragraph }) => paragraph.align));
  const [align] = aligns;
  return { ...extra, text, bold: isBold(rows.flatMap((row) => row.segments)), align: aligns.size === 1 && (align === 'center' || align === 'right') ? align : rows.length > 0 && rows.every((row) => box.right - row.right > padding + 6) ? 'left' : null, wrap: rows.length > 1 };
}

const centerIn = (cell: GridCell, segment: Segment) => {
  const x = (segment.left + segment.right) / 2;
  const y = segment.baseline - segment.size * 0.3;
  return x >= cell.box.left && x <= cell.box.right && y >= cell.box.top && y <= cell.box.bottom;
};

/** Satır çizgisi çizilmemiş tablo: aynı hizada başlayan satırlar ayrı Excel satırı olur. */
function baselinesOf(lists: readonly (readonly Row[])[]): number[] | null {
  const filled = lists.filter((rows) => rows.length > 0);
  if (filled.length < 2) return null;
  const longest = filled.reduce((a, b) => (b.length > a.length ? b : a));
  if (longest.length < 2) return null;
  const lines = longest.map((row) => row.baseline);
  const fits = filled.every((rows) => rows.every((row) => lines.some((line) => near(line, row.baseline, row.size * 0.35))));
  const shared = lines.filter((line) => filled.filter((rows) => rows.some((row) => near(line, row.baseline, row.size * 0.35))).length >= 2).length;
  return fits && shared >= Math.max(2, lines.length * 0.8) ? lines : null;
}

function gridTable(grid: Grid, page: ReadPage): OutTable {
  const columns = grid.xs.length - 1;
  const table: OutTable = { page: page.number, top: grid.box.top, bottom: grid.box.bottom, ruled: true, widths: grid.xs.slice(1).map((x, index) => x - grid.xs[index]), rows: [], merges: [] };
  const segments = page.segments;
  const starts: number[] = [];
  const contents = new Map(grid.cells.map((cell) => [cell, toRows(segments.filter((segment) => centerIn(cell, segment)))]));
  const gaps = grid.cells.flatMap((cell) => (contents.get(cell) ?? []).map((row) => Math.min(row.left - cell.box.left, cell.box.right - row.right))).filter((gap) => gap > 0);
  const padding = Math.max(1, Math.min(6, ...gaps));
  const extraOf = (cell: GridCell) => ({
    bordered: Boolean(cell.borders.top || cell.borders.bottom || cell.borders.left || cell.borders.right),
    fill: page.fills.find((fill) => fill.color !== '#ffffff' && fill.left <= cell.box.left + 3 && fill.right >= cell.box.right - 3 && fill.top <= cell.box.top + 3 && fill.bottom >= cell.box.bottom - 3)?.color ?? null,
  });
  for (let row = 0; row < grid.ys.length - 1; row++) {
    const own = grid.cells.filter((cell) => cell.row === row);
    const covering = grid.cells.filter((cell) => cell.row <= row && cell.row + cell.rowSpan > row);
    starts.push(table.rows.length);
    const lines = covering.every((cell) => cell.rowSpan === 1) ? baselinesOf(own.map((cell) => contents.get(cell) ?? [])) : null;
    for (const line of lines ?? [null]) {
      const out: (OutCell | null)[] = Array<OutCell | null>(columns).fill(null);
      const index = table.rows.length;
      for (const cell of own) {
        const rows = (contents.get(cell) ?? []).filter((item) => line === null || near(item.baseline, line, item.size * 0.35));
        out[cell.column] = cellFrom(rows, cell.box, padding, extraOf(cell));
        for (let extra = 1; extra < cell.colSpan; extra++) out[cell.column + extra] = { ...out[cell.column]!, text: '' };
        if (cell.colSpan > 1 && cell.rowSpan === 1) table.merges.push({ row: index, column: cell.column, rows: 1, columns: cell.colSpan });
      }
      table.rows.push(out);
    }
  }
  for (const cell of grid.cells) {
    if (cell.rowSpan === 1) continue;
    const from = starts[cell.row];
    const to = cell.row + cell.rowSpan < starts.length ? starts[cell.row + cell.rowSpan] : table.rows.length;
    const head = table.rows[from][cell.column];
    for (let row = from + 1; row < to; row++) for (let column = cell.column; column < cell.column + cell.colSpan; column++) table.rows[row][column] = head ? { ...head, text: '' } : null;
    table.merges.push({ row: from, column: cell.column, rows: to - from, columns: cell.colSpan });
  }
  return table;
}

/** Satırların hiçbirinin dokunmadığı dikey boşluklar sütun sınırıdır. */
function columnsOf(rows: readonly Row[]): { left: number; right: number }[] {
  const spans = rows.flatMap((row) => row.segments.map(({ left, right }) => ({ left, right }))).sort((a, b) => a.left - b.left);
  const gap = (rows[0]?.size ?? 10) * 0.5;
  const columns: { left: number; right: number }[] = [];
  for (const span of spans) {
    const last = columns[columns.length - 1];
    if (last && span.left < last.right + gap) last.right = Math.max(last.right, span.right);
    else columns.push({ ...span });
  }
  return columns;
}

/** Çizgisiz tablolar: art arda gelen satırların parçaları aynı sütunlara düşüyorsa. */
function looseTables(page: ReadPage, rows: readonly Row[]): { tables: OutTable[]; rest: Row[] } {
  const tables: OutTable[] = [];
  const rest: Row[] = [];
  let group: Row[] = [];
  const close = () => {
    // Sondaki tek parçalı satır, ilk sütun dışındaki bir hücrenin devamıysa tabloda kalır.
    const starts = columnsOf(group.filter((row) => row.segments.length > 1)).slice(1);
    while (group.length > 0 && group[group.length - 1].segments.length < 2 && !starts.some((column) => near(column.left, group[group.length - 1].left, 2))) rest.push(group.pop()!);
    const many = group.filter((row) => row.segments.length > 1);
    const columns = columnsOf(group);
    const aligns = columns.map((column) => {
      const cells = group.flatMap((row) => row.segments.filter((segment) => segment.left < column.right && segment.right > column.left));
      const count = (test: (segment: Segment) => boolean) => cells.filter(test).length;
      return count((cell) => near(cell.right, column.right, 1.5)) > count((cell) => near(cell.left, column.left, 1.5)) ? ('right' as const) : ('left' as const);
    });
    if (many.length >= (columns.length > 2 ? 2 : 3) && columns.length > 1) {
      tables.push({
        page: page.number,
        top: group[0].top,
        bottom: group[group.length - 1].bottom,
        ruled: false,
        widths: columns.map((column, index) => (columns[index + 1]?.left ?? column.right + 6) - column.left),
        rows: group.map((row) =>
          columns.map((column, index) => {
            const own = row.segments.filter((segment) => segment.left < column.right && segment.right > column.left);
            if (own.length === 0) return null;
            return { text: own.map(segmentText).join(' '), bold: isBold(own), align: aligns[index], wrap: false, bordered: false, fill: null };
          }),
        ),
        merges: [],
      });
    } else rest.push(...group);
    group = [];
  };
  for (const row of rows) {
    if (isListRow(row)) {
      close();
      rest.push(row);
      continue;
    }
    const last = group[group.length - 1];
    if (last && row.baseline - last.baseline > row.size * 4) close();
    if (group.length === 0) {
      if (row.segments.length > 1) group = [row];
      else rest.push(row);
      continue;
    }
    // Sütunları birbirine bağlayan geniş satır (başlık, düz yazı) tabloyu bitirir.
    if (columnsOf([...group, row]).length < Math.max(2, columnsOf(group).length - (row.segments.length > 1 ? 1 : 0))) {
      close();
      if (row.segments.length > 1) group = [row];
      else rest.push(row);
    } else group.push(row);
  }
  close();
  return { tables, rest };
}

const rowText = (row: readonly (OutCell | null)[]) => row.map((cell) => cell?.text ?? '').join('\u0001');
const hasText = (table: OutTable) => table.rows.some((row) => row.some((cell) => cell?.text.trim()));

/** Sayfa sonunda bölünen tablo tek tablodur; yinelenen başlık satırı bir kez yazılır. */
function joinPages(tables: readonly OutTable[], pages: readonly ReadPage[]): OutTable[] {
  const joined: OutTable[] = [];
  for (const table of tables) {
    const last = joined[joined.length - 1];
    const before = pages.find((page) => page.number === last?.page);
    const page = pages.find((item) => item.number === table.page);
    const adjacent = last && page && before && pages.indexOf(page) === pages.indexOf(before) + 1;
    const cut = adjacent && !tables.some((other) => other !== table && other.page === table.page && other.top < table.top) && last.bottom > before.height * 0.75 && table.top < page.height * 0.3;
    if (cut && last.ruled === table.ruled && last.widths.length === table.widths.length && last.widths.every((width, index) => near(width, table.widths[index], table.ruled ? 3 : 25))) {
      const repeated = table.rows.length > 1 && rowText(table.rows[0]) === rowText(last.rows[0]);
      const skip = repeated ? 1 : 0;
      const offset = last.rows.length - skip;
      last.rows.push(...table.rows.slice(skip));
      last.merges.push(...table.merges.filter((merge) => merge.row >= skip).map((merge) => ({ ...merge, row: merge.row + offset })));
      last.page = table.page;
      last.bottom = table.bottom;
    } else joined.push({ ...table });
  }
  return joined;
}

// --- Dosya ------------------------------------------------------------------------------------

function columnName(index: number): string {
  let name = '';
  for (let rest = index + 1; rest > 0; rest = Math.floor((rest - 1) / 26)) name = String.fromCharCode(65 + ((rest - 1) % 26)) + name;
  return name;
}

interface OutSheet {
  name: string;
  widths: number[];
  rows: (OutCell | null)[][];
  merges: OutTable['merges'];
}

class Styles {
  private readonly formats: string[] = [];
  private readonly fills: string[] = [];
  private readonly xfs = new Map<string, number>([['', 0]]);
  private readonly xml: string[] = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];

  id(cell: OutCell, format: string | null): number {
    const key = [format ?? '', cell.bold, cell.align, cell.wrap, cell.bordered, cell.fill].join('|');
    const known = this.xfs.get(key);
    if (known !== undefined) return known;
    const place = (list: string[], value: string | null) => {
      if (!value) return -1;
      if (!list.includes(value)) list.push(value);
      return list.indexOf(value);
    };
    const number = place(this.formats, format);
    const fill = place(this.fills, cell.fill);
    const alignment = `<alignment${cell.align ? ` horizontal="${cell.align}"` : ''} vertical="${cell.bordered ? 'center' : 'top'}"${cell.wrap ? ' wrapText="1"' : ''}/>`;
    this.xml.push(`<xf numFmtId="${number < 0 ? 0 : 164 + number}" fontId="${cell.bold ? 1 : 0}" fillId="${fill < 0 ? 0 : fill + 2}" borderId="${cell.bordered ? 1 : 0}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${alignment}</xf>`);
    this.xfs.set(key, this.xml.length - 1);
    return this.xml.length - 1;
  }

  toXml(): string {
    const side = (name: string) => `<${name} style="thin"><color rgb="FF000000"/></${name}>`;
    const formats = this.formats.length > 0 ? `<numFmts count="${this.formats.length}">${this.formats.map((code, index) => `<numFmt numFmtId="${164 + index}" formatCode="${escapeXml(code)}"/>`).join('')}</numFmts>` : '';
    const font = (bold: boolean) => `<font>${bold ? '<b/>' : ''}<sz val="11"/><name val="Calibri"/><family val="2"/></font>`;
    return `${XML_HEAD}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${formats}<fonts count="2">${font(false)}${font(true)}</fonts><fills count="${this.fills.length + 2}"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>${this.fills.map((color) => `<fill><patternFill patternType="solid"><fgColor rgb="FF${color.slice(1).toUpperCase()}"/><bgColor indexed="64"/></patternFill></fill>`).join('')}</fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${side('left')}${side('right')}${side('top')}${side('bottom')}<diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${this.xml.length}">${this.xml.join('')}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  }
}

function sheetXml(sheet: OutSheet, styles: Styles): string {
  const rows = sheet.rows.map((row, index) => {
    const cells = row.map((cell, column) => {
      if (!cell) return '';
      const ref = `${columnName(column)}${index + 1}`;
      const value = parseCellValue(cell.text);
      if (value.kind === 'number') return `<c r="${ref}" s="${styles.id(cell, value.format)}"><v>${value.value}</v></c>`;
      const style = styles.id(cell, null);
      return cell.text ? `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(cell.text.slice(0, 32_767))}</t></is></c>` : `<c r="${ref}" s="${style}"/>`;
    });
    // Satır yüksekliği yazılmaz: Excel kaydırılan metne göre kendisi ayarlar.
    return `<row r="${index + 1}">${cells.join('')}</row>`;
  });
  const total = sheet.widths.reduce((sum, value) => sum + value, 0);
  const columns = sheet.widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${Math.max(3, Math.min(100, Math.round(((width / 0.75 + 5) / 7) * 100) / 100))}" customWidth="1"/>`).join('');
  const merges = sheet.merges.filter((merge) => merge.rows > 1 || merge.columns > 1).map((merge) => `<mergeCell ref="${columnName(merge.column)}${merge.row + 1}:${columnName(merge.column + merge.columns - 1)}${merge.row + merge.rows}"/>`);
  return `${XML_HEAD}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetFormatPr defaultRowHeight="15"/><cols>${columns}</cols><sheetData>${rows.join('')}</sheetData>${merges.length > 0 ? `<mergeCells count="${merges.length}">${merges.join('')}</mergeCells>` : ''}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${total > 560 ? 'landscape' : 'portrait'}" fitToHeight="0"/></worksheet>`;
}

export interface ExcelResult {
  bytes: Uint8Array;
  tables: number;
}

export async function writeXlsx({ pages }: ReadPdfResult, options: PdfToExcelOptions): Promise<ExcelResult> {
  const found: OutTable[] = [];
  const texts: { page: number; top: number; cells: OutCell[] }[] = [];
  for (const page of pages) {
    const grids = page.grids.map((grid) => gridTable(grid, page)).filter((table) => hasText(table));
    // Tek hücreli çerçeve tablo değildir, içindeki yazı düz metindir.
    const ruled = grids.filter((table) => table.widths.length > 1 || table.rows.length > 2);
    const free = toRows(page.segments.filter((segment) => !page.grids.some((grid, index) => ruled.includes(grids[index]) && grid.cells.some((cell) => centerIn(cell, segment)))));
    const parts = splitColumns(free.flatMap((row) => row.segments), { left: Math.min(...free.map((row) => row.left)), right: Math.max(...free.map((row) => row.right)) });
    const loose = parts ? parts.map((part) => looseTables(page, toRows(part.segments))) : [looseTables(page, free)];
    const tables = loose.flatMap((item) => item.tables);
    found.push(...[...ruled, ...tables].sort((a, b) => a.top - b.top));
    if (options.content === 'hepsi') {
      const plain = { align: null, wrap: false, bordered: false, fill: null };
      loose.forEach(({ rest }, part) => {
      // Sütunlu sayfada sıra, sütunların okunma sırasıdır.
      const order = (top: number) => part * page.height + top;
      const [left, right] = [Math.min(...rest.map((row) => row.left)), Math.max(...rest.map((row) => row.right))];
      for (const built of buildParagraphs(rest.filter((row) => row.segments.length === 1 || isListRow(row)).sort((a, b) => a.baseline - b.baseline), { left, right })) {
        const text = built.paragraph.inlines.map((inline) => (inline.kind === 'text' ? inline.text : ' ')).join('');
        texts.push({ page: page.number, top: order(built.top), cells: [{ ...plain, text, bold: built.paragraph.inlines.every((inline) => inline.kind !== 'text' || inline.style.bold || !inline.text.trim()) }] });
      }
      for (const row of rest.filter((item) => item.segments.length > 1 && !isListRow(item))) texts.push({ page: page.number, top: order(row.top), cells: row.segments.map((segment) => ({ ...plain, text: segmentText(segment), bold: isBold([segment]) })) });
      });
    }
  }
  const tables = joinPages(found, pages);
  if (options.content === 'tablolar' && tables.length === 0) throw new PdfEngineError('NO_TABLES');

  const sheets: OutSheet[] = [];
  if (options.content === 'tablolar') tables.forEach((table, index) => sheets.push({ name: `Tablo ${index + 1}`, widths: table.widths, rows: table.rows, merges: table.merges }));
  else {
    const sheet: OutSheet = { name: 'Belge', widths: [...tables].sort((a, b) => b.widths.length - a.widths.length)[0]?.widths ?? [480], rows: [], merges: [] };
    // Birleştirilen tablo ilk parçasının yerinde durur.
    const items = [...texts.map((text) => ({ ...text, table: null })), ...tables.map((table) => ({ page: found.find((item) => item.rows[0] === table.rows[0])?.page ?? table.page, top: table.top, cells: [], table }))].sort((a, b) => a.page - b.page || a.top - b.top);
    for (const { cells, table } of items) {
      if (!table) {
        sheet.rows.push(cells);
        continue;
      }
      if (sheet.rows.length > 0) sheet.rows.push([]);
      sheet.merges.push(...table.merges.map((merge) => ({ ...merge, row: merge.row + sheet.rows.length })));
      sheet.rows.push(...table.rows, []);
    }
    sheets.push(sheet);
  }
  const styles = new Styles();
  const bodies = sheets.map((sheet) => sheetXml(sheet, styles));
  const main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const packageRels = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml';
  const bytes = await buildZip([
    ['[Content_Types].xml', `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${type}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${type}.styles+xml"/>${bodies.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="${type}.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${XML_HEAD}<Relationships xmlns="${packageRels}"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${XML_HEAD}<workbook xmlns="${main}" xmlns:r="${rel}"><sheets>${sheets.map((sheet, index) => `<sheet name="${sheet.name}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${XML_HEAD}<Relationships xmlns="${packageRels}">${sheets.map((_, index) => `<Relationship Id="rId${index + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', styles.toXml()],
    ...bodies.map((body, index): [string, string] => [`xl/worksheets/sheet${index + 1}.xml`, body]),
  ]);
  return { bytes, tables: tables.length };
}
