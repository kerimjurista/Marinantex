import type JSZip from 'jszip';
import { type Block, type Borders, type FlowSection, type Inline, type Paragraph, type Table, type TabStop, type TextStyle } from './flow';
import { flowToPdf, type DocumentOutput, type FlowDocument, type FlowImage } from './flow-document';
import { matchFamily } from './font-families';
import { inspectImage } from './images';
import { assertInputLimits } from './limits';
import { letters, roman } from './numerals';
import { openOfficeZip, readEntryBytes } from './office-zip';
import { PdfEngineError, type EngineContext } from './types';
import { all, child, parseXml, type XmlNode } from './xml';

// UYAP Doküman Editörü dosyası (.udf) → ortak belge. Metnin tamamı tek bir alanda durur; biçim öğeleri
// metindeki yerlerini startOffset/length ile gösterir. Biçim bilgisi UDF editörüyle aynı kurallarla okunur.

const ALIGNMENTS: readonly Paragraph['align'][] = ['left', 'center', 'right', 'justify'];
export const UDF_PAGE = { width: 595.28, height: 841.89 };
export const UDF_MARGIN = 70.875;
/** UYAP Editör alt bilgiyi sayfanın altından bu kadar yukarıda başlatır. */
const FOOTER_BOTTOM = 20;
const CELL_PADDING = 4;
const LINE = { width: 0.75, color: '#000000' };

function number(raw: string | undefined): number | undefined {
  if (!raw?.trim()) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}
const length = (raw: string | undefined) => Math.min(2000, Math.max(0, number(raw) ?? 0));

/** Java renk tam sayısı (ARGB, işaretli 32 bit) → #rrggbb. */
function javaColor(raw: string | undefined): string | null {
  if (!raw || !/^-?\d+$/.test(raw)) return null;
  return `#${(Number.parseInt(raw, 10) >>> 0).toString(16).padStart(8, '0').slice(2)}`;
}

function listMarker(value: number, type: string): string {
  const name = type.toUpperCase();
  let text = String(value);
  if (name.includes('ROMAN')) text = roman(value);
  else if (name.includes('CHAR')) text = letters(value);
  if (name.includes('SMALL')) text = text.toLowerCase();
  return text + (/PAR[AE]NTHESE/.test(name) ? ')' : '.');
}

function readTabs(raw: string | undefined): TabStop[] {
  return (raw ?? '').split(',').flatMap((item): TabStop[] => {
    const [position, align, leader] = item.split(':').map(Number);
    if (!(position > 0 && position < 2000)) return [];
    // Java TabStop: 0 sol, 1 sağ, 2 orta, 4 ondalık; öncü 1 nokta, 2 tire, 3 çizgi.
    return [{ position, align: align === 1 || align === 4 ? 'right' : align === 2 ? 'center' : 'left', leader: ({ 1: '.', 2: '-', 3: '_' } as Record<number, string>)[leader] ?? null }];
  });
}

const BASE_STYLE: TextStyle = { family: 'serif', bold: false, italic: false, size: 12, color: '#000000', underline: false, strike: false, highlight: null, raise: null };
const plainParagraph = (mark: TextStyle = BASE_STYLE): Paragraph => ({
  kind: 'paragraph', inlines: [], align: 'left', left: 0, right: 0, firstLine: 0, before: 0, after: 0, line: { rule: 'auto', value: 1 }, tabs: [], pageBreakBefore: false, keepNext: false, shade: null, borders: null, mark,
});

/** Sayfa sonu, ardından gelen paragrafa bağlanır; tablo geliyorsa araya görünmez bir satır girer. */
function breakBefore(block: Block): Block[] {
  if (block.kind === 'paragraph') return [{ ...block, pageBreakBefore: true }];
  const small = { ...BASE_STYLE, size: 1 };
  return [{ ...plainParagraph(small), pageBreakBefore: true }, block];
}

class UdfReader {
  readonly images: FlowImage[] = [];
  private readonly styles = new Map<string, Record<string, string>>();
  private readonly counters = new Map<string, number[]>();
  private readonly covered: [number, number][] = [];
  private readonly defaultStyle: string;

  constructor(
    private readonly text: string,
    styles: XmlNode | undefined,
    elements: XmlNode,
    private readonly width: number,
    private readonly notes: Set<string>,
  ) {
    for (const style of all(styles, 'style')) this.styles.set(style.attrs.name ?? '', style.attrs);
    this.defaultStyle = elements.attrs.resolver ?? 'hvl-default';
  }

