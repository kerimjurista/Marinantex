import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  FootnoteReferenceRun,
  Header,
  HeightRule,
  ImageRun,
  LevelFormat,
  Packer,
  PageBreak,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Tab,
  TabStopType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
  type ILevelsOptions,
  type IRunOptions,
} from 'docx';
import { INLINE_IMAGE_MAX_PT, resolveImageSize } from '@/apps/web/lib/editor/udf/imageSize';
import { isFootnoteBlock } from '@/apps/web/lib/editor/udf/footnote-blocks';
import { hasParenthesis, numberTypeStyle } from '@/apps/web/lib/editor/udf/listFormat';
import { hasContent } from '@/apps/web/lib/editor/udf/pageParts';
import { layoutTable } from '@/apps/web/lib/editor/udf/tableLayout';
import type { BlockNode, DocAlignment, DocModel, ImageData, InlineNode, InlineStyle, ParagraphNode, TableNode, UdfListItem } from '@/apps/web/lib/editor/udf/types';
import { PX_PER_PT, isTabStops, pxToPt } from '@/apps/web/lib/editor/udf/units';
import { contentWidthPt, pageMarginsPt, resolvePagePart } from '@/apps/web/lib/editor/udf/xmlBuilder';

const FONT = 'Times New Roman';
const FONT_SIZE_PT = 12;
const FOOTNOTE_SIZE_PT = 10;
const FOOTER_DISTANCE_PT = 20;
/** Word'ün kendi hücre payı 0,19 cm'dir. */
const CELL_PADDING_PT = 5.4;
const CELL_PADDING_VERTICAL_PT = 2.35;
const TABLE_LINE = { style: BorderStyle.SINGLE, size: 4, color: '000000' };
const NO_LINE = { style: BorderStyle.NONE, size: 0, color: 'auto' };
/** Word, tek aralığı 240 birim sayar. */
const SINGLE_LINE = 240;
/** Word ölçüleri 1/20 puntodur. */
const twips = (pt: number) => Math.round(pt * 20);
const pxTwips = (px = 0) => twips(pxToPt(px));
const A4 = { width: twips(595.28), height: twips(841.89) };

const ALIGNMENT = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
  justify: AlignmentType.JUSTIFIED,
} as const satisfies Record<DocAlignment, string>;

const NUMBER_FORMAT: Record<string, ILevelsOptions['format']> = {
  decimal: LevelFormat.DECIMAL,
  'lower-alpha': LevelFormat.LOWER_LETTER,
  'upper-alpha': LevelFormat.UPPER_LETTER,
  'lower-roman': LevelFormat.LOWER_ROMAN,
  'upper-roman': LevelFormat.UPPER_ROMAN,
};

/** XML'de yeri olmayan denetim karakterleri Word dosyasını açılmaz hâle getirir. */
const cleanText = (text: string) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '');

function runOptions(style: InlineStyle): IRunOptions {
  const font = style.fontFamily?.split(',')[0]?.replace(/["']/g, '').trim();
  return {
    ...(font ? { font } : {}),
    ...(style.fontSize ? { size: Math.round(pxToPt(style.fontSize) * 2) } : {}),
    ...(style.bold ? { bold: true } : {}),
    ...(style.italic ? { italics: true } : {}),
    ...(style.underline ? { underline: {} } : {}),
    ...(style.strike ? { strike: true } : {}),
    ...(style.subscript ? { subScript: true } : {}),
    ...(style.superscript ? { superScript: true } : {}),
    ...(style.color ? { color: style.color.slice(1) } : {}),
    ...(style.background ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill: style.background.slice(1) } } : {}),
  };
}

function imageRun(image: ImageData, maxWidth: number) {
  const size = resolveImageSize(image, maxWidth);
  if (!size) return new TextRun('[Görsel]');
  return new ImageRun({
    type: image.mime === 'image/png' ? 'png' : image.mime === 'image/gif' ? 'gif' : 'jpg',
    data: Uint8Array.from(atob(image.base64), (char) => char.charCodeAt(0)),
    transformation: { width: Math.round(size.width * PX_PER_PT), height: Math.round(size.height * PX_PER_PT) },
  });
}

