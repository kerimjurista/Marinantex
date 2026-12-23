import type {
  BlockNode,
  DocAlignment,
  DocModel,
  DocPage,
  DocWarning,
  ImageData,
  InlineNode,
  InlineStyle,
  PageMarginsPt,
  ParagraphNode,
  TableCellNode,
  TableNode,
  UdfListItem,
  UdfPagePart,
  UdfSource,
} from "./types";
import { resolveImageSize } from "./imageSize";
import { defaultListAttrs } from "./listFormat";
import { coveringCell, layoutTable, type CellEdges } from "./tableLayout";
import { hexToJavaColor, ptToPx, pxToPt } from "./units";

/** Eski uygulama biçiminde boş paragrafı gösteren karakter; yalnızca okurken kullanılır. */
export const EMPTY_PARAGRAPH_PLACEHOLDER = "\u200B";

/** UYAP Editör, metinde görselin yerini bu karakterle tutar. */
const IMAGE_CHARACTER = "\u00B8";

export const DEFAULT_FONT_SIZE_PT = 12;
/** Hücredeki görsel çizgilere taşmasın diye bırakılan pay. */
const CELL_PADDING_PT = 8;

const ALL_EDGE_BITS = 15;

const ALIGNMENT_CODES: Record<DocAlignment, number> = { left: 0, center: 1, right: 2, justify: 3 };

export const PAGE_MARGINS_PT: Record<DocPage["marginPreset"], number> = {
  narrow: 36,
  normal: 70.875,
  wide: 99.225,
};

function escAttr(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** XML 1.0'da yasak karakterler dosyanın hiç açılmamasına yol açar. */
function stripInvalidXmlChars(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "");
}