  /** Stiller `resolver` ile başka bir stili temel alabilir. */
  private resolve(name: string | undefined, depth = 0): Record<string, string> {
    const style = this.styles.get(name ?? '');
    if (!style || depth > 8) return {};
    return { ...this.resolve(style.resolver, depth + 1), ...style };
  }

  private style(paragraph: XmlNode, run: XmlNode): TextStyle {
    const attrs: Record<string, string | undefined> = { ...this.resolve(run.attrs.resolver ?? paragraph.attrs.resolver ?? this.defaultStyle), ...paragraph.attrs, ...run.attrs };
    const name = attrs.family ?? '';
    if (name && !/^(times|arial|calibri|cambria|courier|liberation|carlito|caladea|helvetica|dialog|editor|serif|sansserif)/i.test(name)) this.notes.add('fonts');
    // Metne verilmeyen renk stil tablosundaki arayüz rengidir, belgede siyah basılır.
    const background = javaColor(run.attrs.background);
    const on = (key: string) => attrs[key] === 'true';
    return {
      family: matchFamily(name, 'serif'),
      bold: on('bold'),
      italic: on('italic'),
      size: Math.max(1, Math.min(400, number(attrs.size) || 12)),
      color: javaColor(run.attrs.foreground ?? paragraph.attrs.foreground) ?? '#000000',
      underline: on('underline'),
      strike: on('strikethrough'),
      highlight: background === '#ffffff' ? null : background,
      raise: on('superscript') ? 'super' : on('subscript') ? 'sub' : null,
    };
  }

  private slice(node: XmlNode): string {
    const start = number(node.attrs.startOffset);
    const size = number(node.attrs.length);
    if (start === undefined || size === undefined || start < 0 || size < 0 || start + size > this.text.length) this.notes.add('udfText');
    if (start === undefined || size === undefined || start < 0 || size < 0) return '';
    this.covered.push([start, start + size]);
    return this.text.slice(start, start + size);
  }

  private marker(attrs: Record<string, string>): string {
    if (attrs.Bulleted === 'true') return '•';
    if (attrs.Numbered !== 'true') return '';
    const level = Math.min(20, Math.max(1, Math.round(number(attrs.ListLevel) ?? 1)));
    const counter = this.counters.get(attrs.ListId ?? '') ?? [];
    this.counters.set(attrs.ListId ?? '', counter);
    counter.length = level;
    counter[level - 1] = (counter[level - 1] ?? 0) + 1;
    return listMarker(counter[level - 1], attrs.NumberType ?? '');
  }

  private async image(node: XmlNode, style: TextStyle): Promise<Inline | null> {
    this.slice(node);
    const base64 = (node.attrs.imageData ?? '').replace(/\s+/g, '');
    try {
      const binary = atob(base64);
      const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
      let width = number(node.attrs.width) ?? 0;
      let height = number(node.attrs.height) ?? 0;
      if (!(width > 0 && height > 0)) ({ width, height } = await inspectImage(bytes));
      const scale = Math.min(1, this.width / width);
      this.images.push({ key: `udf-${this.images.length}`, load: async () => bytes, crop: null });
      return { kind: 'image', image: this.images.length - 1, width: width * scale, height: height * scale, style };
    } catch {
      this.notes.add('images');
      return null;
    }
  }

