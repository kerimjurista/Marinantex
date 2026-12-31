import type JSZip from 'jszip';
import { type Block, type Border, type Borders, type FlowFonts, type FlowSection, type Inline, type Paragraph, type Table, type TableCell, type TableRow, type TextStyle } from './flow';
import { flowToPdf, type DocumentOutput, type FlowDocument, type FlowImage } from './flow-document';
import { matchDocumentFont } from './document-fonts';
import type { ExcelToPdfOptions } from './excel-options';
import { assertInputLimits, assertPageLimit } from './limits';
import { BUILTIN_FORMATS, formatNumber, formatText } from './number-format';
import { mainPartPath, openOfficeZip, readEntryBytes, readPart, type Part } from './office-zip';
import { PdfEngineError, type EngineContext } from './types';
import { all, child, find, type XmlNode } from './xml';

// Excel (.xlsx, .xlsm) → ortak belge. Her sayfa (sheet) kendi bölümünde, tablo olarak dizilir; geniş
// sayfalar kâğıda sığacak kadar küçültülür, çok genişse sütunlar sayfalara bölünür.

const INDEXED =
  '000000ffffffff000000ff000000ffffff00ff00ff00ffff000000ffffffff000000ff000000ffffff00ff00ff00ffff800000008000000080808000800080008080c0c0c08080809999ff993366ffffccccffff660066ff80800066ccccccff000080ff00ffffff0000ffff8000808000000080800000ff00ccffccffffccffccffff9999ccffff99cccc99ffffcc993366ff33cccc99cc00ffcc00ff9900ff6600666699969696003366339966003300333300993300993366333399333333';
const EDGE_WIDTHS: Record<string, number> = { hair: 0.25, thin: 0.5, dotted: 0.5, dashed: 0.5, dashDot: 0.5, dashDotDot: 0.5, slantDashDot: 1, double: 1, medium: 1.25, mediumDashed: 1.25, mediumDashDot: 1.25, mediumDashDotDot: 1.25, thick: 2 };
/** ECMA-376 kâğıt numaraları (mm). Bilinmeyen boyut A4 sayılır. */
const PAPERS: Record<string, [number, number]> = { 1: [215.9, 279.4], 5: [215.9, 355.6], 8: [297, 420], 9: [210, 297], 11: [148, 210], 12: [250, 353], 13: [176, 250] };
const POINTS_PER_MM = 72 / 25.4;
/** Yazı bundan küçük olacaksa sütunlar bölünür. */
const MIN_SCALE = 0.5;
/** Hücre kenarlarından metne kalan pay. */
const PADDING = 1.5;
const GRID: Border = { width: 0.25, color: '#bfbfbf' };
/** Değer bittikten sonra, çerçevesi çizilmiş boş satır ve sütunlardan alınacak en fazla sayı. */
const MAX_EMPTY = 200;

interface Format {
  style: TextStyle;
  code: string;
  fill: string | null;
  borders: Borders;
  align: string;
  vertical: string;
  wrap: boolean;
  indent: number;
}

interface CellValue {
  runs: { text: string; style: TextStyle }[];
  numeric: boolean;
  centered: boolean;
}

interface Area {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

/** Excel'in kendi sayfa sınırları; dışındaki adres bozuktur. */
const MAX_ROWS = 1_048_576;
const MAX_COLUMNS = 16_384;
/** Dizilecek hücre sınırı: uzaktaki tek hücre yüzünden milyonlarca boş hücre kurulmaz. */
const MAX_CELLS = 1_000_000;

function columnIndex(name: string): number {
  let value = 0;
  for (const char of name) value = value * 26 + (char.charCodeAt(0) - 64);
  return value - 1;
}
function parseReference(ref: string): { row: number; column: number } | null {
  const match = /^\$?([A-Z]{1,3})\$?(\d+)$/.exec(ref);
  if (!match) return null;
  const row = Number(match[2]) - 1;
  const column = columnIndex(match[1]);
  return row >= 0 && row < MAX_ROWS && column < MAX_COLUMNS ? { row, column } : null;
}
function parseArea(ref: string): Area | null {
  const [from, to] = ref.split(':').map(parseReference);
  if (!from) return null;
  const end = to ?? from;
  return { top: Math.min(from.row, end.row), left: Math.min(from.column, end.column), bottom: Math.max(from.row, end.row), right: Math.max(from.column, end.column) };
}
const on = (value: string | undefined) => value === '1' || value === 'true';

/** Tema rengini açar ya da koyulaştırır (HSL parlaklığı). */
function tint(hex: string, amount: number): string {
  if (!amount) return hex;
  const [r, g, b] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const light = (max + min) / 2;
  const target = amount < 0 ? light * (1 + amount) : light * (1 - amount) + amount;
  const spread = max - min;
  const saturation = spread === 0 ? 0 : spread / (1 - Math.abs(2 * light - 1));
  const hue = spread === 0 ? 0 : max === r ? ((g - b) / spread + 6) % 6 : max === g ? (b - r) / spread + 2 : (r - g) / spread + 4;
  const chroma = (1 - Math.abs(2 * target - 1)) * saturation;
  const second = chroma * (1 - Math.abs((hue % 2) - 1));
  const base = target - chroma / 2;
  const parts = ([[chroma, second, 0], [second, chroma, 0], [0, chroma, second], [0, second, chroma], [second, 0, chroma], [chroma, 0, second]] as const)[Math.floor(hue) % 6];
  return `#${parts.map((part) => Math.round(Math.max(0, Math.min(1, part + base)) * 255).toString(16).padStart(2, '0')).join('')}`;
}

interface Sheet {
  name: string;
  cells: Map<number, Map<number, { node: XmlNode; format: Format }>>;
  rowHeights: Map<number, number>;
  hiddenRows: Set<number>;
  defaultHeight: number;
  defaultHidden: boolean;
  widthOf: (column: number) => number;
  hiddenColumn: (column: number) => boolean;
  merges: Area[];
  images: { image: number; row: number; bottom: number; column: number; width: number; height: number }[];
  root: XmlNode | undefined;
  printArea: Area | null;
  titles: [number, number] | null;
}

/** Aptos, Excel'in yeni varsayılanıdır; hücre sınırları sabit olduğundan Calibri benzeriyle düzen değişmez. */
const excelFont = (name: string) => (/^aptos/i.test(name) ? { family: 'calibri' as const } : matchDocumentFont(name, 'calibri'));

class ExcelReader {
  readonly images: FlowImage[] = [];
  private shared: CellValue['runs'][] = [];
  private formats: Format[] = [];
  private palette: string[] = [];
  private indexed: string[] = Array.from({ length: 64 }, (_, index) => `#${INDEXED.slice(index * 6, index * 6 + 6)}`);
  private baseStyle: TextStyle = { family: 'calibri', bold: false, italic: false, size: 11, color: '#000000', underline: false, strike: false, highlight: null, raise: null };
  private date1904 = false;