function inlineRun(inline: InlineNode, maxWidth: number) {
  if (inline.kind === 'lineBreak') return new TextRun({ break: 1 });
  if (inline.kind === 'tab') return new TextRun({ ...runOptions(inline.style), children: [new Tab()] });
  if (inline.kind === 'image') return imageRun(inline, maxWidth);
  const run = new TextRun({ ...(inline.style.link ? { color: '1D4ED8', underline: {} } : {}), ...runOptions(inline.style), text: cleanText(inline.text) });
  return inline.style.link ? new ExternalHyperlink({ link: inline.style.link, children: [run] }) : run;
}

/** UDF'nin "konum:hizalama:dolgu" duraklarını Word'e çevirir. */
function tabStops(raw: string | undefined) {
  if (!isTabStops(raw)) return undefined;
  const types: Record<string, (typeof TabStopType)[keyof typeof TabStopType]> = { 1: TabStopType.RIGHT, 2: TabStopType.CENTER, 4: TabStopType.DECIMAL };
  return raw.split(',').map((stop) => {
    const [position, type] = stop.split(':');
    return { position: twips(Number(position)), type: types[type ?? ''] ?? TabStopType.LEFT };
  });
}

function paragraphBorder(border: NonNullable<ParagraphNode['border']>) {
  const line = { ...TABLE_LINE, space: 3 };
  return border === 'box' ? { top: line, bottom: line, left: line, right: line } : { [border]: line };
}

/** Word listelerinin düzey sayısı ve düzeyler arası girinti (25 punto). */
const WORD_LEVELS = 9;
const LEVEL_INDENT = 500;

class WordWriter {
  readonly numbering: Array<{ reference: string; levels: ILevelsOptions[] }> = [];
  /** Düzeylere göre açık listeler; araya alt maddeler girse de üst liste sürer. */
  private lists: Array<{ key: string; value: number; reference: string }> = [];

  /** Numarası kaldığı yerden süren maddeler aynı Word listesinde kalır. */
  private listReference(list: UdfListItem, node: ParagraphNode) {
    const indent = { left: pxTwips(node.indentLeft), hanging: pxTwips(Math.max(0, -(node.firstLineIndent ?? 0))) };
    const key = JSON.stringify([list.kind, list.attrs, indent]);
    const level = list.level ?? 1;
    const open = this.lists[level - 1];
    const continues = open?.key === key && (list.kind === 'bullet' || list.value === open.value + 1);
    // Gerçek düzey yazılır; Word'de Sekme ile alt maddeye geçilir ve dosya yeniden açılınca iç içe kalır.
    const own = Math.min(level, WORD_LEVELS) - 1;
    if (!continues) {
      const { NumberType } = list.attrs;
      this.numbering.push({
        reference: `liste-${this.numbering.length + 1}`,
        levels: Array.from({ length: WORD_LEVELS }, (_, index) => ({
          level: index,
          alignment: AlignmentType.LEFT,
          style: { paragraph: { indent: { ...indent, left: Math.max(indent.hanging, indent.left + (index - own) * LEVEL_INDENT) } } },
          ...(list.kind === 'bullet'
            ? { format: LevelFormat.BULLET, text: '•' }
            : {
                format: NUMBER_FORMAT[numberTypeStyle(NumberType)],
                text: `%${index + 1}${hasParenthesis(NumberType) ? ')' : '.'}`,
                start: index === own ? list.value : 1,
              }),
        })),
      });
    }
    const reference = continues ? open.reference : `liste-${this.numbering.length}`;
    this.lists.length = Math.min(this.lists.length, level);
    this.lists[level - 1] = { key, value: list.value, reference };
    return { reference, level: own };
  }

  /** Word'ün gerçek, sayfa altında duran dipnotları. */
  readonly footnotes: Record<number, { children: Paragraph[] }> = {};

  private inline(inline: InlineNode, maxWidth: number) {
    if (inline.kind !== 'text' || inline.footnote === undefined) return inlineRun(inline, maxWidth);
    const id = Object.keys(this.footnotes).length + 1;
    const font = runOptions({ fontFamily: inline.style.fontFamily });
    this.footnotes[id] = { children: [new Paragraph({ alignment: AlignmentType.JUSTIFIED, children: [new TextRun({ ...font, size: FOOTNOTE_SIZE_PT * 2, text: ` ${cleanText(inline.footnote)}` })] })] };
    return new FootnoteReferenceRun(id);
  }

