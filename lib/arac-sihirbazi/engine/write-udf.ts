import type { Block, FlowSection, Inline, Paragraph, Table, TextStyle } from './flow';
import { isEmptyDocument, type FlowDocument } from './flow-document';
import { buildZip, escapeXml, stripInvalidXml } from './office-zip';
import { PdfEngineError } from './types';
import { UDF_PAGE } from './udf';
import { FAMILY_NAMES } from './document-fonts';
import { portableImages } from './write-docx';

// Ortak belge → UYAP Doküman Editörü dosyası (.udf). Kurallar UDF editörünün yazıcısıyla aynıdır: metin
// tek alanda durur, her paragraf satır sonuyla biter, konumlar üst bilgi–gövde–alt bilgi sırasıyla ilerler.

/** UYAP Editör, metinde görselin yerini bu karakterle tutar. */
const IMAGE_CHARACTER = '\u00b8';
const ALIGNMENTS: Record<Paragraph['align'], number> = { left: 0, center: 1, right: 2, justify: 3 };
/** UYAP Editör numarayı alt bilgi yazısıyla aynı satırın ortasına çizer; yazı numaranın soluna alınır. */
const NUMBER_HALF_WIDTH = 30;
/** Times New Roman'da tek satır aralığının puntoya oranı. */
const NATURAL_LINE = 1.15;

const format = (value: number) => String(Math.round(value * 100) / 100);
/** #rrggbb → Java renk tam sayısı (ARGB, işaretli 32 bit). */
const javaColor = (color: string) => (0xff000000 | Number.parseInt(color.slice(1), 16)) | 0;

function styleAttrs(style: TextStyle): string {
  return [
    `family="${escapeXml(style.missing ?? FAMILY_NAMES[style.family])}"`,
    `size="${Math.max(1, Math.round(style.size))}"`,
    style.bold ? 'bold="true"' : '',
    style.italic ? 'italic="true"' : '',
    style.underline ? 'underline="true"' : '',
    style.strike ? 'strikethrough="true"' : '',
    style.raise === 'sub' ? 'subscript="true"' : style.raise === 'super' ? 'superscript="true"' : '',
    style.color !== '#000000' ? `foreground="${javaColor(style.color)}"` : '',
    style.highlight ? `background="${javaColor(style.highlight)}"` : '',
  ].filter(Boolean).join(' ');
}

function base64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

const blankParagraph = (mark: TextStyle): Paragraph => ({
  kind: 'paragraph', inlines: [], align: 'left', left: 0, right: 0, firstLine: 0, before: 0, after: 0, line: { rule: 'auto', value: 1 }, tabs: [], pageBreakBefore: false, keepNext: false, shade: null, borders: null, mark,
});
const PLAIN: TextStyle = { family: 'serif', bold: false, italic: false, size: 12, color: '#000000', underline: false, strike: false, highlight: null, raise: null };

class UdfWriter {
  text = '';
  /** Tablo hücresi ile üst/alt bilginin içinde sayfa sonu olamaz. */
  noPageBreaks = false;
  private tables = 0;
  constructor(
    private readonly pictures: readonly (string | null)[],
    private readonly notes: Set<string>,
  ) {}

  append(value: string): string {
    const start = this.text.length;
    this.text += value;
    return `startOffset="${start}" length="${value.length}"`;
  }