  constructor(
    private readonly zip: JSZip,
    private readonly notes: Set<string>,
  ) {}

  private color(node: XmlNode | undefined): string | null {
    if (!node) return null;
    const { rgb, theme, indexed, tint: amount } = node.attrs;
    let hex: string | undefined;
    if (rgb && /^[0-9a-f]{6,8}$/i.test(rgb)) hex = `#${rgb.slice(-6).toLowerCase()}`;
    else if (theme !== undefined) hex = this.palette[Number(theme)];
    else if (indexed !== undefined) hex = this.indexed[Number(indexed)];
    return hex ? tint(hex, Number(amount) || 0) : null;
  }

  private font(node: XmlNode | undefined, base: TextStyle): TextStyle {
    if (!node) return base;
    const flag = (name: string) => {
      const item = child(node, name);
      return item ? !['0', 'false', 'none'].includes(item.attrs.val ?? '1') : false;
    };
    const name = (child(node, 'name') ?? child(node, 'rFont'))?.attrs.val;
    const raise = child(node, 'vertAlign')?.attrs.val;
    return {
      ...(name ? excelFont(name) : { family: base.family, missing: base.missing }),
      bold: flag('b'),
      italic: flag('i'),
      size: Math.max(1, Math.min(400, Number(child(node, 'sz')?.attrs.val) || base.size)),
      color: this.color(child(node, 'color')) ?? '#000000',
      underline: flag('u'),
      strike: flag('strike'),
      highlight: null,
      raise: raise === 'superscript' ? 'super' : raise === 'subscript' ? 'sub' : null,
    };
  }

  /** Paylaşılan ya da hücre içi metin; parçaları kendi biçimini taşır. */
  private richText(node: XmlNode): CellValue['runs'] {
    const clean = (text: string) => text.replace(/_x([0-9A-F]{4})_/g, (_, code: string) => String.fromCharCode(Number.parseInt(code, 16))).replace(/\r\n?/g, '\n');
    const runs = all(node, 'r');
    if (runs.length === 0) return [{ text: clean(child(node, 't')?.text ?? ''), style: this.baseStyle }];
    return runs.map((run) => ({ text: clean(child(run, 't')?.text ?? ''), style: child(run, 'rPr') ? this.font(child(run, 'rPr'), this.baseStyle) : this.baseStyle }));
  }

  private readStyles(root: XmlNode | undefined): void {
    const colors = all(child(child(root, 'colors'), 'indexedColors'), 'rgbColor');
    colors.forEach((node, index) => {
      if (/^[0-9a-f]{6,8}$/i.test(node.attrs.rgb ?? '')) this.indexed[index] = `#${node.attrs.rgb.slice(-6).toLowerCase()}`;
    });
    const codes = new Map(all(child(root, 'numFmts'), 'numFmt').map((node) => [node.attrs.numFmtId, node.attrs.formatCode ?? 'General']));
    const fontNodes = all(child(root, 'fonts'), 'font');
    this.baseStyle = { ...this.font(fontNodes[0], this.baseStyle), bold: false, italic: false };
    const fonts = fontNodes.map((node) => this.font(node, this.baseStyle));
    const fills = all(child(root, 'fills'), 'fill').map((node) => {
      const pattern = child(node, 'patternFill');
      if (pattern) return pattern.attrs.patternType && pattern.attrs.patternType !== 'none' && pattern.attrs.patternType !== 'gray125' ? (this.color(child(pattern, 'fgColor')) ?? this.color(child(pattern, 'bgColor'))) : null;
      return this.color(child(find(node, 'stop'), 'color'));
    });
    const borders = all(child(root, 'borders'), 'border').map((node): Borders => {
      const edge = (name: string, other: string): Border | null => {
        const item = child(node, name) ?? child(node, other);
        const width = EDGE_WIDTHS[item?.attrs.style ?? ''];
        return width ? { width, color: this.color(child(item, 'color')) ?? '#000000' } : null;
      };
      return { top: edge('top', 'top'), right: edge('right', 'end'), bottom: edge('bottom', 'bottom'), left: edge('left', 'start') };
    });
    this.formats = all(child(root, 'cellXfs'), 'xf').map((node) => {
      const alignment = child(node, 'alignment')?.attrs ?? {};
      const id = Number(node.attrs.numFmtId) || 0;
      return {
        style: fonts[Number(node.attrs.fontId) || 0] ?? this.baseStyle,
        code: codes.get(node.attrs.numFmtId) ?? BUILTIN_FORMATS[id] ?? 'General',
        fill: fills[Number(node.attrs.fillId) || 0] ?? null,
        borders: borders[Number(node.attrs.borderId) || 0] ?? { top: null, right: null, bottom: null, left: null },
        align: alignment.horizontal ?? 'general',
        vertical: alignment.vertical ?? 'bottom',
        wrap: on(alignment.wrapText) || alignment.horizontal === 'justify' || alignment.vertical === 'justify',
        indent: Number(alignment.indent) || 0,
      };
    });
  }

