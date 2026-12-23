import type { JSONContent } from '@tiptap/react';
import { openZip } from '@/apps/web/lib/editor/udf/readZip';
import { parseXml, type XmlNode } from '@/apps/web/lib/editor/udf/xmlParser';

export type SheetCell = { text: string; numeric: boolean };
export type Sheet = { name: string; rows: SheetCell[][] };
/** Sıfırdan başlayan, iki ucu da dahil satır ve sütun aralığı. */
export type CellRange = { top: number; left: number; bottom: number; right: number };

export const MAX_ROWS = 500;
export const MAX_COLUMNS = 20;
const MAX_BYTES = 10 * 1024 * 1024;

/** Kullanıcıya olduğu gibi gösterilebilen hata. */
export class SheetError extends Error {}

const DATE = new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' });
const EMPTY: SheetCell = { text: '', numeric: false };

/** "BC12" adresini sıfırdan başlayan satır ve sütuna çevirir. */
export function parseAddress(address: string): { row: number; column: number } | null {
  const match = /^\$?([A-Z]{1,3})\$?(\d{1,7})$/.exec(address.trim().toLocaleUpperCase('en-US'));
  if (!match) return null;
  const column = [...match[1]!].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;
  const row = Number(match[2]) - 1;
  return row >= 0 ? { row, column } : null;
}

export function columnName(index: number): string {
  let name = '';
  for (let rest = index + 1; rest > 0; rest = Math.floor((rest - 1) / 26)) name = String.fromCharCode(65 + ((rest - 1) % 26)) + name;
  return name;
}

export const rangeName = ({ top, left, bottom, right }: CellRange) => `${columnName(left)}${top + 1}:${columnName(right)}${bottom + 1}`;

export function parseRange(value: string): CellRange | null {
  const [from, to = from] = value.split(':');
  const a = parseAddress(from ?? '');
  const b = parseAddress(to ?? '');
  if (!a || !b) return null;
  return { top: Math.min(a.row, b.row), left: Math.min(a.column, b.column), bottom: Math.max(a.row, b.row), right: Math.max(a.column, b.column) };
}

/** Dolu hücreleri çevreleyen en küçük aralık. */
export function usedRange({ rows }: Sheet): CellRange | null {
  let range: CellRange | null = null;
  rows.forEach((row, top) =>
    row?.forEach((cell, left) => {
      if (!cell?.text) return;
      range = range
        ? { top: Math.min(range.top, top), left: Math.min(range.left, left), bottom: Math.max(range.bottom, top), right: Math.max(range.right, left) }
        : { top, left, bottom: top, right: left };
    }),
  );
  return range;
}

export function cellsIn({ rows }: Sheet, { top, left, bottom, right }: CellRange): SheetCell[][] {
  return Array.from({ length: bottom - top + 1 }, (_, row) => Array.from({ length: right - left + 1 }, (_cell, column) => rows[top + row]?.[left + column] ?? EMPTY));
}

export function toTable(cells: SheetCell[][], header: boolean): JSONContent {
  return {
    type: 'table',
    content: cells.map((row, rowIndex) => ({
      type: 'tableRow',
      content: row.map(({ text, numeric }) => {
        const title = header && rowIndex === 0;
        return {
          type: title ? 'tableHeader' : 'tableCell',
          content: [
            {
              type: 'paragraph',
              attrs: { textAlign: title ? 'center' : numeric ? 'right' : 'left' },
              ...(text ? { content: [{ type: 'text', text, ...(title ? { marks: [{ type: 'bold' }] } : {}) }] } : {}),
            },
          ],
        };
      }),
    })),
  };
}

// ---------------------------------------------------------------- Sayı biçimleri

/** Excel'in dosyaya yazmadığı hazır biçimler. */
const BUILT_IN: Record<number, string> = { 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 37: '#,##0', 38: '#,##0', 39: '#,##0.00', 40: '#,##0.00' };
const isBuiltInDate = (id: number) => (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58);

type NumberFormat = { kind: 'general' } | { kind: 'text' } | { kind: 'date'; date: boolean; time: boolean } | { kind: 'number'; decimals: number; grouped: boolean; percent: boolean; before: string; after: string };

