import { normalizeFontFamily } from "./font-normalization";
import { hasParenthesis, listLayout, numberTypeStyle, pickListAttrs } from "./listFormat";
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
  UdfListItem,
  UdfPagePart,
} from "./types";
import { readImagePixels } from "./imageSize";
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
    if (attrs.Bulleted === "true") {
      return { marker: "• ", ...(level === 1 ? { list: { kind: "bullet", value: 1, attrs: pickListAttrs(attrs) } } : {}) };
    }
    if (attrs.Numbered !== "true") return { marker: "" };
    const counter = this.counters.get(attrs.ListId ?? "") ?? [];
    this.counters.set(attrs.ListId ?? "", counter);
    counter.length = level;
    const value = (counter[level - 1] ?? 0) + 1;
    counter[level - 1] = value;
    const marker = `${numberMarker(value, attrs.NumberType ?? "")} `;
    if (level === 1) return { marker, list: { kind: "number", value, attrs: pickListAttrs(attrs) } };
    this.warnings.add("Alt maddelerin numaraları düz metne çevrildi. Madde ekleyince kendiliğinden değişmez.");
    return { marker };
  }

  private inPagePart = false;

  /** Bir UDF paragrafı, içinde görsel varsa birden fazla bölüme ayrılır. */
  paragraph(node: XmlNode): Array<ParagraphNode | ImageNode> {
    const { attrs } = node;
    const alignment = ALIGNMENTS[toNumber(attrs.Alignment) ?? 0] ?? "left";
    const blocks: Array<ParagraphNode | ImageNode> = [];
    let inlines: InlineNode[] = [];
    let hasImage = false;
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
      if (inlines.length || !hasImage) {
        const spacing = toNumber(attrs.LineSpacing);
        const hanging = positivePx(attrs.Hanging) ?? 0;
        const first = (positivePx(attrs.FirstLineIndent) ?? 0) - hanging;
        const left = (positivePx(attrs.LeftIndent) ?? 0) + hanging;
        const layout = {
          indentLeft: left || undefined,
          indentRight: this.inPagePart ? positivePx(attrs.RightIndent) : undefined,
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

    if (!this.inPagePart && (toNumber(attrs.RightIndent) ?? 0) > 5) {
      this.warnings.add("Sağ girinti gösterilemiyor.");
    }
    if (marker) {
      addText(marker, this.inlineStyle(node, node.children[0] ?? node));
    }

    for (const run of node.children) {
      if (run.name === "image") {
        this.slice(run);
        const base64 = (run.attrs.imageData ?? "").replaceAll(/\s+/g, "");
        const mime = imageMime(base64);
        if (mime && /^[a-z0-9+/=]+$/i.test(base64)) {
          if (inlines.length) flush();
          hasImage = true;
          // Boyut yazılmamışsa UYAP Editör görselin her pikselini bir punto sayar.
          const pixels = readImagePixels({ mime, base64 });
          const widthPt = toNumber(run.attrs.width) ?? pixels?.width;
          const heightPt = toNumber(run.attrs.height) ?? pixels?.height;
          blocks.push({
            kind: "image",
            alignment,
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
    const hasText = blocks.some(
      (block) => block.kind === "paragraph" && block.inlines.some((inline) => inline.kind === "text" && inline.text.trim()),
    );
    if (hasImage && hasText) {
      this.warnings.add("Yazıyla aynı satırdaki görseller ayrı satıra alındı. Örneğin e-imza işaretlerinin yeri değişebilir.");
    }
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

    const rows = rowNodes.map((cells) => ({
      kind: "tableRow" as const,
      cells: cells.map((cell) => {
        const paragraphs = this.blocks(cell).flatMap((block) => {
          if (block.kind === "paragraph") return [block];
          if (block.kind === "table") {
            this.warnings.add("İç içe tablo düz metne çevrildi.");
            return block.rows.flatMap((inner) => inner.cells.flatMap((item) => item.paragraphs));
          }
          this.warnings.add("Tablo hücresindeki görsel gösterilemedi.");
          return [];
        });
        return {
          kind: "tableCell" as const,
          colSpan: 1,
          rowSpan: 1,
          paragraphs: paragraphs.length ? paragraphs : [this.emptyParagraph()],
        };
      }),
    }));
    // UYAP birleştirilmiş hücreyi, satırda daha az hücre yazarak gösterir.
    const columnCount = Math.max(1, ...rows.map((row) => row.cells.length));
    for (const row of rows) {
      const last = row.cells[row.cells.length - 1];
      if (last) last.colSpan += columnCount - row.cells.length;
    }
    const spans = (node.attrs.columnSpans ?? "").split(",").map(Number);
    const total = spans.reduce((sum, value) => sum + value, 0);
    const usable = spans.length === columnCount && spans.every((value) => value > 0);
    return [{
      kind: "table",
      border: /none/i.test(node.attrs.border ?? "") ? "none" : "single",
      rows,
      ...(usable
        ? { columnWidths: spans.map((value) => Math.round((value / total) * CONTENT_WIDTH_PX)) }
        : {}),
    }];
  }

  private emptyParagraph(): ParagraphNode {
    return { kind: "paragraph", alignment: "left", inlines: [], preserveEmpty: true, sourceNodeType: "paragraph" };
  }

  blocks(parent: XmlNode): BlockNode[] {
    return parent.children.flatMap((node): BlockNode[] => {
      if (node.name === "paragraph") return this.paragraph(node);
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
    this.inPagePart = true;
    const blocks = this.blocks(node);
    this.inPagePart = false;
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