  private plainFormat(): Format {
    return { style: this.baseStyle, code: 'General', fill: null, borders: { top: null, right: null, bottom: null, left: null }, align: 'general', vertical: 'bottom', wrap: false, indent: 0 };
  }

  value(node: XmlNode, format: Format): CellValue {
    const raw = child(node, 'v')?.text;
    const type = node.attrs.t ?? 'n';
    const plain = (text: string, color: string | null = null, numeric = false, centered = false): CellValue => ({ runs: text ? [{ text, style: color ? { ...format.style, color } : format.style }] : [], numeric, centered });
    // Biçimi olmayan parça hücrenin biçimini alır.
    const styled = (runs: CellValue['runs']): CellValue => {
      if (runs.length === 1) {
        const { text, color } = formatText(runs[0].text, format.code);
        return plain(text, color);
      }
      return { runs: runs.filter((run) => run.text).map((run) => (run.style === this.baseStyle ? { ...run, style: format.style } : run)), numeric: false, centered: false };
    };
    if (type === 'inlineStr') return styled(this.richText(child(node, 'is') ?? node));
    // Bazı programlar formülün sonucunu boş <v/> olarak yazar; Number('') 0 verdiği için ayrıca bakılır.
    if (raw === undefined || (raw === '' && type !== 'str')) {
      if (child(node, 'f')) this.notes.add('excelFormulas');
      return plain('');
    }
    if (type === 's') return styled(this.shared[Number(raw)] ?? []);
    if (type === 'str') return styled([{ text: raw, style: this.baseStyle }]);
    if (type === 'b') return plain(raw === '1' ? 'DOĞRU' : 'YANLIŞ', null, false, true);
    if (type === 'e') return plain(raw, null, false, true);
    const serial = type === 'd' ? Date.parse(raw) / 86_400_000 + 25569 - (this.date1904 ? 1462 : 0) : Number(raw);
    if (!Number.isFinite(serial)) return plain(raw);
    const { text, color } = formatNumber(serial, format.code, this.date1904);
    return plain(text, color, true);
  }

  private async readDrawing(part: Part, sheet: Sheet): Promise<void> {
    const path = part.rels.get(child(sheet.root, 'drawing')?.attrs.id ?? '');
    const drawing = path ? await readPart(this.zip, path) : null;
    for (const anchor of child(drawing?.root, 'wsDr')?.children ?? []) {
      const blip = find(find(anchor, 'pic'), 'blip');
      const target = drawing?.rels.get(blip?.attrs.embed ?? '');
      if (!target) {
        // Şekillerin yazısı da dahil: grafik ve şekiller dizilemez, kullanıcıya bildirilir.
        this.notes.add('objects');
        continue;
      }
      const mark = (name: string) => ({ row: Number(child(child(anchor, name), 'row')?.text) || 0, column: Number(child(child(anchor, name), 'col')?.text) || 0 });
      const from = mark('from');
      const to = child(anchor, 'to') ? mark('to') : from;
      const size = child(anchor, 'ext')?.attrs ?? child(find(anchor, 'xfrm'), 'ext')?.attrs ?? {};
      const width = Number(size.cx) / 12700;
      const height = Number(size.cy) / 12700;
      if (!(width > 0 && height > 0)) {
        this.notes.add('images');
        continue;
      }
      this.images.push({ key: target, load: () => readEntryBytes(this.zip, target), crop: null });
      sheet.images.push({ image: this.images.length - 1, row: from.row, bottom: Math.max(from.row, to.row), column: from.column, width, height });
      this.notes.add('excelImages');
    }
  }