  private attrs(paragraph: Paragraph, first: boolean, last: boolean): string {
    const { line } = paragraph;
    // Biçimde puntoyla satır aralığı yoktur; "Tam" ve "En az" değerleri yazının doğal satırına oranlanır.
    const size = Math.max(...paragraph.inlines.flatMap((inline) => (inline.kind === 'text' ? [inline.style.size] : [])), 0) || paragraph.mark.size;
    const spacing = line.rule === 'auto' ? line.value : line.value / (size * NATURAL_LINE);
    // Hanging, ilk satır dışındaki satırların girintisidir.
    const hanging = first ? Math.max(0, -paragraph.firstLine) : 0;
    const left = Math.max(0, paragraph.left - hanging);
    // Word asılı girintiyi kendiliğinden sekme durağı sayar, UYAP saymaz: madde numarasından sonraki durak yazılır.
    // UYAP durakları LeftIndent'ten sayar (programın 5.4.21 sürümünde ölçüldü).
    const hang = hanging > 0 && paragraph.inlines.some((inline) => inline.kind === 'tab') && !paragraph.tabs.some((tab) => Math.abs(tab.position - paragraph.left) < 1);
    const tabs = [...paragraph.tabs, ...(hang ? [{ position: paragraph.left, align: 'left' as const, leader: null }] : [])].map((tab) => ({ ...tab, position: tab.position - left })).filter((tab) => tab.position > 0).sort((a, b) => a.position - b.position);
    return [
      `Alignment="${ALIGNMENTS[paragraph.align]}"`,
      left > 0 ? `LeftIndent="${format(left)}"` : '',
      paragraph.right > 0 ? `RightIndent="${format(paragraph.right)}"` : '',
      hanging > 0 ? `Hanging="${format(hanging)}"` : paragraph.firstLine > 0 && first ? `FirstLineIndent="${format(paragraph.firstLine)}"` : '',
      tabs.length > 0 ? `TabSet="${tabs.map((tab) => `${format(tab.position)}:${{ left: 0, right: 1, center: 2 }[tab.align]}:${tab.leader === '.' ? 1 : tab.leader === '-' ? 2 : tab.leader === '_' ? 3 : 0}`).join(',')}"` : '',
      paragraph.before > 0 && first ? `SpaceAbove="${format(paragraph.before)}"` : '',
      paragraph.after > 0 && last ? `SpaceBelow="${format(paragraph.after)}"` : '',
      spacing > 1.01 ? `LineSpacing="${format(Math.min(5, spacing) - 1)}"` : '',
    ].filter(Boolean).join(' ');
  }

  private line(paragraph: Paragraph, inlines: readonly Inline[], first: boolean, last: boolean): string {
    const parts: string[] = [];
    let run: { text: string; style: TextStyle; attrs: string } | null = null;
    const flush = () => {
      if (run?.text) parts.push(`<content ${run.attrs} ${this.append(run.text)} />`);
      run = null;
    };
    for (const inline of inlines) {
      if (inline.kind === 'image') {
        const data = this.pictures[inline.image];
        if (!data) continue;
        flush();
        parts.push(`<image imageData="${data}" width="${format(inline.width)}" height="${format(inline.height)}" ${this.append(IMAGE_CHARACTER)} />`);
      } else if (inline.kind === 'text' || inline.kind === 'tab') {
        const text = inline.kind === 'tab' ? '\t' : stripInvalidXml(inline.text).replace(/\n/g, ' ');
        const attrs = styleAttrs(inline.style);
        if (run && (run as { attrs: string }).attrs === attrs) (run as { text: string }).text += text;
        else {
          flush();
          run = { text, style: inline.style, attrs };
        }
      }
    }
    // Her paragraf satır sonu karakteriyle biter; bu karakter son parçanın uzunluğuna dahildir.
    if (run) (run as { text: string }).text += '\n';
    else run = { text: '\n', style: paragraph.mark, attrs: styleAttrs(paragraph.mark) };
    flush();
    return `<paragraph ${this.attrs(paragraph, first, last)}>${parts.join('')}</paragraph>`;
  }

  paragraph(paragraph: Paragraph): string {
    if (paragraph.shade || paragraph.borders) this.notes.add('udfLook');
    // Biçimde satır sonu paragrafı bitirir; paragraf içi satır sonları ayrı paragraf olur.
    const lines: { inlines: Inline[]; page: boolean }[] = [{ inlines: [], page: false }];
    for (const inline of paragraph.inlines) {
      if (inline.kind === 'break' || inline.kind === 'pageBreak') lines.push({ inlines: [], page: inline.kind === 'pageBreak' });
      else lines[lines.length - 1].inlines.push(inline);
    }
    if (lines.length > 1 && lines[lines.length - 1].page && lines[lines.length - 1].inlines.length === 0) {
      lines.pop();
      return lines.map(({ inlines }, index) => this.line(paragraph, inlines, index === 0, index === lines.length - 1)).join('') + this.pageBreak();
    }
    return (paragraph.pageBreakBefore ? this.pageBreak() : '') + lines.map(({ inlines, page }, index) => (page ? this.pageBreak() : '') + this.line(paragraph, inlines, index === 0, index === lines.length - 1)).join('');
  }

