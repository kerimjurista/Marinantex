import { Document, Font, Image, Page, StyleSheet, Text, View, pdf } from "@react-pdf/renderer";
import type {
  BlockNode,
  DocModel,
  ImageNode,
  InlineNode,
  InlineStyle,
  ParagraphNode,
  TableCellNode,
  TableNode,
  UdfPagePart,
} from "./types";
import { resolveImageSize } from "./imageSize";
import { firstTabStopPt, pxToPt } from "./units";
import { DEFAULT_FONT_SIZE_PT, contentWidthPt, pageMarginsPt, resolvePagePart } from "./xmlBuilder";

const FOOTER_BOTTOM_PT = 20;
const SERIF = "UdfSerif";
const SANS = "UdfSans";
/** Sekme durakları PDF'te yoktur; sekme sabit genişlikte boşlukla gösterilir. */
const TAB_SPACES = "\u00a0".repeat(8);

const registered = new Set<string>();

function registerFonts(fontBase: string) {
  if (registered.has(fontBase)) return;
  for (const [family, file] of [[SERIF, "LiberationSerif"], [SANS, "LiberationSans"]] as const) {
    Font.register({
      family,
      fonts: [
        { src: `${fontBase}/${file}-Regular.ttf` },
        { src: `${fontBase}/${file}-Bold.ttf`, fontWeight: "bold" },
        { src: `${fontBase}/${file}-Italic.ttf`, fontStyle: "italic" },
        { src: `${fontBase}/${file}-BoldItalic.ttf`, fontWeight: "bold", fontStyle: "italic" },
      ],
    });
  }
  // Kütüphane İngilizce kurallarla heceler; Türkçe sözcükler bölünmemeli.
  Font.registerHyphenationCallback((word) => [word]);
  registered.add(fontBase);
}

const styles = StyleSheet.create({
  row: { flexDirection: "row" },
  cell: { padding: 4 },
  footer: { position: "absolute", bottom: FOOTER_BOTTOM_PT },
  pageNumber: { fontFamily: SANS, fontSize: 9, textAlign: "center" },
  numberBeside: { position: "absolute", left: 0, right: 0, bottom: 0 },
});

function isSans(fontFamily: string | undefined): boolean {
  return /sans-serif|arial|helvetica|calibri|verdana|tahoma/i.test(fontFamily ?? "");
}

function runStyle(style: InlineStyle) {
  const decorations = [style.underline && "underline", style.strike && "line-through"].filter(Boolean);
  const size = style.fontSize ? pxToPt(style.fontSize) : DEFAULT_FONT_SIZE_PT;
  const shifted = style.superscript || style.subscript;
  return {
    fontFamily: isSans(style.fontFamily) ? SANS : SERIF,
    fontSize: shifted ? size * 0.65 : size,
    ...(style.bold ? { fontWeight: "bold" as const } : {}),
    ...(style.italic ? { fontStyle: "italic" as const } : {}),
    ...(decorations.length
      ? { textDecoration: decorations.join(" ") as "underline" | "line-through" | "underline line-through" }
      : {}),
    ...(style.color ? { color: style.color } : {}),
    ...(style.background ? { backgroundColor: style.background } : {}),
    ...(style.superscript ? { verticalAlign: "super" as const } : {}),
    ...(style.subscript ? { verticalAlign: "sub" as const } : {}),
  };
}

/** Metnin yaklaşık genişliği; yalnızca bir sütuna sığıp sığmadığını anlamak için. */
function estimateWidthPt(inlines: InlineNode[]): number {
  return inlines.reduce((sum, inline) => {
    if (inline.kind !== "text") return sum;
    const size = inline.style.fontSize ? pxToPt(inline.style.fontSize) : DEFAULT_FONT_SIZE_PT;
    const capitals = inline.text.replace(/[^\p{Lu}]/gu, "").length;
    return sum + (inline.text.length * 0.5 + capitals * 0.25) * size;
  }, 0);
}

/**
 * "DAVACI [sekme] : ..." gibi satırları iki sütuna böler. PDF'te sekme durağı
 * olmadığı için hizalama ancak böyle korunur.
 */
function splitAtTabStop(node: ParagraphNode): { label: InlineNode[]; rest: InlineNode[]; width: number } | null {
  const tabIndex = node.inlines.findIndex((inline) => inline.kind === "tab");
  if (tabIndex < 1 || node.alignment === "center" || node.alignment === "right") return null;
  const hanging = Math.max(0, -pxToPt(node.firstLineIndent ?? 0));
  const width = hanging || firstTabStopPt(node.tabStops) || 0;
  const label = node.inlines.slice(0, tabIndex);
  if (!width || estimateWidthPt(label) > width) return null;
  let restStart = tabIndex;
  while (node.inlines[restStart]?.kind === "tab") restStart += 1;
  return { label, rest: node.inlines.slice(restStart), width };
}