  private async readSheet(name: string, path: string): Promise<Sheet | null> {
    const part = await readPart(this.zip, path);
    const root = child(part?.root, 'worksheet');
    if (!part) throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'broken' });
    // Grafik sayfası (chartsheet) hücre içermez.
    if (!root) {
      this.notes.add('objects');
      return null;
    }
    const base = child(root, 'sheetFormatPr')?.attrs ?? {};
    // Sütun genişliği, varsayılan yazı tipinin rakam genişliğiyle (7 piksel) sayılır.
    const points = (width: number) => Math.floor(((256 * width + 18) / 256) * 7) * 0.75;
    const standard = base.defaultColWidth ? points(Number(base.defaultColWidth)) : 48;
    const columns = all(child(root, 'cols'), 'col').map((node) => ({ min: Number(node.attrs.min) - 1, max: Number(node.attrs.max) - 1, width: node.attrs.width === undefined ? standard : points(Number(node.attrs.width)), hidden: on(node.attrs.hidden), format: node.attrs.style }));
    const column = (index: number) => columns.find((item) => index >= item.min && index <= item.max);
    const sheet: Sheet = {
      name,
      cells: new Map(),
      rowHeights: new Map(),
      hiddenRows: new Set(),
      defaultHeight: Number(base.defaultRowHeight) || 15,
      defaultHidden: on(base.zeroHeight),
      widthOf: (index) => column(index)?.width ?? standard,
      hiddenColumn: (index) => {
        const item = column(index);
        return Boolean(item && (item.hidden || item.width <= 0));
      },
      merges: all(child(root, 'mergeCells'), 'mergeCell').flatMap((node) => parseArea(node.attrs.ref ?? '') ?? []),
      images: [],
      root,
      printArea: null,
      titles: null,
    };
    let row = -1;
    for (const node of all(child(root, 'sheetData'), 'row')) {
      const number = Number(node.attrs.r);
      row = Number.isInteger(number) && number > 0 ? number - 1 : row + 1;
      if (row >= MAX_ROWS) break;
      if (on(node.attrs.hidden)) sheet.hiddenRows.add(row);
      else if (sheet.defaultHidden) sheet.rowHeights.set(row, sheet.defaultHeight);
      if (node.attrs.ht) sheet.rowHeights.set(row, Number(node.attrs.ht) || 0);
      const cells = new Map<number, { node: XmlNode; format: Format }>();
      let at = -1;
      for (const cell of all(node, 'c')) {
        at = parseReference(cell.attrs.r ?? '')?.column ?? at + 1;
        cells.set(at, { node: cell, format: this.formats[Number(cell.attrs.s) || 0] ?? this.plainFormat() });
      }
      if (cells.size > 0) sheet.cells.set(row, cells);
    }
    if (child(root, 'conditionalFormatting') || child(root, 'tableParts')) this.notes.add('excelColors');
    await this.readDrawing(part, sheet);
    return sheet;
  }

  async read(): Promise<Sheet[]> {
    const main = await readPart(this.zip, await mainPartPath(this.zip, 'xl/workbook.xml'));
    const workbook = child(main?.root, 'workbook');
    if (!main || !workbook) throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'notExcel' });
    this.date1904 = on(child(workbook, 'workbookPr')?.attrs.date1904);
    const related = async (name: string) => {
      const path = [...main.rels.values()].find((item) => item.toLowerCase().endsWith(name));
      return path ? (await readPart(this.zip, path))?.root : undefined;
    };
    const scheme = find(await related('theme1.xml'), 'clrScheme');
    const theme = (scheme?.children ?? []).map((node) => {
      const value = node.children[0]?.attrs.lastClr ?? node.children[0]?.attrs.val ?? '';
      return /^[0-9a-f]{6}$/i.test(value) ? `#${value.toLowerCase()}` : '#000000';
    });
    // Dosyada dk1, lt1, dk2, lt2 sırasıyla yazılır; hücreler lt1, dk1, lt2, dk2 sırasıyla anar.
    this.palette = theme.length >= 4 ? [theme[1], theme[0], theme[3], theme[2], ...theme.slice(4)] : ['#ffffff', '#000000'];
    this.readStyles(child(await related('styles.xml'), 'styleSheet'));
    this.shared = all(child(await related('sharedstrings.xml'), 'sst'), 'si').map((node) => this.richText(node));

    const names = all(child(workbook, 'definedNames'), 'definedName');
    const defined = (name: string, index: number) => names.find((node) => node.attrs.name === name && Number(node.attrs.localSheetId) === index)?.text.trim();
    const sheets: Sheet[] = [];
    const nodes = all(child(workbook, 'sheets'), 'sheet');
    for (const [index, node] of nodes.entries()) {
      if (node.attrs.state === 'hidden' || node.attrs.state === 'veryHidden') {
        this.notes.add('excelHidden');
        continue;
      }
      const path = main.rels.get(node.attrs.id ?? '');
      if (!path) throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'broken' });
      const sheet = await this.readSheet(node.attrs.name ?? '', path);
      if (!sheet) continue;
      const area = defined('_xlnm.Print_Area', index);
      // Birden çok parçalı yazdırma alanında hepsini kapsayan bölge alınır.
      const areas = (area?.match(/\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?(?=,|$)/g) ?? []).flatMap((item) => parseArea(item) ?? []);
      if (areas.length > 0) sheet.printArea = { top: Math.min(...areas.map((a) => a.top)), left: Math.min(...areas.map((a) => a.left)), bottom: Math.max(...areas.map((a) => a.bottom)), right: Math.max(...areas.map((a) => a.right)) };
      const titles = /\$(\d+):\$(\d+)(?=,|$)/.exec(defined('_xlnm.Print_Titles', index) ?? '');
      if (titles) sheet.titles = [Number(titles[1]) - 1, Number(titles[2]) - 1];
      sheets.push(sheet);
    }
    return sheets;
  }
}

const hasEdge = ({ borders, fill }: Format) => Boolean(fill || borders.top || borders.bottom || borders.left || borders.right);