  private pageBreak(): string {
    if (this.noPageBreaks) return '';
    return `<page-break>${this.line(blankParagraph(PLAIN), [], true, true)}</page-break>`;
  }

  /** İç içe tablo UYAP'ta güvenilir değildir; içteki tablo satır satır yazılır. */
  private cellBlocks(blocks: readonly Block[]): Paragraph[] {
    return blocks.flatMap((block): Paragraph[] => {
      if (block.kind === 'paragraph') return [block];
      this.notes.add('udfNested');
      return block.rows.map((row) => {
        const inlines = row.cells.flatMap((cell, index): Inline[] => {
          const own = this.cellBlocks(cell.blocks).flatMap((item, at): Inline[] => (at > 0 ? [{ kind: 'text', text: ' ', style: item.mark }, ...item.inlines] : item.inlines));
          return index > 0 ? [{ kind: 'tab', style: PLAIN }, ...own] : own;
        });
        return { ...blankParagraph(PLAIN), inlines };
      });
    });
  }

  /** Sayfa sonu yazılmayan yerler: tablo hücresi, üst bilgi, alt bilgi. */
  inside(write: () => string): string {
    const before = this.noPageBreaks;
    this.noPageBreaks = true;
    const result = write();
    this.noPageBreaks = before;
    return result;
  }

  private table(table: Table): string {
    const columns = table.widths.length;
    const total = table.widths.reduce((sum, value) => sum + value, 0);
    const spans = table.widths.map((width) => Math.max(1, Math.round((width / total) * 450)));
    const bordered = table.rows.some((row) => row.cells.some(({ borders }) => borders.top || borders.bottom || borders.left || borders.right));
    if (table.rows.some((row) => row.cells.some((cell) => cell.shade || cell.merge === 'start' || (cell.span > 1 && cell.span < columns)))) this.notes.add('udfTables');
    const cell = (blocks: readonly Block[]) => {
      const paragraphs = this.cellBlocks(blocks);
      return `<cell>${(paragraphs.length > 0 ? paragraphs : [blankParagraph(PLAIN)]).map((item) => this.paragraph(item)).join('')}</cell>`;
    };
    const rows = table.rows.map((row, index) => {
      const cells: string[] = [];
      for (let skip = 0; skip < row.skip; skip++) cells.push(cell([]));
      const [only] = row.cells;
      // Tablonun tamamını kaplayan hücre, satırdaki tek hücre olarak yazılır.
      if (row.cells.length === 1 && only.span === columns && row.skip === 0) cells.push(cell(only.blocks));
      else {
        for (const item of row.cells) {
          cells.push(cell(item.merge === 'continue' ? [] : item.blocks));
          for (let extra = 1; extra < item.span; extra++) cells.push(cell([]));
        }
        while (cells.length < columns) cells.push(cell([]));
      }
      return `<row rowName="row${index + 1}" rowType="dataRow">${cells.join('')}</row>`;
    });
    return `<table tableName="Tablo${++this.tables}" columnCount="${columns}" columnSpans="${spans.join(',')}" border="${bordered ? 'borderCell' : 'borderNone'}">${rows.join('')}</table>`;
  }

  blocks(blocks: readonly Block[]): string {
    return blocks.map((block) => (block.kind === 'paragraph' ? this.paragraph(block) : block.rows.length > 0 ? this.inside(() => this.table(block)) : '')).join('');
  }
}

const isFilled = (blocks: readonly Block[]): boolean =>
  blocks.some((block) => block.kind === 'table' || block.inlines.some((inline) => inline.kind === 'image' || (inline.kind === 'text' && (inline.field !== undefined || inline.text.trim() !== ''))));