  private async paragraph(node: XmlNode): Promise<Paragraph> {
    const { attrs } = node;
    const mark = this.style(node, node.children[node.children.length - 1] ?? node);
    const hanging = length(attrs.Hanging);
    const paragraph: Paragraph = {
      ...plainParagraph(mark),
      align: ALIGNMENTS[number(attrs.Alignment) ?? 0] ?? 'left',
      left: length(attrs.LeftIndent) + hanging,
      right: length(attrs.RightIndent),
      firstLine: length(attrs.FirstLineIndent) - hanging,
      before: length(attrs.SpaceAbove),
      after: length(attrs.SpaceBelow),
      line: { rule: 'auto', value: 1 + Math.min(4, length(attrs.LineSpacing)) },
      // Duraklar LeftIndent'ten sayılır.
      tabs: readTabs(attrs.TabSet).map((tab) => ({ ...tab, position: tab.position + length(attrs.LeftIndent) })),
    };
    const { inlines } = paragraph;
    const marker = this.marker(attrs);
    if (marker) {
      const style = this.style(node, node.children[0] ?? node);
      // Numara, metnin solundaki boşluğa yazılır.
      if (!paragraph.firstLine) paragraph.firstLine = -Math.min(paragraph.left, Math.max(13.5, marker.length * style.size * 0.55 + 5));
      inlines.push({ kind: 'text', text: marker, style }, paragraph.firstLine < 0 ? { kind: 'tab', style } : { kind: 'text', text: ' ', style });
    }
    for (const run of node.children) {
      const style = this.style(node, run);
      if (run.name === 'image') {
        const image = await this.image(run, style);
        if (image) inlines.push(image);
        continue;
      }
      if (run.attrs.startOffset === undefined) {
        this.notes.add('udfText');
        continue;
      }
      for (const token of this.slice(run).match(/\t|\n|[^\t\n]+/g) ?? []) {
        if (token === '\t') inlines.push({ kind: 'tab', style });
        else if (token === '\n') inlines.push({ kind: 'break', style });
        else inlines.push({ kind: 'text', text: token.replace(/[\u0000-\u001f\u200b\ufeff]/g, ''), style });
      }
    }
    // Paragrafı bitiren satır sonu, metnin parçası olarak yazılıdır.
    if (inlines[inlines.length - 1]?.kind === 'break') inlines.pop();
    return paragraph;
  }

  private async table(node: XmlNode): Promise<Block[]> {
    const rows = all(node, 'row').map((row) => all(row, 'cell'));
    if (rows.length === 0) return [];
    // UYAP'ta sık görülen, başka bir tabloyu saran tek hücreli tablo çizilmez.
    if (rows.length === 1 && rows[0].length === 1 && child(rows[0][0], 'table')) return this.blocks(rows[0][0]);
    const columns = Math.max(1, ...rows.map((cells) => cells.length));
    const spans = (node.attrs.columnSpans ?? '').split(',').map(Number);
    const usable = spans.length === columns && spans.every((value) => value > 0);
    const total = usable ? spans.reduce((sum, value) => sum + value, 0) : columns;
    const line = /none/i.test(node.attrs.border ?? '') ? null : LINE;
    const borders: Borders = { top: line, right: line, bottom: line, left: line };
    const table: Table = {
      kind: 'table',
      widths: Array.from({ length: columns }, (_, index) => ((usable ? spans[index] : 1) / total) * this.width),
      fixed: false,
      align: 'left',
      left: 0,
      rows: [],
    };
    for (const cells of rows) {
      const row = { cells: [] as Table['rows'][number]['cells'], skip: 0, height: 0, header: false, keepTogether: false };
      for (const [index, cell] of cells.entries()) {
        const blocks = await this.blocks(cell);
        row.cells.push({
          blocks: blocks.length > 0 ? blocks : [plainParagraph()],
          // Birleştirilmiş hücre, satırda daha az hücre yazılarak gösterilir.
          span: index === cells.length - 1 ? columns - index : 1,
          merge: null,
          borders,
          shade: null,
          vertical: 'top',
          padding: { top: 2, right: CELL_PADDING, bottom: 2, left: CELL_PADDING },
        });
      }
      table.rows.push(row);
    }
    return [table];
  }

  async blocks(parent: XmlNode): Promise<Block[]> {
    const blocks: Block[] = [];
    let pageBreak = false;
    const push = (items: Block[]) => {
      if (items.length === 0) return;
      blocks.push(...(pageBreak ? breakBefore(items[0]) : [items[0]]), ...items.slice(1));
      pageBreak = false;
    };
    for (const node of parent.children) {
      if (node.name === 'paragraph') push([await this.paragraph(node)]);
      else if (node.name === 'table') push(await this.table(node));
      else if (node.name === 'header' || node.name === 'footer') continue;
      else if (node.name === 'page-break') {
        const inner = await this.blocks(node);
        // Sayfa sonunun içindeki boş paragraf biçimin gereğidir, belgede satır değildir.
        const only = inner.length === 1 && inner[0].kind === 'paragraph' && inner[0].inlines.length === 0;
        if (pageBreak) push([plainParagraph()]);
        pageBreak = true;
        if (!only) push(inner);
      } else if (node.attrs.startOffset !== undefined) push([await this.paragraph({ name: 'paragraph', attrs: {}, children: [node], text: '' })]);
      else push(await this.blocks(node));
    }
    return blocks;
  }