/** Dizilecek bölge: değer taşıyan hücreler, ardından gelen çerçeveli boş satır ve sütunlarla. */
function usedArea(sheet: Sheet): Area | null {
  if (sheet.printArea) return { ...sheet.printArea, bottom: Math.min(sheet.printArea.bottom, [...sheet.cells.keys(), ...sheet.images.map((image) => image.bottom)].reduce((most, row) => Math.max(most, row), 0)) };
  const area: Area = { top: Infinity, left: Infinity, bottom: -1, right: -1 };
  const include = (row: number, column: number, bottom = row, right = column) => {
    area.top = Math.min(area.top, row);
    area.left = Math.min(area.left, column);
    area.bottom = Math.max(area.bottom, bottom);
    area.right = Math.max(area.right, right);
  };
  for (const [row, cells] of sheet.cells) for (const [column, { node }] of cells) if (child(node, 'v')?.text || child(node, 'is') || child(node, 'f')) include(row, column);
  for (const merge of sheet.merges) if (merge.top >= area.top && merge.top <= area.bottom && merge.left <= area.right) include(merge.top, merge.left, Math.min(merge.bottom, merge.top + MAX_EMPTY), Math.min(merge.right, merge.left + MAX_EMPTY));
  for (const image of sheet.images) include(image.row, image.column);
  if (area.bottom < 0) return null;
  const framed = (row: number, column: number) => {
    const cell = sheet.cells.get(row)?.get(column);
    return Boolean(cell && hasEdge(cell.format));
  };
  const columns = () => Array.from({ length: area.right - area.left + 1 }, (_, index) => area.left + index);
  const rows = () => [...sheet.cells.keys()].filter((row) => row >= area.top && row <= area.bottom);
  for (let count = 0; count < MAX_EMPTY && rows().some((row) => framed(row, area.right + 1)); count++) area.right++;
  for (let count = 0; count < MAX_EMPTY && columns().some((column) => framed(area.bottom + 1, column)); count++) area.bottom++;
  while (area.left > 0 && rows().some((row) => framed(row, area.left - 1))) area.left--;
  while (area.top > 0 && columns().some((column) => framed(area.top - 1, column))) area.top--;
  return area;
}

const plainParagraph = (mark: TextStyle): Paragraph => ({
  kind: 'paragraph', inlines: [], align: 'left', left: 0, right: 0, firstLine: 0, before: 0, after: 0, line: { rule: 'auto', value: 1 }, tabs: [], pageBreakBefore: false, keepNext: false, shade: null, borders: null, mark,
});

/** Excel'in üst/alt bilgi kodu ("&L…&C&P/&N") → tek satır. */
function headerBlocks(code: string | undefined, sheetName: string, width: number, base: TextStyle): Block[] {
  if (!code?.trim()) return [];
  const areas: Record<'L' | 'C' | 'R', Inline[]> = { L: [], C: [], R: [] };
  let side: 'L' | 'C' | 'R' = 'C';
  let style: TextStyle = { ...base, size: 10 };
  const push = (text: string) => {
    if (text) areas[side].push({ kind: 'text', text, style });
  };
  for (const [match, name, size, key] of code.matchAll(/&"([^"]*)"|&(\d+)|&K(?:[0-9A-F]{6}|\d\d[+-]\d{3})|&(.)|[^&]+/gs)) {
    if (name !== undefined) {
      const [family, look = ''] = name.split(',');
      style = { ...style, ...(family && family !== '-' ? { missing: undefined, ...excelFont(family) } : {}), bold: /bold|kalın/i.test(look), italic: /italic|italik/i.test(look) };
    } else if (size !== undefined) style = { ...style, size: Math.max(1, Math.min(72, Number(size))) };
    else if (key === 'L' || key === 'C' || key === 'R') {
      side = key;
      style = { ...base, size: 10 };
    } else if (key === 'P' || key === 'N') areas[side].push({ kind: 'text', text: '', style, field: key === 'P' ? 'page' : 'pages' });
    else if (key === 'A') push(sheetName);
    else if (key === 'D') push(new Date().toLocaleDateString('tr-TR'));
    else if (key === 'T') push(new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }));
    else if (key === 'B') style = { ...style, bold: !style.bold };
    else if (key === 'I') style = { ...style, italic: !style.italic };
    else if (key === 'U') style = { ...style, underline: !style.underline };
    else if (key === 'S') style = { ...style, strike: !style.strike };
    else if (key === '&') push('&');
    else if (key === undefined && match[0] !== '&') push(match.replace(/\s*\n\s*/g, ' '));
  }
  if (!areas.L.length && !areas.C.length && !areas.R.length) return [];
  const tab: Inline = { kind: 'tab', style };
  return [{
    ...plainParagraph(style),
    tabs: [{ position: width / 2, align: 'center', leader: null }, { position: width, align: 'right', leader: null }],
    inlines: [...areas.L, ...(areas.C.length || areas.R.length ? [tab] : []), ...areas.C, ...(areas.R.length ? [tab] : []), ...areas.R],
  }];
}

class SheetLayout {
  private readonly values = new Map<XmlNode, CellValue>();
  private readonly merged = new Map<string, { area: Area; row: number; column: number }>();
  private readonly rows: number[] = [];
  private readonly columns: number[] = [];
  private readonly widths: number[] = [];