function fontName(fontFamily: string): string {
  return (fontFamily.split(",")[0] ?? "").replaceAll(/['"]/g, "").trim();
}

function formatNumber(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

function styleAttrs(style: InlineStyle): string {
  const attrs: string[] = [];
  if (style.fontFamily) attrs.push(`family="${escAttr(fontName(style.fontFamily))}"`);
  if (style.fontSize) attrs.push(`size="${Math.max(1, Math.round(pxToPt(style.fontSize)))}"`);
  if (style.bold) attrs.push('bold="true"');
  if (style.italic) attrs.push('italic="true"');
  if (style.underline) attrs.push('underline="true"');
  if (style.strike) attrs.push('strikethrough="true"');
  if (style.subscript) attrs.push('subscript="true"');
  if (style.superscript) attrs.push('superscript="true"');
  if (style.color) attrs.push(`foreground="${hexToJavaColor(style.color)}"`);
  if (style.background) attrs.push(`background="${hexToJavaColor(style.background)}"`);
  return attrs.map((attr) => `${attr} `).join("");
}

function paragraphAttrs(paragraph: ParagraphNode, isFirst: boolean, isLast: boolean, listId: number | null): string {
  const attrs = [`Alignment="${ALIGNMENT_CODES[paragraph.alignment]}"`];
  if (listId && paragraph.list && isFirst) {
    const { kind, attrs: listAttrs, level = 1 } = paragraph.list;
    const type = listAttrs[kind === "bullet" ? "BulletType" : "NumberType"];
    attrs.push(
      ...Object.entries({ ...defaultListAttrs(kind, false, level), ...listAttrs, ...(level > 1 && type ? { [`SecListTypeLevel${level}`]: type } : {}) }).map(([name, value]) => `${name}="${escAttr(value)}"`),
      ...(paragraph.indentRight ? [`RightIndent="${formatNumber(pxToPt(paragraph.indentRight))}"`] : []),
      `${kind === "bullet" ? "Bulleted" : "Numbered"}="true" ListLevel="${level}" ListId="${listId}"`,
      ...spacingAttrs(paragraph, isFirst, isLast),
    );
    return attrs.join(" ");
  }
  // Hanging, ilk satır dışındaki satırların girintisidir.
  const hanging = isFirst ? Math.max(0, -(paragraph.firstLineIndent ?? 0)) : 0;
  const indentLeft = Math.max(0, (paragraph.indentLeft ?? 0) - hanging);
  if (indentLeft) attrs.push(`LeftIndent="${formatNumber(pxToPt(indentLeft))}"`);
  if (paragraph.indentRight) attrs.push(`RightIndent="${formatNumber(pxToPt(paragraph.indentRight))}"`);
  if (hanging) attrs.push(`Hanging="${formatNumber(pxToPt(hanging))}"`);
  else if (paragraph.firstLineIndent && paragraph.firstLineIndent > 0 && isFirst) {
    attrs.push(`FirstLineIndent="${formatNumber(pxToPt(paragraph.firstLineIndent))}"`);
  }
  if (paragraph.tabStops) attrs.push(`TabSet="${escAttr(paragraph.tabStops)}"`);
  attrs.push(...spacingAttrs(paragraph, isFirst, isLast));
  return attrs.join(" ");
}

function spacingAttrs(paragraph: ParagraphNode, isFirst: boolean, isLast: boolean): string[] {
  const attrs: string[] = [];
  if (paragraph.spaceBefore && isFirst) {
    attrs.push(`SpaceAbove="${formatNumber(pxToPt(paragraph.spaceBefore))}"`);
  }
  if (paragraph.spaceAfter && isLast) {
    attrs.push(`SpaceBelow="${formatNumber(pxToPt(paragraph.spaceAfter))}"`);
  }
  if (paragraph.lineHeight && paragraph.lineHeight > 1) {
    attrs.push(`LineSpacing="${formatNumber(paragraph.lineHeight - 1)}"`);
  }
  return attrs;
}

function createWriter() {
  let text = "";
  let lastListId = 0;
  /** Düzeylere göre açık listeler; üst düzeye dönülünce altındakiler kapanır. */
  let openLists: Array<{ id: number; list: UdfListItem } | undefined> = [];
  let previousWasList = false;
  let brokenNumbering = false;

  /**
   * Listenin UYAP'taki kimliği. Araya paragraf girse de sayı kaldığı yerden
   * sürüyorsa aynı liste devam eder. UYAP bir kimliğin sayısını bütün
   * düzeylerde ortak tuttuğu için her alt liste kendi kimliğini alır.
   * 1'den başlamayan yeni liste tanınmadığı için düz metin kalır (null).
   */
  function listId({ list }: ParagraphNode): number | null {
    const afterList = previousWasList;
    previousWasList = Boolean(list);
    if (!list) return null;
    const level = list.level ?? 1;
    const open = openLists[level - 1];
    openLists = openLists.slice(0, level);
    const sameKind = open?.list.kind === list.kind;
    const continues =
      sameKind && (list.kind === "bullet" ? afterList : open.list.value === list.value - 1 && open.list.attrs.NumberType === list.attrs.NumberType);
    if (!continues && list.kind === "number" && list.value !== 1) {
      brokenNumbering = true;
      openLists[level - 1] = undefined;
      return null;
    }
    const id = continues ? open.id : ++lastListId;
    openLists[level - 1] = { id, list };
    return id;
  }

  /** Metni ortak alana ekler ve konumunu gösteren öznitelikleri döndürür. */
  function append(value: string): string {
    const startOffset = text.length;
    text += value;
    return `startOffset="${startOffset}" length="${value.length}"`;
  }

  function image(node: ImageData, maxWidth: number): string {
    const size = resolveImageSize(node, maxWidth);
    const sizeAttrs = size ? `width="${formatNumber(size.width)}" height="${formatNumber(size.height)}" ` : "";
    return `<image imageData="${node.base64}" ${sizeAttrs}${append(IMAGE_CHARACTER)} />`;
  }

  function line(inlines: InlineNode[], attrs: string, maxWidth: number): string {
    type Run = { image: ImageData } | { text: string; style: InlineStyle };
    const runs = inlines.flatMap((inline): Run[] => {
      if (inline.kind === "image") return [{ image: inline }];
      const text = inline.kind === "text" ? stripInvalidXmlChars(inline.text) : "\t";
      return text ? [{ text, style: inline.kind === "lineBreak" ? {} : inline.style }] : [];
    });
    // Her paragraf satır sonu karakteriyle biter ve bu karakter son parçanın uzunluğuna dahildir.
    const last = runs[runs.length - 1];
    if (last && "text" in last) last.text += "\n";
    else runs.push({ text: "\n", style: {} });
    const content = runs
      .map((run) => ("image" in run ? image(run.image, maxWidth) : `<content ${styleAttrs(run.style)}${append(run.text)} />`))
      .join("");
    return `<paragraph ${attrs}>${content}</paragraph>`;
  }

  function paragraph(node: ParagraphNode, maxWidth: number): string {
    // Biçimde satır sonu paragrafı bitirir; paragraf içi satır sonları ayrı paragraf olur.
    const id = listId(node);
    const lines: InlineNode[][] = [[]];
    // Otomatik listede numarayı UYAP kendisi yazar.
    for (const inline of id ? node.inlines.slice(1) : node.inlines) {
      if (inline.kind === "lineBreak") lines.push([]);
      else lines[lines.length - 1]?.push(inline);
    }
    return lines
      .map((inlines, index) =>
        line(inlines, paragraphAttrs(node, index === 0, index === lines.length - 1, id), maxWidth),
      )
      .join("\n");
  }

  /** UYAP birleşik hücreyi, satıra daha az hücre ve satırın kendi genişliklerini yazarak saklar; satır birleştirmesi yoktur. */
  function table(node: TableNode, index: number, maxWidth: number): string {
    const { rows: grid, columnCount } = layoutTable(node);
    const widths = node.columnWidths?.length === columnCount ? node.columnWidths : undefined;
    const spans = (widths ?? Array.from({ length: columnCount }, () => 100)).map(Math.round);
    const total = spans.reduce((sum, span) => sum + span, 0);
    const bordered = grid.some((slots) => slots.some(({ edges }) => Object.values(edges).some(Boolean)));
    const rows = grid.map((slots, rowIndex) => {
      const used = slots.reduce((sum, slot) => sum + slot.colSpan, 0);
      const missing = Array.from({ length: Math.max(0, columnCount - used) }, (_, extra) => ({ cell: null, column: used + extra, colSpan: 1, edges: undefined }));
      const all = [...slots, ...missing];
      const slotWidth = ({ column, colSpan }: { column: number; colSpan: number }) => spans.slice(column, column + colSpan).reduce((sum, span) => sum + span, 0);
      const body = all
        .map((slot) => {
          const cellWidth = (maxWidth * slotWidth(slot)) / total;
          const paragraphs = slot.cell?.paragraphs ?? [EMPTY_PARAGRAPH];
          return `<cell${cellAttrs(slot.cell ?? coveringCell(grid, rowIndex, slot.column), bordered ? slot.edges : undefined)}>${paragraphs.map((item) => paragraph(item, Math.max(10, cellWidth - CELL_PADDING_PT))).join("")}</cell>`;
        })
        .join("");
      const merged = all.length > 1 && all.length < columnCount ? ` columnSpans="${all.map(slotWidth).join(",")}"` : "";
      const height = node.rows[rowIndex]?.height;
      return `<row rowName="row${rowIndex + 1}" rowType="dataRow"${merged}${height ? ` height_min="${formatNumber(pxToPt(height))}"` : ""}>${body}</row>`;
    });
    return `<table tableName="Tablo${index}" columnCount="${columnCount}" columnSpans="${spans.join(",")}" border="${bordered ? "borderCell" : "borderNone"}">${rows.join("\n")}</table>`;
  }

  return { append, image, paragraph, table, text: () => text, hasBrokenNumbering: () => brokenNumbering };
}

const EMPTY_PARAGRAPH: ParagraphNode = {
  kind: "paragraph",
  alignment: "left",
  inlines: [],
  preserveEmpty: true,
  sourceNodeType: "tableCell",
};

const EDGE_BITS: Array<[keyof CellEdges, number]> = [["top", 1], ["right", 2], ["bottom", 4], ["left", 8]];

/** Dolgu, dikey hizalama ve görünen kenarlar. Bütün kenarları görünen hücreye kenarlık yazılmaz. */
function cellAttrs(cell: TableCellNode | null, edges: CellEdges | undefined): string {
  const attrs: string[] = [];
  if (cell?.background) attrs.push(`fillColor="${hexToJavaColor(cell.background)}"`);
  if (cell?.verticalAlign) attrs.push(`align="${cell.verticalAlign === "middle" ? "vcenter" : "bottom"}"`);
  const mask = edges ? EDGE_BITS.reduce((sum, [edge, bit]) => sum + (edges[edge] ? bit : 0), 0) : ALL_EDGE_BITS;
  if (mask === 0) attrs.push('border="borderNone"');
  else if (mask !== ALL_EDGE_BITS) attrs.push(`borderSpec="${mask}" borderWidth="1.0" borderColor="-16777216" borderStyle="borderStyle-solid"`);
  return attrs.map((attr) => ` ${attr}`).join("");
}

/** Birleştirilmiş hücreleri, sütunlar kaymayacak şekilde boş hücrelerle tamamlar. */
export function expandTable(table: TableNode): ParagraphNode[][][] {
  const grid: Array<Array<ParagraphNode[] | undefined>> = table.rows.map(() => []);
  table.rows.forEach((row, rowIndex) => {
    let column = 0;
    row.cells.forEach((cell) => {
      while (grid[rowIndex]?.[column]) column += 1;
      for (let down = 0; down < cell.rowSpan && rowIndex + down < grid.length; down += 1) {
        for (let across = 0; across < cell.colSpan; across += 1) {
          grid[rowIndex + down]![column + across] =
            down === 0 && across === 0 ? cell.paragraphs : [EMPTY_PARAGRAPH];
        }
      }
      column += cell.colSpan;
    });
  });
  const columnCount = Math.max(1, ...grid.map((row) => row.length));
  return grid.map((row) =>
    Array.from({ length: columnCount }, (_, column) => row[column] ?? [EMPTY_PARAGRAPH]),
  );
}

function rawAttrs(attrs: Record<string, string>): string {
  return Object.entries(attrs)
    .filter(([name]) => /^[A-Za-z][\w-]*$/.test(name))
    .map(([name, value]) => `${name}="${escAttr(value)}" `)
    .join("");
}

export const MARGIN_LIMITS_PT = { min: 10, max: 250 };

/** Kayıtlı sayfa ayarındaki elle verilmiş kenar boşlukları; bozuk veya eksikse yok sayılır. */
export function readPageMargins(raw: unknown): PageMarginsPt | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const { top, right, bottom, left } = raw as Record<string, unknown>;
  const valid = (value: unknown): value is number =>
    typeof value === "number" && value >= MARGIN_LIMITS_PT.min && value <= MARGIN_LIMITS_PT.max;
  return valid(top) && valid(right) && valid(bottom) && valid(left) ? { top, right, bottom, left } : undefined;
}

/** Elle verilen kenar boşlukları, yoksa açılan dosyanınkiler, o da yoksa hazır ayar (pt). */
export function pageMarginsPt({ page, source }: Pick<DocModel, "page" | "source">): PageMarginsPt {
  if (page?.margins) return page.margins;
  const preset = PAGE_MARGINS_PT[page?.marginPreset ?? "normal"];
  const unchanged = source && (!page || page.marginPreset === source.page.marginPreset);
  const read = (name: string) => {
    const value = Number(unchanged ? source.pageFormat[name] : undefined);
    return value >= MARGIN_LIMITS_PT.min && value <= MARGIN_LIMITS_PT.max ? value : preset;
  };
  return {
    top: read("topMargin"),
    bottom: read("bottomMargin"),
    left: read("leftMargin"),
    right: read("rightMargin"),
  };
}

export function contentWidthPt(docModel: DocModel): number {
  const { left, right } = pageMarginsPt(docModel);
  return (docModel.page?.orientation === "landscape" ? 841.89 : 595.28) - left - right;
}

function pageXml(page: DocPage | undefined, source: UdfSource | undefined): string {
  if (
    source &&
    Object.keys(source.pageFormat).length &&
    (!page || (!page.margins && page.marginPreset === source.page.marginPreset && page.orientation === source.page.orientation))
  ) {
    return `<pageFormat ${rawAttrs(source.pageFormat)}/>`;
  }
  const preset = PAGE_MARGINS_PT[page?.marginPreset ?? "normal"];
  const { top, right, bottom, left } = page?.margins ?? { top: preset, right: preset, bottom: preset, left: preset };
  // Java'nın PageFormat sabitleri: 1 dikey, 0 yatay.
  const orientation = page?.orientation === "landscape" ? 0 : 1;
  return `<pageFormat mediaSizeName="1" leftMargin="${formatNumber(left)}" rightMargin="${formatNumber(right)}" topMargin="${formatNumber(top)}" bottomMargin="${formatNumber(bottom)}" paperOrientation="${orientation}" headerFOffset="20.0" footerFOffset="20.0" />`;
}

const PAGE_NUMBER_ATTRS: Record<string, string> = {
  "pageNumber-spec": "BSP32_40",
  "pageNumber-color": "-16777216",
  "pageNumber-fontFace": "Arial",
  "pageNumber-fontSize": "11",
  "pageNumber-foreStr": "",
  "pageNumber-pageStartNumStr": "",
};

const PAGE_NUMBER_HALF_WIDTH_PT = 30;

/**
 * UYAP Editör sayfa numarasını altbilgi yazısının altına değil, aynı satırın
 * ortasına çizer. Üst üste binmesinler diye yazı numaranın soluna alınır.
 */
export function placeBesidePageNumber(blocks: BlockNode[], widthPt: number): BlockNode[] {
  return blocks.map((block) =>
    block.kind === "paragraph" && block.inlines.length
      ? { ...block, alignment: "left", indentRight: ptToPx(widthPt / 2 + PAGE_NUMBER_HALF_WIDTH_PT) }
      : block,
  );
}

/** Kullanıcı değiştirmediyse açılan dosyadaki biçimli antet, değiştirdiyse yeni düz metin. */
export function resolvePagePart(model: DocModel, name: "header" | "footer"): UdfPagePart | null {
  const { page, source } = model;
  const text = (name === "header" ? page?.headerText : page?.footerText) ?? "";
  const sourceText = name === "header" ? source?.page.headerText : source?.page.footerText;
  const original = source?.[name];
  const numbered = name === "footer" && page?.showPageNumbers === true;

  const kept = original && text === sourceText;
  if (!kept && !text && !numbered) return null;
  const attrs = Object.fromEntries(
    Object.entries(original?.attrs ?? {}).filter(([key]) => numbered || !key.startsWith("pageNumber-")),
  );
  const blocks: BlockNode[] = kept
    ? original.blocks
    : [{ ...EMPTY_PARAGRAPH, alignment: "center", inlines: text ? [{ kind: "text", text, style: {} }] : [] }];
  // Numarası da yazısı da dosyadan gelen altbilginin yerleşimi olduğu gibi kalır.
  const placedByAuthor = kept && attrs["pageNumber-spec"];
  return {
    attrs: numbered && !attrs["pageNumber-spec"] ? { ...attrs, ...PAGE_NUMBER_ATTRS } : attrs,
    blocks: numbered && !placedByAuthor ? placeBesidePageNumber(blocks, contentWidthPt(model)) : blocks,
  };
}

export interface UdfXmlBuildResult {
  contentXml: string;
  contentBuffer: string;
  /** Yalnızca UDF yazılırken oluşan kayıplar. */
  warnings: DocWarning[];
}

/** Belgeyi UYAP Editör'ün `template` yapısındaki content.xml metnine çevirir. */
export function buildUdfContentXml(docModel: DocModel): UdfXmlBuildResult {
  const writer = createWriter();
  const warnings: DocWarning[] = [];
  let tableIndex = 0;
  const imageMaxWidth = contentWidthPt(docModel);

  function warn(code: DocWarning["code"], message: string, path: string) {
    warnings.push({ code, message, path });
  }

  function block(node: BlockNode): string {
    if (node.kind === "paragraph") return writer.paragraph(node, imageMaxWidth);
    if (node.kind === "table") {
      tableIndex += 1;
      return writer.table(node, tableIndex, imageMaxWidth);
    }
    if (node.kind === "image") {
      return `<paragraph Alignment="${ALIGNMENT_CODES[node.alignment]}">${writer.image(node, imageMaxWidth)}<content ${writer.append("\n")} /></paragraph>`;
    }
    return `<page-break>${writer.paragraph(EMPTY_PARAGRAPH, imageMaxWidth)}</page-break>`;
  }

  function pagePart(name: "header" | "footer"): string[] {
    const part = resolvePagePart(docModel, name);
    return part
      ? [`<${name} ${rawAttrs(part.attrs)}>${part.blocks.map(block).join("\n")}</${name}>`]
      : [];
  }

  // Metin konumları yazma sırasına bağlıdır: antet, gövde, alt bilgi.
  const elements = [...pagePart("header"), ...docModel.blocks.map(block), ...pagePart("footer")];
  // UYAP Editör, metnin sonuna hiçbir öğeye ait olmayan bir satır sonu ekler.
  writer.append("\n");
  const { page, source } = docModel;
  if (page?.orientation === "landscape" && source?.page.orientation !== "landscape") {
    warn("PAGE_ORIENTATION", "Yatay sayfa yönünü UYAP Editör'de kontrol edin.", "page");
  }

  if (writer.hasBrokenNumbering()) {
    warn("LIST_AS_TEXT", "1'den başlamayan bir listenin numaraları düz metin olarak yazıldı.", "list");
  }

  const text = writer.text();
  const contentXml = [
    '<?xml version="1.0" encoding="UTF-8" ?>',
    '<template format_id="1.8" >',
    `<content><![CDATA[${text.replaceAll("]]>", "]]]]><![CDATA[>")}]]></content>`,
    `<properties>${pageXml(page, source)}</properties>`,
    '<elements resolver="hvl-default" >',
    ...elements,
    "</elements>",
    "<styles>",
    `<style name="default" description="Geçerli" family="Dialog" size="12" bold="false" italic="false" foreground="-13421773" FONT_ATTRIBUTE_KEY="javax.swing.plaf.FontUIResource[family=Dialog,name=Dialog,style=plain,size=12]" />`,
    `<style name="hvl-default" family="Times New Roman" size="${DEFAULT_FONT_SIZE_PT}" description="Gövde" />`,
    "</styles>",
    "</template>",
  ].join("\n");

  return { contentXml, contentBuffer: text, warnings };
}
