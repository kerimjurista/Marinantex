import { normalizeFontFamily } from "./font-normalization";
import { hasParenthesis, levelNumberType, listLayout, numberTypeStyle, pickListAttrs } from "./listFormat";
import { listNumber } from "./mapEditorToDocModel";
import type {
  BlockNode,
  DocAlignment,
  DocModel,
  DocPage,
  ImageNode,
  InlineNode,
  InlineStyle,
  ParagraphNode,
  TableCellNode,
  TableRowNode,
  UdfListItem,
  UdfPagePart,
} from "./types";
import { readImagePixels } from "./imageSize";
import { ALL_EDGES, readEdges } from "./tableLayout";
import { isTabStops, javaColorToHex, ptToPx } from "./units";
import { DEFAULT_FONT_SIZE_PT } from "./xmlBuilder";
import { childrenByName, firstChild, type XmlNode } from "./xmlParser";

const ALIGNMENTS: DocAlignment[] = ["left", "center", "right", "justify"];
/** A4 sayfada 2,5 cm kenar boşluğuyla kalan yazı alanı. */
const CONTENT_WIDTH_PX = 604;

function toNumber(raw: string | undefined): number | undefined {
  if (!raw?.trim()) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

function positivePx(raw: string | undefined): number | undefined {
  const value = toNumber(raw);
  return value && value > 0 ? ptToPx(value) : undefined;
}

function imageMime(base64: string): ImageNode["mime"] | null {
  if (base64.startsWith("iVBOR")) return "image/png";
  if (base64.startsWith("/9j/")) return "image/jpeg";
  if (base64.startsWith("R0lG")) return "image/gif";
  return null;
}

function numberMarker(value: number, numberType: string): string {
  return listNumber(value, numberTypeStyle(numberType)) + (hasParenthesis(numberType) ? ")" : ".");
}

/** UYAP'ın kenar numaraları: 1 üst, 2 sağ, 4 alt, 8 sol. Tablonun kenarlığı geçerliyse `undefined`. */
function cellEdges(attrs: Record<string, string>): string | undefined {
  if (/none/i.test(attrs.border ?? "")) return "";
  const mask = toNumber(attrs.borderSpec);
  if (mask === undefined || mask < 0 || mask > 15) return undefined;
  return [...ALL_EDGES].filter((_, bit) => mask & (1 << bit)).join("");
}

/**
 * UYAP birleştirilmiş hücreyi satıra daha az hücre yazarak gösterir; o satırın
 * kendi genişlikleri olabilir. Bütün satırların sınırları ortak sütunlara çevrilir.
 */
function tableGrid(table: XmlNode, rows: XmlNode[], cells: XmlNode[][]): { widths?: number[]; colSpans: number[][] } {
  const read = (raw: string | undefined, count: number): number[] | null => {
    const widths = (raw ?? "").split(",").map(Number);
    return widths.length === count && widths.every((width) => width > 0) ? widths : null;
  };
  const columnCount = Math.max(1, ...cells.map((row) => row.length));
  const main = read(table.attrs.columnSpans, columnCount);
  const own = rows.map((row, index) => read(row.attrs.columnSpans, cells[index]?.length ?? 0));
  if (!own.some(Boolean)) {
    return {
      ...(main ? { widths: toPx(main) } : {}),
      colSpans: cells.map((row) => row.map((_, index) => (index === row.length - 1 ? columnCount - row.length + 1 : 1))),
    };
  }
  const shares = cells.map((row, index) => own[index] ?? (row.length === columnCount ? main : null) ?? row.map(() => 1));
  const ends = shares.map((widths) => {
    const total = widths.reduce((sum, width) => sum + width, 0);
    let sum = 0;
    return widths.map((width) => (sum += width) / total);
  });
  // Yüzde birden yakın sınırlar aynı sütun çizgisidir.
  const lines = ends.flat().sort((a, b) => a - b).filter((line, index, all) => index === 0 || line - (all[index - 1] ?? 0) > 0.01);
  const lineAt = (end: number) => lines.reduce((best, line, index) => (Math.abs(line - end) < Math.abs((lines[best] ?? 0) - end) ? index : best), 0);
  return {
    widths: toPx(lines.map((line, index) => line - (lines[index - 1] ?? 0))),
    colSpans: ends.map((row) => row.map((end, index) => Math.max(1, lineAt(end) - (index ? lineAt(row[index - 1] ?? 0) : -1)))),
  };
}

function toPx(widths: number[]): number[] {
  const total = widths.reduce((sum, width) => sum + width, 0);
  return widths.map((width) => Math.round((width / total) * CONTENT_WIDTH_PX));
}

/** Alt alta birleşen hücre UYAP'ta, arasındaki çizgi kaldırılmış boş hücrelerdir; editörde yine tek hücre olur. */
function joinSplitCells(rows: TableRowNode[]) {
  const open = new Map<number, TableCellNode>();
  for (const row of rows) {
    let column = 0;
    row.cells = row.cells.filter((cell) => {
      const start = column;
      column += cell.colSpan;
      const above = open.get(start);
      const empty = cell.paragraphs.every((paragraph) => !paragraph.inlines.length);
      const joins = above && empty && above.colSpan === cell.colSpan && above.background === cell.background && above.edges?.includes("l") && above.edges.includes("r") && !above.edges.includes("b") && cell.edges?.includes("l") && cell.edges.includes("r") && !cell.edges.includes("t");
      if (!joins) {
        for (let index = start; index < column; index += 1) open.delete(index);
        open.set(start, cell);
        return true;
      }
      above.rowSpan += 1;
      if (cell.edges?.includes("b")) above.edges += "b";
      return false;
    });
  }
  for (const cell of rows.flatMap((row) => row.cells)) if (cell.rowSpan > 1 && readEdges(cell.edges) === ALL_EDGES) delete cell.edges;
}

class TemplateReader {
  readonly warnings = new Set<string>();
  private readonly styles = new Map<string, Record<string, string>>();
  private readonly covered: Array<[number, number]> = [];
  private readonly counters = new Map<string, number[]>();
  private defaultStyle: string;

  constructor(
    private readonly text: string,
    styles: XmlNode | null,
    elements: XmlNode,
  ) {
    for (const style of styles ? childrenByName(styles, "style") : []) {
      this.styles.set(style.attrs.name ?? "", style.attrs);
    }
    this.defaultStyle = elements.attrs.resolver ?? "hvl-default";
  }

  /** Stiller, `resolver` ile başka bir stili temel alabilir. */
  private resolveStyle(name: string | undefined, depth = 0): Record<string, string> {
    const style = this.styles.get(name ?? "");
    if (!style || depth > 8) return {};
    return { ...this.resolveStyle(style.resolver, depth + 1), ...style };
  }

  private inlineStyle(paragraph: XmlNode, run: XmlNode): InlineStyle {
    const resolver = run.attrs.resolver ?? paragraph.attrs.resolver ?? this.defaultStyle;
    const attrs: Record<string, string | undefined> = {
      ...this.resolveStyle(resolver),
      ...paragraph.attrs,
      ...run.attrs,
    };
    const style: InlineStyle = {
      fontSize: ptToPx(toNumber(attrs.size) || DEFAULT_FONT_SIZE_PT),
    };
    const font = normalizeFontFamily(attrs.family);
    style.fontFamily = font.normalized;
    if (font.reason === "unsupported-family" && attrs.family !== "Dialog" && attrs.family !== "Editor") {
      this.warnings.add(`"${attrs.family}" yazı tipi yerine Times New Roman kullanıldı.`);
    }
    if (attrs.bold === "true") style.bold = true;
    if (attrs.italic === "true") style.italic = true;
    if (attrs.underline === "true") style.underline = true;
    if (attrs.strikethrough === "true") style.strike = true;
    if (attrs.subscript === "true") style.subscript = true;
    if (attrs.superscript === "true") style.superscript = true;
    // Stil tablosundaki renk varsayılan arayüz rengidir; yalnızca metne verilen renk taşınır.
    const color = javaColorToHex(run.attrs.foreground ?? paragraph.attrs.foreground);
    if (color && color !== "#000000") style.color = color;
    const background = javaColorToHex(run.attrs.background);
    if (background && background !== "#ffffff") style.background = background;
    return style;
  }

  private slice(node: XmlNode): string {
    const start = toNumber(node.attrs.startOffset);
    const length = toNumber(node.attrs.length);
    if (start === undefined || length === undefined || start < 0 || length < 0) {
      this.warnings.add("Bazı bölümlerin konumu okunamadı, metni kontrol edin.");
      return "";
    }
    if (start + length > this.text.length) {
      this.warnings.add("Bazı bölümler belgenin sınırını aşıyor, metni kontrol edin.");
    }
    this.covered.push([start, start + length]);
    return this.text.slice(start, start + length);
  }

  private listMarker(paragraph: XmlNode): { marker: string; list?: UdfListItem } {
    const { attrs } = paragraph;
    const level = Math.max(1, toNumber(attrs.ListLevel) ?? 1);
    const nested = level > 1 ? { level } : {};
    if (attrs.Bulleted === "true") {
      return { marker: "• ", list: { kind: "bullet", value: 1, attrs: pickListAttrs(attrs), ...nested } };
    }
    if (attrs.Numbered !== "true") return { marker: "" };
    const counter = this.counters.get(attrs.ListId ?? "") ?? [];
    this.counters.set(attrs.ListId ?? "", counter);
    counter.length = level;
    const value = (counter[level - 1] ?? 0) + 1;
    counter[level - 1] = value;
    const NumberType = levelNumberType(attrs, level);
    return {
      marker: `${numberMarker(value, NumberType)} `,
      list: { kind: "number", value, attrs: pickListAttrs(level > 1 ? { ...attrs, NumberType } : attrs), ...nested },
    };
  }

  /** Yalnız görsel olan paragraf görsel bölümü olur; yazının yanındaki ve hücredeki görsel satırda kalır. */
  paragraph(node: XmlNode, inCell = false): Array<ParagraphNode | ImageNode> {
    const { attrs } = node;
    const alignment = ALIGNMENTS[toNumber(attrs.Alignment) ?? 0] ?? "left";
    const blocks: Array<ParagraphNode | ImageNode> = [];
    let inlines: InlineNode[] = [];
    const { marker, list } = this.listMarker(node);
    let pendingList = list;

    const addText = (value: string, style: InlineStyle) => {
      for (const part of value.split(/([\t\n])/)) {
        if (part === "\t") inlines.push({ kind: "tab", style });
        else if (part === "\n") inlines.push({ kind: "lineBreak" });
        else if (part) inlines.push({ kind: "text", text: part, style });
      }
    };
    const flush = () => {
      if (inlines[inlines.length - 1]?.kind === "lineBreak") inlines.pop();
      const images = inlines.filter((inline) => inline.kind === "image");
      const onlyImages = images.length > 0 && inlines.every((inline) => inline.kind === "image" || (inline.kind === "text" && !inline.text.trim()));
      if (onlyImages && !inCell) {
        blocks.push(...images.map((image) => ({ ...image, alignment })));
      } else {
        const spacing = toNumber(attrs.LineSpacing);
        const hanging = positivePx(attrs.Hanging) ?? 0;
        const first = (positivePx(attrs.FirstLineIndent) ?? 0) - hanging;
        const left = (positivePx(attrs.LeftIndent) ?? 0) + hanging;
        const layout = {
          indentLeft: left || undefined,
          indentRight: positivePx(attrs.RightIndent),
          firstLineIndent: Math.round(first * 100) / 100 || undefined,
          ...(marker ? listLayout(pickListAttrs(attrs)) : {}),
          tabStops: isTabStops(attrs.TabSet) ? attrs.TabSet : undefined,
          spaceBefore: positivePx(attrs.SpaceAbove),
          spaceAfter: positivePx(attrs.SpaceBelow),
          lineHeight: spacing && spacing > 0 ? Math.round((1 + spacing) * 100) / 100 : undefined,
          list: pendingList,
        };
        pendingList = undefined;
        blocks.push({
          kind: "paragraph",
          alignment,
          inlines,
          preserveEmpty: inlines.length === 0,
          sourceNodeType: "paragraph",
          ...Object.fromEntries(Object.entries(layout).filter(([, value]) => value !== undefined)),
        });
      }
      inlines = [];
    };

    if (marker) {
      addText(marker, this.inlineStyle(node, node.children[0] ?? node));
    }

    for (const run of node.children) {
      if (run.name === "image") {
        this.slice(run);
        const base64 = (run.attrs.imageData ?? "").replaceAll(/\s+/g, "");
        const mime = imageMime(base64);
        if (mime && /^[a-z0-9+/=]+$/i.test(base64)) {
          // Boyut yazılmamışsa UYAP Editör görselin her pikselini bir punto sayar.
          const pixels = readImagePixels({ mime, base64 });
          const widthPt = toNumber(run.attrs.width) ?? pixels?.width;
          const heightPt = toNumber(run.attrs.height) ?? pixels?.height;
          inlines.push({
            kind: "image",
            mime,
            base64,
            ...(widthPt && heightPt ? { widthPt, heightPt } : {}),
          });
        } else {
          this.warnings.add("Bir görsel okunamadı.");
        }
        continue;
      }
      if (run.attrs.startOffset === undefined) {
        this.warnings.add(`Desteklenmeyen bir öğe gösterilemedi (${run.name}).`);
        continue;
      }
      // field, tab ve space öğeleri de metindeki yerlerini gösterir.
      addText(this.slice(run), this.inlineStyle(node, run));
    }
    flush();
    return blocks;
  }

  table(node: XmlNode): BlockNode[] {
    const rowNodes = childrenByName(node, "row").map((row) => childrenByName(row, "cell"));
    // UYAP'ta sık görülen, başka bir tabloyu saran tek hücreli tablo kaldırılır.
    const onlyCell = rowNodes.length === 1 && rowNodes[0]?.length === 1 ? rowNodes[0][0] : undefined;
    if (onlyCell && firstChild(onlyCell, "table")) {
      this.warnings.add("İç içe tablonun dış çerçevesi kaldırıldı, içindeki tablo korundu.");
      return this.blocks(onlyCell);
    }

    const rowElements = childrenByName(node, "row");
    const grid = tableGrid(node, rowElements, rowNodes);
    const tableBorder = node.attrs.border ?? "";
    const rows = rowNodes.map((cells, rowIndex): TableRowNode => {
      const height = positivePx(rowElements[rowIndex]?.attrs.height_min) ?? positivePx(rowElements[rowIndex]?.attrs.height);
      return {
        kind: "tableRow",
        ...(height ? { height: Math.round(height) } : {}),
        cells: cells.map((cell, cellIndex): TableCellNode => {
          const paragraphs = this.blocks(cell, true).flatMap((block) => {
            if (block.kind === "paragraph") return [block];
            if (block.kind === "table") {
              this.warnings.add("İç içe tablo düz metne çevrildi.");
              return block.rows.flatMap((inner) => inner.cells.flatMap((item) => item.paragraphs));
            }
            return [];
          });
          const background = javaColorToHex(cell.attrs.fillColor);
          const outer = /outer/i.test(tableBorder)
            ? [rowIndex === 0 && "t", cellIndex === cells.length - 1 && "r", rowIndex === rowNodes.length - 1 && "b", cellIndex === 0 && "l"].filter(Boolean).join("")
            : undefined;
          const edges = cellEdges(cell.attrs) ?? outer;
          return {
            kind: "tableCell",
            colSpan: grid.colSpans[rowIndex]?.[cellIndex] ?? 1,
            rowSpan: 1,
            paragraphs: paragraphs.length ? paragraphs : [this.emptyParagraph()],
            ...(background && background !== "#ffffff" ? { background } : {}),
            ...(cell.attrs.align === "vcenter" ? { verticalAlign: "middle" as const } : cell.attrs.align === "bottom" ? { verticalAlign: "bottom" as const } : {}),
            ...(edges === undefined ? {} : { edges }),
          };
        }),
      };
    });
    joinSplitCells(rows);
    return [{
      kind: "table",
      border: /none/i.test(tableBorder) ? "none" : "single",
      rows,
      ...(grid.widths ? { columnWidths: grid.widths } : {}),
    }];
  }

  private emptyParagraph(): ParagraphNode {
    return { kind: "paragraph", alignment: "left", inlines: [], preserveEmpty: true, sourceNodeType: "paragraph" };
  }

  blocks(parent: XmlNode, inCell = false): BlockNode[] {
    return parent.children.flatMap((node): BlockNode[] => {
      if (node.name === "paragraph") return this.paragraph(node, inCell);
      if (node.name === "table") return node.children.length ? this.table(node) : [];
      if (node.name === "header" || node.name === "footer") return [];
      if (node.name === "page-break") {
        const inner = this.blocks(node);
        // Sayfa sonunun içindeki boş paragraf biçimin gereğidir, belgede satır değildir.
        const onlyEmpty = inner.length === 1 && inner[0]?.kind === "paragraph" && !inner[0].inlines.length;
        return [{ kind: "pageBreak" }, ...(onlyEmpty ? [] : inner)];
      }
      if (node.attrs.startOffset !== undefined) {
        return this.paragraph({ ...node, name: "paragraph", attrs: {}, children: [node] });
      }
      this.warnings.add(`Desteklenmeyen bir bölüm düz metin olarak gösterildi (${node.name}).`);
      return this.blocks(node);
    });
  }

  pagePart(elements: XmlNode, name: "header" | "footer"): UdfPagePart | undefined {
    const node = firstChild(elements, name);
    if (!node) return undefined;
    const blocks = this.blocks(node);
    return { attrs: node.attrs, blocks };
  }

  /** Hiçbir öğenin göstermediği metin sessizce kaybolmasın. */
  checkCoverage() {
    let cursor = 0;
    let missing = "";
    for (const [start, end] of [...this.covered].sort((a, b) => a[0] - b[0])) {
      if (start > cursor) missing += this.text.slice(cursor, start);
      cursor = Math.max(cursor, end);
    }
    missing += this.text.slice(cursor);
    if (missing.replaceAll("\u200B", "").trim()) {
      this.warnings.add("Belgedeki bazı metinler gösterilemedi. Aslını UYAP Editör'de kontrol edin.");
    }
  }
}

export function plainText(part: UdfPagePart | undefined): string {
  return (part?.blocks ?? [])
    .flatMap((block) => {
      if (block.kind === "paragraph") return [block];
      return block.kind === "table" ? block.rows.flatMap((row) => row.cells.flatMap((cell) => cell.paragraphs)) : [];
    })
    .map((block) => block.inlines.map((inline) => (inline.kind === "text" ? inline.text : " ")).join("").trim())
    .filter(Boolean)
    .join(" ");
}

function readPage(format: Record<string, string>): Pick<DocPage, "orientation" | "marginPreset"> {
  const left = toNumber(format.leftMargin) ?? 70.875;
  return {
    orientation: (format.paperOrientation ?? "1") === "1" ? "portrait" : "landscape",
    marginPreset: left < 53 ? "narrow" : left > 85 ? "wide" : "normal",
  };
}

/** UYAP Editör'ün `template` kökünü belge modeline çevirir. */
export function readUyapTemplate(template: XmlNode): {
  docModel: DocModel;
  parserWarnings: string[];
} {
  const content = firstChild(template, "content");
  const elements = firstChild(template, "elements");
  if (!content || !elements) {
    throw new Error("UDF dosyasının metin veya biçim bölümü eksik.");
  }
  const reader = new TemplateReader(
    content.cdata ?? content.textContent,
    firstChild(template, "styles"),
    elements,
  );
  const header = reader.pagePart(elements, "header");
  const footer = reader.pagePart(elements, "footer");
  const blocks = reader.blocks(elements);
  reader.checkCoverage();

  const properties = firstChild(template, "properties");
  const pageFormat = (properties && firstChild(properties, "pageFormat")?.attrs) ?? {};
  const page: DocPage = {
    ...readPage(pageFormat),
    headerText: plainText(header),
    footerText: plainText(footer),
    showPageNumbers: Boolean(footer?.attrs["pageNumber-spec"]),
  };

  return {
    docModel: {
      schemaVersion: 1,
      blocks: blocks.length
        ? blocks
        : [{ kind: "paragraph", alignment: "left", inlines: [], preserveEmpty: true, sourceNodeType: "paragraph" }],
      warnings: [],
      page,
      source: { pageFormat, page, ...(header ? { header } : {}), ...(footer ? { footer } : {}) },
    },
    parserWarnings: [...reader.warnings],
  };
}