  constructor(
    private readonly reader: ExcelReader,
    private readonly sheet: Sheet,
    private readonly area: Area,
    private readonly fonts: FlowFonts,
    private readonly grid: boolean,
  ) {
    const covered = new Set(sheet.images.flatMap((image) => Array.from({ length: Math.min(500, image.bottom - image.row + 1) }, (_, index) => image.row + index)));
    for (let row = area.top; row <= area.bottom; row++) {
      if (sheet.hiddenRows.has(row) || (sheet.defaultHidden && !sheet.rowHeights.has(row))) continue;
      // Görselin durduğu boş satırlar ayrıca yer kaplamaz: görsel kendi satırına alınır.
      if (covered.has(row) && ![...(sheet.cells.get(row)?.values() ?? [])].some(({ node, format }) => child(node, 'v')?.text || child(node, 'is') || hasEdge(format))) continue;
      this.rows.push(row);
    }
    for (let column = area.left; column <= area.right; column++) if (!sheet.hiddenColumn(column)) this.columns.push(column);
    if (this.rows.length * this.columns.length > MAX_CELLS) throw new PdfEngineError('TOO_LARGE', { limit: 'sheetSize' });
    for (const merge of sheet.merges) {
      if (merge.bottom < area.top || merge.top > area.bottom || merge.right < area.left || merge.left > area.right) continue;
      const rows = this.rows.filter((row) => row >= merge.top && row <= merge.bottom);
      const columns = this.columns.filter((column) => column >= merge.left && column <= merge.right);
      if (rows.length === 0 || columns.length === 0) continue;
      const entry = { area: { top: rows[0], bottom: rows[rows.length - 1], left: columns[0], right: columns[columns.length - 1] }, row: merge.top, column: merge.left };
      for (const row of rows) for (const column of columns) this.merged.set(`${row}:${column}`, entry);
    }
  }

  private cell(row: number, column: number) {
    return this.sheet.cells.get(row)?.get(column);
  }
  private value(row: number, column: number): CellValue | null {
    const cell = this.cell(row, column);
    if (!cell) return null;
    let value = this.values.get(cell.node);
    if (!value) this.values.set(cell.node, (value = this.reader.value(cell.node, cell.format)));
    return value;
  }
  private measure(value: CellValue): number {
    const lines = value.runs.flatMap((run) => run.text.split('\n').map((text) => ({ text, style: run.style })));
    if (value.runs.length === 1) return Math.max(...lines.map(({ text, style }) => this.width(text, style)));
    return lines.reduce((sum, { text, style }) => sum + this.width(text, style), 0);
  }
  private width(text: string, style: TextStyle): number {
    return this.fonts.split(text, style).reduce((sum, part) => sum + this.fonts.measure(part.text, part.style), 0);
  }

  private async prepare(): Promise<void> {
    const seen = new Map<string, { style: TextStyle; characters: Set<string> }>();
    for (const row of this.rows) {
      for (const column of this.columns) {
        for (const { text, style } of this.value(row, column)?.runs ?? []) {
          const key = `${style.family}${style.bold}${style.italic}${style.missing ?? ''}`;
          const entry = seen.get(key) ?? { style, characters: new Set<string>() };
          seen.set(key, entry);
          for (const char of text) entry.characters.add(char);
        }
      }
    }
    for (const { style, characters } of seen.values()) await this.fonts.prepareText([...characters].join(''), style);
    this.widths.push(...this.columns.map((column) => this.sheet.widthOf(column)));
    // Sayı sütuna sığmayınca Excel "####" yazar; burada sütun genişletilir.
    for (const row of this.rows) {
      this.columns.forEach((column, index) => {
        const value = this.value(row, column);
        if (value?.numeric && value.runs.length > 0 && !this.merged.has(`${row}:${column}`)) this.widths[index] = Math.max(this.widths[index], this.measure(value) + 2 * PADDING + 0.5);
      });
    }
  }

  /**
   * Excel'de son sütundaki metin kâğıdın boş kalan yerine taşar; burada hücreye sığmayınca bölünürdü.
   * Çerçeveli hücrede sütun genişler, çerçevesizde tablonun sağına boş bir sütun eklenir. room: kâğıtta kalan yer.
   */
  widenRight(room: number): number {
    const last = this.columns.length - 1;
    let framed = 0;
    let free = 0;
    for (const row of this.rows) {
      let index = last;
      while (index >= 0 && !(this.value(row, this.columns[index])?.runs.length ?? 0)) index--;
      const cell = index < 0 || this.merged.has(`${row}:${this.columns[index]}`) ? undefined : this.cell(row, this.columns[index]);
      const value = cell && this.value(row, this.columns[index]);
      if (!cell || !value || value.numeric || cell.format.wrap || !['general', 'left'].includes(cell.format.align) || value.runs.some((run) => run.text.includes('\n'))) continue;
      const missing = this.measure(value) + 2 * PADDING + 0.5 + cell.format.indent * 6.75 - this.widths.slice(index).reduce((sum, width) => sum + width, 0);
      if (index === last && (this.grid || hasEdge(cell.format))) framed = Math.max(framed, missing);
      else if (!this.grid) free = Math.max(free, missing);
    }
    const widened = Math.min(room, framed);
    this.widths[last] += widened;
    const extra = Math.min(room, free) - widened;
    if (extra > 0) {
      // Excel'in sütun sınırının dışındaki numara: hiçbir hücreyle çakışmaz.
      this.columns.push(MAX_COLUMNS);
      this.widths.push(extra);
    }
    return widened + Math.max(0, extra);
  }