/** Alt bilgideki sayfa numarası, UYAP'ın kendi numarasına çevrilir. */
function splitPageNumber(blocks: readonly Block[]): { blocks: Block[]; attrs: string } {
  let attrs = '';
  const rest = blocks.flatMap((block): Block[] => {
    if (block.kind !== 'paragraph') return [block];
    const at = block.inlines.findIndex((inline) => inline.kind === 'text' && inline.field === 'page');
    if (at < 0) return [block];
    const field = block.inlines[at] as Extract<Inline, { kind: 'text' }>;
    const textOf = (inlines: readonly Inline[]) => inlines.map((inline) => (inline.kind === 'text' ? inline.text : ' ')).join('');
    const pages = block.inlines.findIndex((inline) => inline.kind === 'text' && inline.field === 'pages');
    const separator = pages > at ? textOf(block.inlines.slice(at + 1, pages)) : '';
    // Numaranın önünde yalnızca kısa bir etiket varsa ("Sayfa ") numarayla birlikte yazılır.
    const lead = textOf(block.inlines.slice(0, at));
    const label = lead.length <= 12 && !lead.includes('\t') ? lead : '';
    attrs = `pageNumber-spec="BSP32_40" pageNumber-color="${javaColor(field.style.color)}" pageNumber-fontFace="${escapeXml(field.style.missing ?? FAMILY_NAMES[field.style.family])}" pageNumber-fontSize="${Math.max(6, Math.round(field.style.size))}" pageNumber-foreStr="${escapeXml(label)}" pageNumber-pageStartNumStr=""${separator ? ` pageNumber-seperator="${escapeXml(separator)}"` : ''}`;
    const others = [...(label ? [] : block.inlines.slice(0, at)), ...block.inlines.slice(pages > at ? pages + 1 : at + 1)].filter((inline) => inline.kind !== 'tab');
    return textOf(others).trim() ? [{ ...block, inlines: others }] : [];
  });
  return { blocks: rest, attrs };
}