  /** Hiçbir öğenin göstermediği metin sessizce kaybolmasın. */
  checkCoverage(): void {
    let cursor = 0;
    let missing = '';
    for (const [start, end] of this.covered.sort((a, b) => a[0] - b[0])) {
      if (start > cursor) missing += this.text.slice(cursor, start);
      cursor = Math.max(cursor, end);
    }
    if ((missing + this.text.slice(cursor)).replace(/\u200b/g, '').trim()) this.notes.add('udfText');
  }
}

/** Alt bilgideki sayfa numarası ayarı → "1/5" gibi ortalanmış alan. */
function pageNumber(attrs: Record<string, string>): Paragraph {
  const style: TextStyle = { ...BASE_STYLE, family: matchFamily(attrs['pageNumber-fontFace'], 'sans'), size: Math.min(40, number(attrs['pageNumber-fontSize']) || 11), color: javaColor(attrs['pageNumber-color']) ?? '#000000' };
  const inlines: Inline[] = [{ kind: 'text', text: '', style, field: 'page' }];
  if (attrs['pageNumber-foreStr']) inlines.unshift({ kind: 'text', text: attrs['pageNumber-foreStr'], style });
  if (attrs['pageNumber-seperator']) inlines.push({ kind: 'text', text: attrs['pageNumber-seperator'], style }, { kind: 'text', text: '', style, field: 'pages' });
  return { ...plainParagraph(style), align: 'center', inlines };
}

const isBlank = (block: Block) => block.kind === 'paragraph' && block.inlines.every((inline) => inline.kind === 'text' && !inline.text.trim());

async function readTemplate(template: XmlNode, notes: Set<string>): Promise<FlowDocument> {
  const content = child(template, 'content');
  const elements = child(template, 'elements');
  if (!content || !elements) throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'broken' });
  const format = child(child(template, 'properties'), 'pageFormat')?.attrs ?? {};
  const margin = (name: string) => {
    const value = number(format[name]) ?? UDF_MARGIN;
    return value >= 5 && value <= 250 ? value : UDF_MARGIN;
  };
  const landscape = (format.paperOrientation ?? '1') !== '1';
  const page = landscape ? { width: UDF_PAGE.height, height: UDF_PAGE.width } : UDF_PAGE;
  const margins = { top: margin('topMargin'), right: margin('rightMargin'), bottom: margin('bottomMargin'), left: margin('leftMargin') };
  const reader = new UdfReader((content.cdata ?? content.text).replace(/\r\n?/g, '\n'), child(template, 'styles'), elements, page.width - margins.left - margins.right, notes);

  const headerNode = child(elements, 'header');
  const footerNode = child(elements, 'footer');
  const header = headerNode ? await reader.blocks(headerNode) : [];
  const footer = footerNode ? await reader.blocks(footerNode) : [];
  const blocks = await reader.blocks(elements);
  reader.checkCoverage();
  if (footerNode?.attrs['pageNumber-spec']) {
    while (footer.length > 0 && isBlank(footer[footer.length - 1])) footer.pop();
    footer.push(pageNumber(footerNode.attrs));
  }
  // Antet yalnızca ilk sayfada ya da ikinci sayfadan sonra basılabilir.
  const from = number(headerNode?.attrs.startPage) ?? 1;
  const until = number(headerNode?.attrs.stopPage) ?? 0;
  const section: FlowSection = {
    page,
    margins: { ...margins, header: margins.top, footer: FOOTER_BOTTOM },
    header: until === 1 ? [] : header,
    footer,
    first: header.length > 0 && (from > 1 || until === 1) ? { header: from > 1 ? [] : header, footer } : null,
    blocks,
  };
  return { sections: [section], images: reader.images };
}