  private paragraphs(value: CellValue | null, format: Format, scale: number): Paragraph[] {
    const scaled = (style: TextStyle) => ({ ...style, size: style.size * scale });
    const base = plainParagraph(scaled(format.style));
    const align = format.align === 'center' || format.align === 'centerContinuous' || (format.align === 'general' && value?.centered) ? 'center' : format.align === 'right' || (format.align === 'general' && value?.numeric) ? 'right' : format.align === 'justify' || format.align === 'distributed' ? 'justify' : 'left';
    const indent = format.indent * 6.75 * scale;
    const lines: Inline[][] = [[]];
    for (const { text, style } of value?.runs ?? []) {
      text.split('\n').forEach((part, index) => {
        if (index > 0) lines.push([]);
        const clean = part.replace(/\t/g, ' ').replace(/[\u0000-\u001f\u200b\ufeff]/g, '');
        if (clean) lines[lines.length - 1].push({ kind: 'text', text: clean, style: scaled(style) });
      });
    }
    return lines.map((inlines) => ({ ...base, align, inlines, left: align === 'right' ? 0 : indent, right: align === 'right' ? indent : 0 }));
  }

  /** Bir satırın, verilen sütun aralığındaki hücreleri. */
  private row(row: number, from: number, to: number, scale: number): TableRow {
    const cells: TableCell[] = [];
    let last = to;
    const lineOf = (border: Border | null): Border | null => (border ? { ...border, width: Math.max(0.25, border.width * Math.sqrt(scale)) } : this.grid ? GRID : null);
    const isBlank = (index: number) => {
      const column = this.columns[index];
      const cell = this.cell(row, column);
      return !this.merged.has(`${row}:${column}`) && !(this.value(row, column)?.runs.length ?? 0) && !(cell && hasEdge(cell.format));
    };
    if (!this.grid) while (last >= from && isBlank(last)) last--;
    for (let index = from; index <= last; ) {
      const column = this.columns[index];
      const merge = this.merged.get(`${row}:${column}`);
      const source = merge ? this.cell(merge.row, merge.column) : this.cell(row, column);
      const format = source?.format ?? { style: this.blankStyle, code: '', fill: null, borders: { top: null, right: null, bottom: null, left: null }, align: 'general', vertical: 'bottom', wrap: false, indent: 0 };
      let span = 1;
      let state: TableCell['merge'] = null;
      let value = merge ? null : this.value(row, column);
      const { borders } = format;
      let { right, bottom } = borders;
      if (merge) {
        while (index + span <= last && this.columns[index + span] <= merge.area.right) span++;
        if (merge.area.top !== merge.area.bottom) state = row === merge.area.top ? 'start' : 'continue';
        // Sütunlar sayfalara bölündüyse metin yalnızca ilk parçada yazılır.
        if (state !== 'continue' && column === merge.area.left) value = this.value(merge.row, merge.column);
        right = this.cell(merge.row, merge.area.right)?.format.borders.right ?? right;
        bottom = this.cell(merge.area.bottom, merge.area.left)?.format.borders.bottom ?? bottom;
      } else if (value && value.runs.length > 0 && !value.numeric && !format.wrap && (format.align === 'general' || format.align === 'left') && !value.runs.some((run) => run.text.includes('\n'))) {
        // Kaydırılmayan metin Excel'de sağdaki boş hücrelerin üstüne taşar.
        const need = this.measure(value) + 2 * PADDING + format.indent * 6.75;
        let room = this.widths[index];
        while (room < need && index + span <= to && isBlank(index + span)) room += this.widths[index + span++];
        // Taşan metin sayfa kenarındaki boşluğu da kullanabilsin diye son boş sütunlar geri alınmaz.
      } else if (!value?.runs.length && !source && !this.grid) {
        while (index + span <= last && isBlank(index + span) && !this.cell(row, this.columns[index + span])) span++;
      }
      cells.push({
        blocks: this.paragraphs(value, format, scale),
        span,
        merge: state,
        borders: { top: lineOf(borders.top), right: lineOf(right), bottom: lineOf(bottom), left: lineOf(borders.left) },
        shade: format.fill,
        vertical: format.vertical === 'top' || format.vertical === 'justify' ? 'top' : format.vertical === 'center' ? 'center' : 'bottom',
        padding: { top: 0, right: PADDING * scale, bottom: 0, left: PADDING * scale },
      });
      index += span;
    }
    return { cells, skip: 0, height: (this.sheet.rowHeights.get(row) ?? this.sheet.defaultHeight) * scale, header: Boolean(this.sheet.titles && row >= this.sheet.titles[0] && row <= this.sheet.titles[1]), keepTogether: true };
  }
  private readonly blankStyle: TextStyle = { family: 'calibri', bold: false, italic: false, size: 11, color: '#000000', underline: false, strike: false, highlight: null, raise: null };

  /** Metni sağa taşan başlıklar da sayılınca gereken genişlik. */
  async measureAll(): Promise<number> {
    await this.prepare();
    return this.widths.reduce((sum, value) => sum + value, 0);
  }