  paragraph(node: ParagraphNode, maxWidth: number, pageBreakBefore = false): Paragraph {
    const first = pxTwips(node.firstLineIndent);
    // Listede ilk parça madde iminin yazılı hâlidir; Word onu kendisi üretir.
    const inlines = node.list ? node.inlines.slice(1) : node.inlines;
    return new Paragraph({
      pageBreakBefore,
      ...(node.keepNext ? { keepNext: true } : {}),
      ...(node.keepLines ? { keepLines: true } : {}),
      ...(node.singleLines ? { widowControl: false } : {}),
      ...(node.outline ? { outlineLevel: node.outline - 1 } : {}),
      ...(node.border ? { border: paragraphBorder(node.border) } : {}),
      ...(node.shading ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill: node.shading.slice(1) } } : {}),
      alignment: ALIGNMENT[node.alignment],
      spacing: {
        before: pxTwips(node.spaceBefore),
        after: pxTwips(node.spaceAfter),
        line: Math.round((node.lineHeight ?? 1) * SINGLE_LINE),
        lineRule: 'auto',
      },
      ...(node.list
        ? { numbering: this.listReference(node.list, node), ...(node.indentRight ? { indent: { right: pxTwips(node.indentRight), left: pxTwips(node.indentLeft), hanging: pxTwips(Math.max(0, -(node.firstLineIndent ?? 0))) } } : {}) }
        : { indent: { left: pxTwips(node.indentLeft), right: pxTwips(node.indentRight), ...(first < 0 ? { hanging: -first } : { firstLine: first }) } }),
      tabStops: tabStops(node.tabStops),
      children: inlines.map((inline) => this.inline(inline, maxWidth)),
    });
  }

  private table(node: TableNode, width: number): Table {
    const { rows, columnCount } = layoutTable(node);
    const shares = node.columnWidths?.length === columnCount ? node.columnWidths : Array.from({ length: columnCount }, () => 1);
    const total = shares.reduce((sum, share) => sum + share, 0);
    const widths = shares.map((share) => (width * share) / total);
    const line = node.border === 'none' ? NO_LINE : TABLE_LINE;
    const padding = twips(CELL_PADDING_PT);
    // Komşu hücreler çelişmesin diye bir hücrede özel çizgi varsa bütün hücrelerinki yazılır.
    const ownEdges = node.rows.some((row) => row.cells.some((cell) => cell.edges !== undefined));
    return new Table({
      layout: TableLayoutType.FIXED,
      width: { size: twips(width), type: WidthType.DXA },
      columnWidths: widths.map(twips),
      borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line },
      margins: { top: twips(CELL_PADDING_VERTICAL_PT), bottom: twips(CELL_PADDING_VERTICAL_PT), left: padding, right: padding },
      rows: rows.map(
        (slots, rowIndex) =>
          new TableRow({
            ...(node.rows[rowIndex]?.height ? { height: { value: twips(pxToPt(node.rows[rowIndex].height)), rule: HeightRule.ATLEAST } } : {}),
            // Birleşen hücrenin alttaki satırlarını kütüphane kendisi yazar.
            children: slots.flatMap(({ cell, column, colSpan, edges }) => {
              if (!cell) return [];
              const last = rows[rowIndex + cell.rowSpan - 1]?.find((slot) => slot.column === column);
              const side = (visible: boolean | undefined) => (visible ? TABLE_LINE : NO_LINE);
              const cellWidth = widths.slice(column, column + colSpan).reduce((sum, value) => sum + value, 0);
              const paragraphs = cell.paragraphs.map((paragraph) => this.paragraph(paragraph, cellWidth - 2 * CELL_PADDING_PT));
              return [
                new TableCell({
                  columnSpan: colSpan,
                  rowSpan: cell.rowSpan,
                  width: { size: twips(cellWidth), type: WidthType.DXA },
                  children: paragraphs.length ? paragraphs : [new Paragraph('')],
                  ...(!ownEdges
                    ? {}
                    : { borders: { top: side(edges.top), right: side(edges.right), bottom: side(last?.edges.bottom), left: side(edges.left) } }),
                  ...(cell.background ? { shading: { type: ShadingType.CLEAR, color: 'auto', fill: cell.background.slice(1).toUpperCase() } } : {}),
                  ...(cell.verticalAlign ? { verticalAlign: cell.verticalAlign === 'middle' ? VerticalAlign.CENTER : VerticalAlign.BOTTOM } : {}),
                }),
              ];
            }),
          }),
      ),
    });
  }

  blocks(blocks: BlockNode[], width: number): Array<Paragraph | Table> {
    const children: Array<Paragraph | Table> = [];
    let breakBefore = false;
    for (const block of blocks) {
      if (block.kind === 'pageBreak') {
        if (breakBefore) children.push(new Paragraph({ children: [new PageBreak()] }));
        breakBefore = true;
        continue;
      }
      if (block.kind === 'table') {
        // Word art arda gelen iki tabloyu birleştirir; sayfa sonu da tabloya verilemez.
        if (breakBefore || children.at(-1) instanceof Table) {
          children.push(new Paragraph({ pageBreakBefore: breakBefore, spacing: { line: 20, lineRule: 'exact' } }));
        }
        children.push(this.table(block, width));
      } else if (block.kind === 'image') {
        children.push(new Paragraph({ alignment: ALIGNMENT[block.alignment], pageBreakBefore: breakBefore, children: [imageRun(block, width)] }));
      } else {
        children.push(this.paragraph(block, Math.min(width, INLINE_IMAGE_MAX_PT), breakBefore));
      }
      breakBefore = false;
    }
    if (breakBefore || !children.length || children.at(-1) instanceof Table) children.push(new Paragraph({ pageBreakBefore: breakBefore }));
    return children;
  }
}