export function readNumberFormat(id: number, custom?: string): NumberFormat {
  if (!custom && isBuiltInDate(id)) return { kind: 'date', date: !(id >= 45 && id <= 47) && id !== 18 && id !== 19 && id !== 20 && id !== 21, time: id >= 18 && id <= 22 || (id >= 45 && id <= 47) };
  const code = (custom ?? BUILT_IN[id] ?? 'General').split(';')[0]!;
  if (/^general$/i.test(code.trim())) return { kind: 'general' };
  if (code.trim() === '@') return { kind: 'text' };
  // [$₺-41F] para birimi, "TL" düz yazıdır; [Red] gibi bölümler görünmez.
  const literal = (part: string) =>
    part
      .replace(/\[\$([^\]-]*)[^\]]*\]/g, '$1')
      .replace(/\[[^\]]*\]/g, '')
      .replace(/_./g, '')
      .replace(/\*./g, '')
      .replace(/\\(.)/g, '$1')
      .replaceAll('"', '');
  const bare = code.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '');
  if (/[ymdhs]/i.test(bare) && !/[0#?]/.test(bare)) return { kind: 'date', date: /[yd]/i.test(bare), time: /[hs]/i.test(bare) };
  const digits = /[0#?][0#?.,]*/.exec(bare);
  const inCode = /[0#?][0#?.,]*/.exec(code.replace(/"[^"]*"|\\.|\[[^\]]*\]/g, (hidden) => '\u0000'.repeat(hidden.length)));
  if (!digits || !inCode) return { kind: 'general' };
  return {
    kind: 'number',
    decimals: /\.([0#?]*)/.exec(digits[0])?.[1]?.length ?? 0,
    grouped: digits[0].includes(','),
    percent: bare.includes('%'),
    before: literal(code.slice(0, inCode.index)).replace('%', ''),
    after: literal(code.slice(inCode.index + inCode[0].length)).replace('%', ''),
  };
}

export function formatNumber(value: number, format: NumberFormat, from1904 = false): string {
  if (format.kind === 'text') return String(value).replace('.', ',');
  // Excel'in 12 haneden sonrasını göstermediği hesap artıkları (0,30000000000000004) atılır.
  if (format.kind === 'general') return Number(value.toPrecision(12)).toLocaleString('tr-TR', { useGrouping: false, maximumFractionDigits: 10 });
  if (format.kind === 'date') {
    const minutes = Math.round((value - Math.floor(value)) * 1440);
    const day = Math.floor(value) + (from1904 ? 1462 : 0);
    // Excel 1900 yılını yanlışlıkla artık yıl sayar.
    const date = new Date(Date.UTC(1899, 11, 30 + day + (day < 60 && !from1904 ? 1 : 0)));
    const time = `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    return [format.date && DATE.format(date), format.time && time].filter(Boolean).join(' ');
  }
  const { decimals, grouped, percent, before, after } = format;
  const digits = Math.abs(percent ? value * 100 : value).toLocaleString('tr-TR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: grouped });
  const sign = value < 0 && /[1-9]/.test(digits) ? '-' : '';
  return `${sign}${before}${percent ? '%' : ''}${digits}${after}`.trim();
}

// ---------------------------------------------------------------- XLSX

const local = (name: string) => name.replace(/^.*:/, '');
const kids = (node: XmlNode | null | undefined, name: string) => (node ? node.children.filter((child) => local(child.name) === name) : []);
const kid = (node: XmlNode | null | undefined, name: string) => kids(node, name)[0];
const attr = (node: XmlNode, name: string) => node.attrs[name] ?? Object.entries(node.attrs).find(([key]) => local(key) === name)?.[1];

/** Zengin metin parçalara bölünmüştür; okunuş notları (rPh) metne girmez. */
function richText(node: XmlNode | undefined): string {
  if (!node) return '';
  return node.children.map((child) => (local(child.name) === 't' ? child.textContent : local(child.name) === 'r' ? richText(child) : '')).join('');
}

async function readXlsx(bytes: Uint8Array): Promise<Sheet[]> {
  const zip = openZip(bytes);
  const xml = async (path: string) => {
    const data = await zip.read(path);
    if (!data) return null;
    const root = parseXml(new TextDecoder().decode(data));
    return root.children.length === 1 && /^(workbook|worksheet|sst|styleSheet|Relationships)$/.test(local(root.children[0]!.name)) ? root.children[0]! : root;
  };
  const workbook = await xml('xl/workbook.xml');
  if (!workbook) throw new SheetError('Bu dosya bir Excel çalışma kitabı değil.');
  const relations = new Map(kids(await xml('xl/_rels/workbook.xml.rels'), 'Relationship').map((node) => [node.attrs.Id, node.attrs.Target]));
  const strings = kids(await xml('xl/sharedStrings.xml'), 'si').map(richText);
  const styles = await xml('xl/styles.xml');
  const custom = new Map(kids(kid(styles, 'numFmts'), 'numFmt').map((node) => [Number(node.attrs.numFmtId), node.attrs.formatCode]));
  const formats = kids(kid(styles, 'cellXfs'), 'xf').map((node) => {
    const id = Number(node.attrs.numFmtId) || 0;
    return readNumberFormat(id, custom.get(id));
  });
  const from1904 = /^(1|true)$/.test(kid(workbook, 'workbookPr')?.attrs.date1904 ?? '');

  const sheets: Sheet[] = [];
  for (const node of kids(kid(workbook, 'sheets'), 'sheet')) {
    if (attr(node, 'state')?.includes('idden')) continue;
    const target = relations.get(attr(node, 'id') ?? '');
    if (!target) continue;
    const sheet = await xml(target.startsWith('/') ? target.slice(1) : `xl/${target}`);
    const rows: SheetCell[][] = [];
    kids(kid(sheet, 'sheetData'), 'row').forEach((row, rowIndex) => {
      kids(row, 'c').forEach((cell, cellIndex) => {
        const at = parseAddress(cell.attrs.r ?? '') ?? { row: (Number(row.attrs.r) || rowIndex + 1) - 1, column: cellIndex };
        const raw = kid(cell, 'v')?.textContent ?? '';
        const { t: type } = cell.attrs;
        let value: SheetCell;
        if (type === 's') value = { text: strings[Number(raw)] ?? '', numeric: false };
        else if (type === 'inlineStr') value = { text: richText(kid(cell, 'is')), numeric: false };
        else if (type === 'b') value = { text: raw === '1' ? 'DOĞRU' : 'YANLIŞ', numeric: false };
        else if (type === 'str' || type === 'e' || type === 'd') value = { text: raw, numeric: false };
        else if (raw.trim() && Number.isFinite(Number(raw))) {
          const format = formats[Number(cell.attrs.s) || 0] ?? { kind: 'general' as const };
          value = { text: formatNumber(Number(raw), format, from1904), numeric: format.kind !== 'date' };
        } else return;
        (rows[at.row] ??= [])[at.column] = { ...value, text: value.text.replace(/\s+/g, ' ').trim().normalize('NFC') };
      });
    });
    sheets.push({ name: node.attrs.name ?? `Sayfa ${sheets.length + 1}`, rows });
  }
  return sheets;
}

// ---------------------------------------------------------------- CSV

const NUMBER = /^[-+]?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?\s*(?:₺|TL|€|\$|%)?$|^[₺€$%]\s?[-+]?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$/u;

export function readCsv(source: string): SheetCell[][] {
  const text = source.replace(/^\uFEFF/, '').replace(/^sep=.\r?\n/i, '');
  const [first = ''] = text.split(/\r?\n/, 1);
  const outside = first.replace(/"[^"]*"/g, '');
  const separator = [';', '\t', ','].reduce((best, candidate) => (outside.split(candidate).length > outside.split(best).length ? candidate : best), ';');
  const rows: string[][] = [[]];
  let value = '';
  let quoted = false;
  const endCell = () => {
    rows[rows.length - 1]!.push(value);
    value = '';
  };
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!;
    if (quoted) {
      if (char !== '"') value += char;
      else if (text[index + 1] === '"') {
        value += '"';
        index += 1;
      } else quoted = false;
    } else if (char === '"' && !value) quoted = true;
    else if (char === separator) endCell();
    else if (char === '\n' || (char === '\r' && text[index + 1] !== '\n')) {
      endCell();
      rows.push([]);
    } else if (char !== '\r') value += char;
  }
  endCell();
  return rows.map((row) =>
    row.map((cell) => {
      const clean = cell.replace(/\s+/g, ' ').trim().normalize('NFC');
      return { text: clean, numeric: NUMBER.test(clean) };
    }),
  );
}

function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // Türkçe Excel'in "CSV (noktalı virgülle ayrılmış)" kaydı.
    return new TextDecoder('windows-1254').decode(bytes);
  }
}

/** Excel veya CSV dosyasını bu cihazda okur. Formüllerin dosyadaki son sonucu alınır. */
export async function readSpreadsheet(name: string, bytes: Uint8Array): Promise<Sheet[]> {
  if (bytes.length > MAX_BYTES) throw new SheetError('Dosya 10 MB sınırını aşıyor.');
  let sheets: Sheet[];
  if (/\.(?:csv|txt)$/i.test(name)) sheets = [{ name: 'CSV', rows: readCsv(decodeText(bytes)) }];
  else {
    if (/\.xlsb?$/i.test(name) || (bytes[0] === 0xd0 && bytes[1] === 0xcf)) throw new SheetError('Bu dosya eski Excel biçiminde veya parolalı. Excel’de parolasız .xlsx olarak kaydedip yeniden seçin.');
    try {
      sheets = await readXlsx(bytes);
    } catch (cause) {
      throw cause instanceof SheetError ? cause : new SheetError('Excel dosyası açılamadı. Dosya bozuk veya çok büyük olabilir.');
    }
  }
  const filled = sheets.filter(usedRange);
  if (!filled.length) throw new SheetError('Dosyada dolu hücre yok.');
  return filled;
}