export async function writeUdf({ sections, images }: FlowDocument, notes: Set<string>, checkpoint: () => Promise<void>): Promise<Uint8Array> {
  if (isEmptyDocument(sections)) throw new PdfEngineError('NO_TEXT_LAYER');
  const encoded = new Map<Uint8Array, string>();
  const pictures = (await portableImages(images, notes, checkpoint)).map((image) => {
    if (!image) return null;
    const data = encoded.get(image.bytes) ?? base64(image.bytes);
    encoded.set(image.bytes, data);
    return data;
  });
  const [main] = sections as [FlowSection, ...FlowSection[]];
  const landscape = main.page.width > main.page.height;
  const page = landscape ? { width: UDF_PAGE.height, height: UDF_PAGE.width } : UDF_PAGE;
  // UYAP belgesinde tek sayfa boyutu (A4) ve tek yön vardır.
  if (sections.some((section) => Math.abs(section.page.width - page.width) > 6 || Math.abs(section.page.height - page.height) > 6)) notes.add('udfPage');
  const side = (value: number) => Math.max(20, Math.min(150, value));
  const margins = { left: side(main.margins.left), right: side(main.margins.right), top: side(main.margins.top), bottom: side(main.margins.bottom) };
  const writer = new UdfWriter(pictures, notes);

  // UDF'te belge başına tek üst ve alt bilgi vardır. Kapak bölümünde yoksa ilk bulunan bölümünki kullanılır.
  const source = sections.find((section) => isFilled(section.header) || isFilled(section.footer) || (section.first && isFilled(section.first.header))) ?? main;
  const { first } = source;
  // Yalnızca ilk sayfada basılan antet.
  const letterhead = first !== null && isFilled(first.header) && !isFilled(source.header);
  const differs = (a: readonly Block[], b: readonly Block[]) => (isFilled(a) || isFilled(b)) && JSON.stringify(a) !== JSON.stringify(b);
  if (first && ((isFilled(first.header) && !letterhead && differs(first.header, source.header)) || differs(first.footer, source.footer))) notes.add('udfFirst');
  const number = splitPageNumber(source.footer);
  // UYAP Editör (5.4.21) toplam sayfa sayısını basmıyor; yalnızca sayfanın numarası görünür.
  if (number.attrs.includes('pageNumber-seperator')) notes.add('udfPageTotal');
  const header = letterhead ? [...first.header] : isFilled(source.header) ? [...source.header] : [];
  const footer = number.attrs
    ? number.blocks.map((block): Block => (block.kind === 'paragraph' && block.inlines.length > 0 ? { ...block, align: 'left', left: 0, firstLine: 0, right: (page.width - margins.left - margins.right) / 2 + NUMBER_HALF_WIDTH } : block))
    : number.blocks;
  if (source !== main || sections.some((section) => (isFilled(section.header) || isFilled(section.footer)) && (differs(section.header, source.header) || differs(section.footer, source.footer)))) notes.add('udfHeaders');

  // Üst bilgi ile gövde arasındaki boşluk üst bilginin son satırına yazılır.
  const lastHeader = header[header.length - 1];
  if (lastHeader?.kind === 'paragraph' && letterhead) header[header.length - 1] = { ...lastHeader, after: Math.max(lastHeader.after, 12) };
  else if (lastHeader?.kind === 'paragraph') {
    const used = header.reduce((sum, block) => sum + (block.kind === 'paragraph' ? block.before + block.after + block.mark.size * 1.15 * (block.line.rule === 'auto' ? block.line.value : 1) : 0), 0);
    const space = source.margins.top - source.margins.header - used;
    if (space > 1) header[header.length - 1] = { ...lastHeader, after: lastHeader.after + Math.min(60, space) };
  }

  const elements: string[] = [];
  const from = letterhead ? ' startPage="1" stopPage="1"' : source !== main || (first && !isFilled(first.header)) ? ' startPage="2"' : ' startPage="1"';
  // Üst bilgi UYAP'ta üst kenar boşluğundan başlar ve gövdeyi aşağı iter. Basılmadığı sayfada gövde kenar
  // boşluğundan başlar: yalnız ilk sayfada basılan antette boşluk küçültülmez, yoksa diğer sayfalar yukarı kayar.
  const top = header.length > 0 && !letterhead ? Math.max(20, Math.min(margins.top, source.margins.header)) : margins.top;
  if (header.length > 0) elements.push(`<header background="-1" foreground="-16777216"${from}>${writer.inside(() => writer.blocks(header))}</header>`);
  for (const [index, section] of sections.entries()) {
    const [first] = section.blocks;
    // Üst bilgisiz ilk sayfa da asıl kenar boşluğundan başlasın.
    const lift = index === 0 && header.length > 0 && from.includes('"2"') ? margins.top - top : 0;
    const blocks = index === 0 || !first ? (lift > 0 && first?.kind === 'paragraph' ? [{ ...first, before: first.before + lift }, ...section.blocks.slice(1)] : section.blocks) : first.kind === 'paragraph' ? [{ ...first, pageBreakBefore: true }, ...section.blocks.slice(1)] : [{ ...blankParagraph({ ...PLAIN, size: 1 }), pageBreakBefore: true }, ...section.blocks];
    elements.push(writer.blocks(blocks));
    await checkpoint();
  }
  if (footer.length > 0 || number.attrs) elements.push(`<footer background="-1" foreground="-16777216" ${number.attrs}>${writer.inside(() => (footer.length > 0 ? writer.blocks(footer) : writer.paragraph(blankParagraph(PLAIN))))}</footer>`);
  // UYAP Editör, metnin sonuna hiçbir öğeye ait olmayan bir satır sonu ekler.
  writer.append('\n');

  const xml = [
    '<?xml version="1.0" encoding="UTF-8" ?>',
    '<template format_id="1.8" >',
    `<content><![CDATA[${writer.text.replaceAll(']]>', ']]]]><![CDATA[>')}]]></content>`,
    `<properties><pageFormat mediaSizeName="1" leftMargin="${format(margins.left)}" rightMargin="${format(margins.right)}" topMargin="${format(top)}" bottomMargin="${format(margins.bottom)}" paperOrientation="${landscape ? 0 : 1}" headerFOffset="20.0" footerFOffset="20.0" /></properties>`,
    '<elements resolver="hvl-default" >',
    ...elements,
    '</elements>',
    '<styles>',
    '<style name="default" description="Geçerli" family="Dialog" size="12" bold="false" italic="false" foreground="-13421773" FONT_ATTRIBUTE_KEY="javax.swing.plaf.FontUIResource[family=Dialog,name=Dialog,style=plain,size=12]" />',
    '<style name="hvl-default" family="Times New Roman" size="12" description="Gövde" />',
    '</styles>',
    '</template>',
  ].join('\n');
  return buildZip([['content.xml', xml]]);
}