/** Belgeyi Word'de düzenlenebilen .docx dosyasına çevirir. */
export function createWordDocument(model: DocModel, title: string): Document {
  const writer = new WordWriter();
  const edges = pageMarginsPt(model);
  const width = contentWidthPt(model);
  const header = resolvePagePart(model, 'header');
  const footer = resolvePagePart(model, 'footer');
  const numbered = model.page?.showPageNumbers === true;

  const footerChildren = hasContent(footer) ? writer.blocks(footer.blocks, width) : [];
  if (numbered) {
    const separator = footer?.attrs['pageNumber-seperator'];
    footerChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({
            font: 'Arial',
            size: 18,
            children: [cleanText(footer?.attrs['pageNumber-foreStr'] ?? ''), PageNumber.CURRENT, ...(separator ? [cleanText(separator), PageNumber.TOTAL_PAGES] : [])],
          }),
        ],
      }),
    );
  }
  const headerPart = hasContent(header) ? new Header({ children: writer.blocks(header.blocks, width) }) : undefined;
  const footerPart = footerChildren.length ? new Footer({ children: footerChildren }) : undefined;
  const skipsFirstPage = Boolean(headerPart) && Number(header?.attrs.startPage) > 1;

  return new Document({
    title,
    creator: 'Lexlieu',
    styles: { default: { document: { run: { font: FONT, size: FONT_SIZE_PT * 2, language: { value: 'tr-TR' } } } } },
    sections: [
      {
        properties: {
          titlePage: skipsFirstPage,
          page: {
            size: { ...A4, orientation: model.page?.orientation === 'landscape' ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT },
            margin: {
              top: twips(edges.top),
              bottom: twips(edges.bottom),
              left: twips(edges.left),
              right: twips(edges.right),
              // Antet yazıyla aynı yerden başlar; Word gövdeyi antetin altına kendisi iter.
              header: twips(edges.top),
              footer: twips(FOOTER_DISTANCE_PT),
            },
          },
        },
        ...(headerPart ? { headers: { default: headerPart, ...(skipsFirstPage ? { first: new Header({ children: [new Paragraph('')] }) } : {}) } } : {}),
        ...(footerPart ? { footers: { default: footerPart, ...(skipsFirstPage ? { first: footerPart } : {}) } } : {}),
        children: writer.blocks(model.blocks.filter((block) => !isFootnoteBlock(block)), width),
      },
    ],
    numbering: { config: writer.numbering },
    footnotes: writer.footnotes,
  });
}

export async function createWordFile(model: DocModel, title: string): Promise<Blob> {
  return Packer.toBlob(createWordDocument(model, title));
}