/** Uygulamanın eski sürümlerinde indirilen, UYAP'a özgü olmayan UDF dosyaları. */
function readLegacy(root: XmlNode): FlowDocument {
  const buffer = child(root, 'contentBuffer');
  const text = buffer?.cdata ?? buffer?.text ?? '';
  const paragraph = (node: XmlNode): Paragraph => {
    const align = ALIGNMENTS.find((item) => item === node.attrs.alignment) ?? 'left';
    const inlines = node.children.flatMap((run): Inline[] => {
      const style: TextStyle = { ...BASE_STYLE, family: matchFamily(run.attrs.fontFamily, 'serif'), size: number(run.attrs.fontSize) ? Number(run.attrs.fontSize) * 0.75 : 12, bold: run.attrs.bold === '1', italic: run.attrs.italic === '1', underline: run.attrs.underline === '1' };
      if (run.name === 'lineBreak') return [{ kind: 'break', style }];
      if (run.name === 'tab') return [{ kind: 'tab', style }];
      const start = number(run.attrs.startOffset) ?? 0;
      const value = text.slice(start, start + (number(run.attrs.length) ?? 0)).replace(/\u200b/g, '');
      return value ? [{ kind: 'text', text: value, style }] : [];
    });
    return { ...plainParagraph(), align, inlines };
  };
  const width = UDF_PAGE.width - 2 * UDF_MARGIN;
  const blocks = (child(root, 'body')?.children ?? []).flatMap((node): Block[] => {
    if (node.name === 'paragraph') return [paragraph(node)];
    if (node.name !== 'table') return [];
    const rows = all(node, 'row').map((row) => ({
      cells: all(row, 'cell').map((cell) => ({
        blocks: all(cell, 'paragraph').map(paragraph),
        span: Math.max(1, number(cell.attrs.colSpan) ?? 1),
        merge: null,
        borders: { top: LINE, right: LINE, bottom: LINE, left: LINE },
        shade: null,
        vertical: 'top' as const,
        padding: { top: 2, right: CELL_PADDING, bottom: 2, left: CELL_PADDING },
      })),
      skip: 0,
      height: 0,
      header: false,
      keepTogether: false,
    }));
    const columns = Math.max(1, ...rows.map((row) => row.cells.reduce((sum, cell) => sum + cell.span, 0)));
    return [{ kind: 'table', widths: Array.from({ length: columns }, () => width / columns), fixed: false, rows, align: 'left', left: 0 }];
  });
  const margins = { top: UDF_MARGIN, right: UDF_MARGIN, bottom: UDF_MARGIN, left: UDF_MARGIN, header: 36, footer: FOOTER_BOTTOM };
  return { sections: [{ page: UDF_PAGE, margins, header: [], footer: [], first: null, blocks }], images: [] };
}

function decodeXml(bytes: Uint8Array): string {
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 200));
  const encoding = /<\?xml[^>]*encoding\s*=\s*["']([\w-]+)["']/i.exec(head)?.[1] ?? 'utf-8';
  try {
    return new TextDecoder(encoding).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

const openUdf = (bytes: Uint8Array): Promise<JSZip> => openOfficeZip(bytes, { entry: /^(content|document)\.xml$/i, wrong: 'notUdf' });

async function readRoot(zip: JSZip): Promise<XmlNode> {
  const names = Object.keys(zip.files);
  const name = names.find((item) => /^content\.xml$/i.test(item)) ?? names.find((item) => /^document\.xml$/i.test(item)) ?? '';
  const root = parseXml(decodeXml((await readEntryBytes(zip, name)) ?? new Uint8Array()));
  const node = child(root, 'template') ?? child(root, 'udfContent');
  if (!node) throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'notUdf' });
  return node;
}

/** Ortak belgeye çevirir. `udfSigned`: dosyadaki e-imza çıktıya taşınmaz. */
export async function readUdf(bytes: Uint8Array, notes: Set<string>): Promise<FlowDocument> {
  const zip = await openUdf(bytes);
  const root = await readRoot(zip);
  if (Object.keys(zip.files).some((name) => name.toLowerCase().endsWith('.sgn'))) notes.add('udfSigned');
  return root.name === 'template' ? readTemplate(root, notes) : readLegacy(root);
}

export async function inspectUdf(bytes: Uint8Array): Promise<{ ok: true }> {
  assertInputLimits([bytes]);
  await readRoot(await openUdf(bytes));
  return { ok: true };
}

export async function udfToPdf(input: Uint8Array, options: Record<string, never>, ctx: EngineContext): Promise<DocumentOutput> {
  void options;
  assertInputLimits([input]);
  const notes = new Set<string>();
  return flowToPdf(() => readUdf(input, notes), notes, ctx);
}