/** Madde imi, UYAP Editör'deki gibi metnin solundaki boşluğa yazılır. */
function splitAtListMarker(node: ParagraphNode): { label: InlineNode[]; rest: InlineNode[]; width: number } | null {
  const [marker, ...rest] = node.inlines;
  const hanging = -pxToPt(node.firstLineIndent ?? 0);
  if (!node.list || marker?.kind !== "text" || hanging <= 0) return null;
  const available = pxToPt(node.indentLeft ?? 0);
  const width = Math.min(Math.max(hanging, estimateWidthPt([marker])), Math.max(hanging, available));
  return { label: [marker], rest, width };
}

function Paragraph({ node }: { node: ParagraphNode }) {
  const listColumns = splitAtListMarker(node);
  const columns = listColumns ?? splitAtTabStop(node);
  const hanging = listColumns?.width ?? Math.max(0, -pxToPt(node.firstLineIndent ?? 0));
  const spacing = {
    marginTop: pxToPt(node.spaceBefore ?? 0),
    marginBottom: pxToPt(node.spaceAfter ?? 0),
  };
  // Satır yüksekliği dıştaki yazı boyutundan hesaplanır; büyük yazılı antet
  // satırları üst üste binmesin diye en büyük boyut kullanılır.
  const sizes = node.inlines.flatMap((inline) =>
    inline.kind === "text" && inline.style.fontSize ? [pxToPt(inline.style.fontSize)] : [],
  );
  const text = {
    fontFamily: SERIF,
    fontSize: sizes.length ? Math.max(...sizes) : DEFAULT_FONT_SIZE_PT,
    lineHeight: (node.lineHeight ?? 1) * 1.15,
    textAlign: node.alignment,
  };
  const runs = (inlines: InlineNode[]) =>
    inlines.length
      ? inlines.map((inline, index) =>
          inline.kind === "lineBreak" ? (
            "\n"
          ) : (
            <Text key={index} style={runStyle(inline.style)}>
              {inline.kind === "tab" ? TAB_SPACES : inline.text}
            </Text>
          ),
        )
      : " ";

  if (columns) {
    return (
      <View style={{ flexDirection: "row", marginLeft: pxToPt(node.indentLeft ?? 0) - hanging, ...spacing }}>
        <Text style={{ ...text, textAlign: "left", width: columns.width }}>{runs(columns.label)}</Text>
        <Text style={{ ...text, flex: 1 }}>{runs(columns.rest)}</Text>
      </View>
    );
  }
  return (
    <Text
      orphans={2}
      widows={2}
      style={{
        ...text,
        ...spacing,
        marginLeft: pxToPt(node.indentLeft ?? 0),
        marginRight: pxToPt(node.indentRight ?? 0),
        textIndent: pxToPt(node.firstLineIndent ?? 0),
      }}
    >
      {runs(node.inlines)}
    </Text>
  );
}

type TableSlot = { cell: TableCellNode | null; column: number; colSpan: number; continues: boolean };

/** Aşağı doğru birleşen hücrelerin kapladığı yerleri boş tutar; yoksa sonraki satırın hücreleri sola kayar. */
export function layoutTable(node: TableNode): { rows: TableSlot[][]; columnCount: number } {
  const rows: TableSlot[][] = node.rows.map(() => []);
  let columnCount = 1;
  node.rows.forEach((row, rowIndex) => {
    let column = 0;
    const skipCovered = () => {
      for (;;) {
        const covered = rows[rowIndex]?.find((slot) => slot.column === column);
        if (!covered) return;
        column += covered.colSpan;
      }
    };
    for (const cell of row.cells) {
      skipCovered();
      const last = Math.min(rows.length, rowIndex + cell.rowSpan) - 1;
      for (let index = rowIndex; index <= last; index += 1) {
        rows[index]?.push({ cell: index === rowIndex ? cell : null, column, colSpan: cell.colSpan, continues: index < last });
      }
      column += cell.colSpan;
    }
    skipCovered();
    columnCount = Math.max(columnCount, column);
  });
  for (const slots of rows) slots.sort((a, b) => a.column - b.column);
  return { rows, columnCount };
}