  build(width: number, scale: number, notes: Set<string>): Block[] {
    const groups: [number, number][] = [];
    let start = 0;
    let used = 0;
    this.widths.forEach((value, index) => {
      if (used > 0 && (used + value) * scale > width + 0.5) {
        groups.push([start, index - 1]);
        start = index;
        used = 0;
      }
      used += value;
    });
    groups.push([start, this.widths.length - 1]);
    if (groups.length > 1) notes.add('excelSplit');
    return groups.flatMap(([from, to], group) => {
      const blocks: Block[] = [];
      let table: Table | null = null;
      const widths = this.widths.slice(from, to + 1).map((value) => value * scale);
      const place = (image: Sheet['images'][number]) => {
        const at = this.columns.findIndex((column) => column >= image.column);
        if (at < from || (at > to && group < groups.length - 1)) return;
        const left = Math.min(widths.slice(0, at - from).reduce((sum, value) => sum + value, 0), Math.max(0, width - image.width * scale));
        const fit = Math.min(1, width / (image.width * scale));
        blocks.push({ ...plainParagraph(this.blankStyle), left, inlines: [{ kind: 'image', image: image.image, width: image.width * scale * fit, height: image.height * scale * fit, style: this.blankStyle }] });
        table = null;
      };
      const pending = [...this.sheet.images].sort((a, b) => a.row - b.row);
      for (const row of this.rows) {
        while (pending.length > 0 && pending[0].row <= row) place(pending.shift()!);
        // Uzun sayfa parça parça dizilir; yinelenen başlık varsa ya da dikey birleşme sürüyorsa bölünmez.
        const joined = this.columns.some((column) => (this.merged.get(`${row}:${column}`)?.area.top ?? row) < row);
        if (!table || (table.rows.length >= 40 && !this.sheet.titles && !joined)) {
          table = { kind: 'table', widths, fixed: true, rows: [], align: 'left', left: 0 };
          blocks.push(table);
        }
        table.rows.push(this.row(row, from, to, scale));
      }
      pending.forEach(place);
      const [first] = blocks;
      if (group === 0 || !first) return blocks;
      return first.kind === 'paragraph' ? [{ ...first, pageBreakBefore: true }, ...blocks.slice(1)] : [{ ...plainParagraph({ ...this.blankStyle, size: 1 }), pageBreakBefore: true }, ...blocks];
    });
  }

  get rowCount(): number {
    return this.rows.length;
  }
  get heights(): number {
    return this.rows.reduce((sum, row) => sum + (this.sheet.rowHeights.get(row) ?? this.sheet.defaultHeight), 0);
  }
}

async function readExcel(input: Uint8Array, options: ExcelToPdfOptions, fonts: FlowFonts, notes: Set<string>): Promise<FlowDocument> {
  const reader = new ExcelReader(await openExcel(input), notes);
  const sheets = await reader.read();
  const sections: FlowSection[] = [];
  for (const sheet of sheets) {
    const area = usedArea(sheet);
    if (!area) continue;
    const setup = child(sheet.root, 'pageSetup')?.attrs ?? {};
    const margin = child(sheet.root, 'pageMargins')?.attrs ?? {};
    const inches = (value: string | undefined, fallback: number) => Math.max(0, Math.min(3, value === undefined || !Number.isFinite(Number(value)) ? fallback : Number(value))) * 72;
    const margins = { top: inches(margin.top, 0.75), right: inches(margin.right, 0.7), bottom: inches(margin.bottom, 0.75), left: inches(margin.left, 0.7), header: inches(margin.header, 0.3), footer: inches(margin.footer, 0.3) };
    const [short, long] = (PAPERS[setup.paperSize ?? '9'] ?? PAPERS[9]).map((side) => side * POINTS_PER_MM);
    const layout = new SheetLayout(reader, sheet, area, fonts, options.gridLines || on(child(sheet.root, 'printOptions')?.attrs.gridLines));
    let total = await layout.measureAll();
    const roomOf = (landscape: boolean) => Math.max(100, (landscape ? long : short) - margins.left - margins.right);
    const landscape = options.orientation === 'yatay' || (options.orientation === 'otomatik' && (setup.orientation === 'landscape' || (setup.orientation !== 'portrait' && total > roomOf(false) * 1.2)));
    const page = landscape ? { width: long, height: short } : { width: short, height: long };
    const width = roomOf(landscape);
    const own = on(child(child(sheet.root, 'sheetPr'), 'pageSetUpPr')?.attrs.fitToPage) ? 1 : Math.max(0.1, Math.min(4, Number(setup.scale) / 100 || 1));
    if (total * own < width) total += layout.widenRight(width / own - total);
    const scale = Math.max(Math.min(own, MIN_SCALE), Math.min(own, width / total));
    assertPageLimit(Math.ceil((layout.heights * scale) / Math.max(100, page.height - margins.top - margins.bottom)));
    const texts = child(sheet.root, 'headerFooter');
    const base: TextStyle = { family: 'calibri', bold: false, italic: false, size: 10, color: '#000000', underline: false, strike: false, highlight: null, raise: null };
    const strip = (name: string) => headerBlocks(child(texts, name)?.text, sheet.name, width, base);
    sections.push({
      page,
      margins,
      header: strip('oddHeader'),
      footer: strip('oddFooter'),
      first: on(texts?.attrs.differentFirst) ? { header: strip('firstHeader'), footer: strip('firstFooter') } : null,
      blocks: layout.build(width, scale, notes),
    });
  }
  return { sections, images: reader.images };
}

const openExcel = (bytes: Uint8Array): Promise<JSZip> => openOfficeZip(bytes, { entry: /(^|\/)workbook\.xml$/i, wrong: 'notExcel', old: 'xls', locked: 'lockedExcel' });

export async function inspectExcel(bytes: Uint8Array): Promise<{ ok: true }> {
  assertInputLimits([bytes]);
  await openExcel(bytes);
  return { ok: true };
}

export async function xlsxToPdf(input: Uint8Array, options: ExcelToPdfOptions, ctx: EngineContext): Promise<DocumentOutput> {
  assertInputLimits([input]);
  if (!['otomatik', 'dikey', 'yatay'].includes(options.orientation)) throw new PdfEngineError('INVALID_OPTIONS');
  const notes = new Set<string>();
  return flowToPdf((fonts) => readExcel(input, options, fonts, notes), notes, ctx);
}