function Table({ node }: { node: TableNode }) {
  const { rows, columnCount } = layoutTable(node);
  const widths =
    node.columnWidths?.length === columnCount
      ? node.columnWidths
      : Array.from({ length: columnCount }, () => 1);
  const total = widths.reduce((sum, width) => sum + width, 0);
  const line = node.border === "none" ? 0 : 0.75;
  return (
    <View style={{ borderTopWidth: line, borderLeftWidth: line, borderColor: "#000", marginVertical: 4 }}>
      {rows.map((slots, rowIndex) => {
        return (
          <View key={rowIndex} style={styles.row}>
            {slots.map(({ cell, column, colSpan, continues }, cellIndex) => {
              const width = widths.slice(column, column + colSpan).reduce((sum, value) => sum + value, 0);
              return (
                <View
                  key={cellIndex}
                  style={[
                    styles.cell,
                    {
                      width: `${(width / total) * 100}%`,
                      borderRightWidth: line,
                      borderBottomWidth: continues ? 0 : line,
                      borderColor: "#000",
                    },
                  ]}
                >
                  {cell?.paragraphs.map((paragraph, index) => (
                    <Paragraph key={index} node={paragraph} />
                  ))}
                </View>
              );
            })}
          </View>
        );
      })}
    </View>
  );
}

function Picture({ node, maxWidth }: { node: ImageNode; maxWidth: number }) {
  if (node.mime === "image/gif") {
    return <Text style={{ fontFamily: SERIF, fontSize: 10 }}>[GIF görseli PDF’e aktarılamadı]</Text>;
  }
  const alignItems = { left: "flex-start", justify: "flex-start", center: "center", right: "flex-end" } as const;
  return (
    <View style={{ alignItems: alignItems[node.alignment] }}>
      {/* eslint-disable-next-line jsx-a11y/alt-text */}
      <Image
        src={`data:${node.mime};base64,${node.base64}`}
        style={{ maxWidth: "100%", maxHeight: 600, objectFit: "contain", ...resolveImageSize(node, maxWidth) }}
      />
    </View>
  );
}

function Blocks({ blocks, width }: { blocks: BlockNode[]; width: number }) {
  return blocks.map((block, index) => {
    if (block.kind === "paragraph") return <Paragraph key={index} node={block} />;
    if (block.kind === "table") return <Table key={index} node={block} />;
    if (block.kind === "image") return <Picture key={index} node={block} maxWidth={width} />;
    return <View key={index} break />;
  });
}

function hasContent(part: UdfPagePart | null): part is UdfPagePart {
  return Boolean(part?.blocks.some((block) => block.kind !== "paragraph" || block.inlines.length));
}

const PAGE_NUMBER_HEIGHT_PT = 12;

function paragraphHeightPt(node: ParagraphNode, width: number): number {
  const sizes = node.inlines.flatMap((inline) => (inline.kind === "text" && inline.style.fontSize ? [pxToPt(inline.style.fontSize)] : []));
  const available = Math.max(20, width - pxToPt((node.indentLeft ?? 0) + (node.indentRight ?? 0)));
  const lines: InlineNode[][] = [[]];
  for (const inline of node.inlines) {
    if (inline.kind === "lineBreak") lines.push([]);
    else lines[lines.length - 1]?.push(inline);
  }
  const count = lines.reduce((sum, line) => sum + Math.max(1, Math.ceil(estimateWidthPt(line) / available)), 0);
  const lineHeight = (sizes.length ? Math.max(...sizes) : DEFAULT_FONT_SIZE_PT) * (node.lineHeight ?? 1) * 1.15;
  return count * lineHeight + pxToPt((node.spaceBefore ?? 0) + (node.spaceAfter ?? 0));
}

/** Altbilgi sayfaya sabitlenir; gövdenin üstüne binmemesi için yüksekliği önceden hesaplanır. */
export function estimateBlocksHeightPt(blocks: BlockNode[], width: number): number {
  return blocks.reduce((sum, block) => {
    if (block.kind === "paragraph") return sum + paragraphHeightPt(block, width);
    if (block.kind === "image") return sum + (resolveImageSize(block, width)?.height ?? 0);
    if (block.kind === "pageBreak") return sum;
    const rows = block.rows.map((row) => {
      const cellWidth = width / Math.max(1, row.cells.length) - 8;
      return 8 + Math.max(0, ...row.cells.map((cell) => estimateBlocksHeightPt(cell.paragraphs, cellWidth)));
    });
    return sum + 8 + rows.reduce((total, height) => total + height, 0);
  }, 0);
}

/** UYAP Editör toplam sayfa sayısını yalnızca altbilgide ayraç tanımlıysa yazar ("1/2"). */
export function formatPageNumber(footerAttrs: Record<string, string>, pageNumber: number, totalPages: number): string {
  const prefix = footerAttrs["pageNumber-foreStr"] ?? "";
  const separator = footerAttrs["pageNumber-seperator"];
  return `${prefix}${pageNumber}${separator ? `${separator}${totalPages}` : ""}`;
}

/** Belge modelinden, tarayıcıda seçilebilir metinli bir PDF üretir. */
export function createUdfPdfDocument(docModel: DocModel, title: string, fontBase: string) {
  registerFonts(fontBase);
  const { page } = docModel;
  const edges = pageMarginsPt(docModel);
  const margins = {
    paddingTop: edges.top,
    paddingBottom: edges.bottom,
    paddingLeft: edges.left,
    paddingRight: edges.right,
  };
  const width = contentWidthPt(docModel);
  const header = resolvePagePart(docModel, "header");
  const footer = resolvePagePart(docModel, "footer");
  const headerFrom = Number(header?.attrs.startPage) || 1;
  const headerUntil = Number(header?.attrs.stopPage) || Infinity;
  const hasFooter = hasContent(footer) || page?.showPageNumbers;
  // Yazı numaranın soluna alınmışsa ikisi UYAP Editör'deki gibi aynı satırdadır.
  const numberBeside = hasContent(footer) && footer.blocks.every((block) => block.kind === "paragraph" && (!block.inlines.length || block.indentRight));
  const footerHeight =
    (hasContent(footer) ? estimateBlocksHeightPt(footer.blocks, width) : 0) + (page?.showPageNumbers && !numberBeside ? PAGE_NUMBER_HEIGHT_PT : 0);
  const footerSpace = hasFooter ? Math.max(48, FOOTER_BOTTOM_PT + footerHeight + 6) : 0;
  return (
    <Document title={title} language="tr">
      <Page size="A4" orientation={page?.orientation ?? "portrait"} style={{ ...margins, paddingBottom: Math.max(margins.paddingBottom, footerSpace) }}>
        {hasContent(header) ? (
          <View
            fixed
            style={{ marginBottom: docModel.source ? 0 : 12 }}
            render={({ pageNumber }) => (pageNumber >= headerFrom && pageNumber <= headerUntil ? <Blocks blocks={header.blocks} width={width} /> : null)}
          />
        ) : null}
        <Blocks blocks={docModel.blocks} width={width} />
        {hasFooter ? (
          <View fixed style={[styles.footer, { left: margins.paddingLeft, right: margins.paddingRight }]}>
            {hasContent(footer) ? <Blocks blocks={footer.blocks} width={width} /> : null}
            {page?.showPageNumbers ? (
              <Text
                style={numberBeside ? [styles.pageNumber, styles.numberBeside] : styles.pageNumber}
                render={({ pageNumber, totalPages }) => formatPageNumber(footer?.attrs ?? {}, pageNumber, totalPages)}
              />
            ) : null}
          </View>
        ) : null}
      </Page>
    </Document>
  );
}

/**
 * Kütüphane, sayfaya göre çizilen antetin yazı tiplerini kendisi yüklemez. Kalın
 * yazı yalnızca antette geçiyorsa Türkçe harfleri olmayan bir yazı tipine düşer.
 */
export async function loadHeaderFonts(docModel: DocModel, fontBase: string): Promise<void> {
  registerFonts(fontBase);
  const paragraphs = (resolvePagePart(docModel, "header")?.blocks ?? []).flatMap((block) => {
    if (block.kind === "paragraph") return [block];
    return block.kind === "table" ? block.rows.flatMap((row) => row.cells.flatMap((cell) => cell.paragraphs)) : [];
  });
  const runs = paragraphs.flatMap((paragraph) => paragraph.inlines.flatMap((inline) => (inline.kind === "lineBreak" ? [] : [inline.style])));
  await Promise.all(
    [{}, ...runs].map((style: InlineStyle) =>
      Font.load({
        fontFamily: isSans(style.fontFamily) ? SANS : SERIF,
        fontWeight: style.bold ? 700 : 400,
        fontStyle: style.italic ? "italic" : "normal",
      }),
    ),
  );
}

export async function createUdfPdf(docModel: DocModel, title: string): Promise<Blob> {
  const fontBase = `${window.location.origin}/fonts`;
  await loadHeaderFonts(docModel, fontBase);
  return pdf(createUdfPdfDocument(docModel, title, fontBase)).toBlob();
}
