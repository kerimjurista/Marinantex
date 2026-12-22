import { Document, Font, Image, Page, StyleSheet, Text, View, pdf } from "@react-pdf/renderer";
import type {
  BlockNode,
  DocModel,
  ImageNode,
  InlineNode,
  InlineStyle,
  ParagraphNode,
  TableNode,
  UdfPagePart,
} from "./types";
import { firstTabStopPt, pxToPt } from "./units";
import { DEFAULT_FONT_SIZE_PT, PAGE_MARGINS_PT, resolvePagePart } from "./xmlBuilder";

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
  footer: { position: "absolute", bottom: 20 },
  pageNumber: { fontFamily: SANS, fontSize: 9, textAlign: "center" },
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

function Paragraph({ node }: { node: ParagraphNode }) {
  const columns = splitAtTabStop(node);
  const hanging = Math.max(0, -pxToPt(node.firstLineIndent ?? 0));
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
        textIndent: pxToPt(node.firstLineIndent ?? 0),
      }}
    >
      {runs(node.inlines)}
    </Text>
  );
}

function Table({ node }: { node: TableNode }) {
  const columnCount = Math.max(1, ...node.rows.map((row) => row.cells.reduce((sum, cell) => sum + cell.colSpan, 0)));
  const widths =
    node.columnWidths?.length === columnCount
      ? node.columnWidths
      : Array.from({ length: columnCount }, () => 1);
  const total = widths.reduce((sum, width) => sum + width, 0);
  const line = node.border === "none" ? 0 : 0.75;
  return (
    <View style={{ borderTopWidth: line, borderLeftWidth: line, borderColor: "#000", marginVertical: 4 }}>
      {node.rows.map((row, rowIndex) => {
        let column = 0;
        return (
          <View key={rowIndex} style={styles.row}>
            {row.cells.map((cell, cellIndex) => {
              const width = widths.slice(column, column + cell.colSpan).reduce((sum, value) => sum + value, 0);
              column += cell.colSpan;
              return (
                <View
                  key={cellIndex}
                  style={[
                    styles.cell,
                    {
                      width: `${(width / total) * 100}%`,
                      borderRightWidth: line,
                      borderBottomWidth: line,
                      borderColor: "#000",
                    },
                  ]}
                >
                  {cell.paragraphs.map((paragraph, index) => (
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

function Picture({ node }: { node: ImageNode }) {
  if (node.mime === "image/gif") {
    return <Text style={{ fontFamily: SERIF, fontSize: 10 }}>[GIF görseli PDF’e aktarılamadı]</Text>;
  }
  const alignItems = { left: "flex-start", justify: "flex-start", center: "center", right: "flex-end" } as const;
  return (
    <View style={{ alignItems: alignItems[node.alignment], marginVertical: 4 }}>
      {/* eslint-disable-next-line jsx-a11y/alt-text */}
      <Image
        src={`data:${node.mime};base64,${node.base64}`}
        style={{ maxWidth: "100%", maxHeight: 600, ...(node.widthPercent ? { width: `${node.widthPercent}%` } : {}) }}
      />
    </View>
  );
}

function Blocks({ blocks }: { blocks: BlockNode[] }) {
  return blocks.map((block, index) => {
    if (block.kind === "paragraph") return <Paragraph key={index} node={block} />;
    if (block.kind === "table") return <Table key={index} node={block} />;
    if (block.kind === "image") return <Picture key={index} node={block} />;
    return <View key={index} break />;
  });
}

function hasContent(part: UdfPagePart | null): part is UdfPagePart {
  return Boolean(part?.blocks.some((block) => block.kind !== "paragraph" || block.inlines.length));
}

/** Açılan dosyanın tam kenar boşlukları, yoksa editördeki hazır ayar (pt). */
function pageMargins({ page, source }: DocModel) {
  const preset = PAGE_MARGINS_PT[page?.marginPreset ?? "normal"];
  const unchanged = source && (!page || page.marginPreset === source.page.marginPreset);
  const read = (name: string) => {
    const value = Number(unchanged ? source.pageFormat[name] : undefined);
    return value >= 10 && value <= 250 ? value : preset;
  };
  return {
    paddingTop: read("topMargin"),
    paddingBottom: read("bottomMargin"),
    paddingLeft: read("leftMargin"),
    paddingRight: read("rightMargin"),
  };
}

/** Belge modelinden, tarayıcıda seçilebilir metinli bir PDF üretir. */
export function createUdfPdfDocument(docModel: DocModel, title: string, fontBase: string) {
  registerFonts(fontBase);
  const { page } = docModel;
  const margins = pageMargins(docModel);
  const header = resolvePagePart(docModel, "header");
  const footer = resolvePagePart(docModel, "footer");
  const headerFrom = Number(header?.attrs.startPage) || 1;
  const headerUntil = Number(header?.attrs.stopPage) || Infinity;
  const hasFooter = hasContent(footer) || page?.showPageNumbers;
  return (
    <Document title={title} language="tr">
      <Page size="A4" orientation={page?.orientation ?? "portrait"} style={{ ...margins, paddingBottom: Math.max(margins.paddingBottom, hasFooter ? 48 : 0) }}>
        {hasContent(header) ? (
          <View
            fixed
            style={{ marginBottom: docModel.source ? 0 : 12 }}
            render={({ pageNumber }) => (pageNumber >= headerFrom && pageNumber <= headerUntil ? <Blocks blocks={header.blocks} /> : null)}
          />
        ) : null}
        <Blocks blocks={docModel.blocks} />
        {hasFooter ? (
          <View fixed style={[styles.footer, { left: margins.paddingLeft, right: margins.paddingRight }]}>
            {hasContent(footer) ? <Blocks blocks={footer.blocks} /> : null}
            {page?.showPageNumbers ? (
              <Text
                style={styles.pageNumber}
                render={({ pageNumber, totalPages }) => `${pageNumber} / ${totalPages}`}
              />
            ) : null}
          </View>
        ) : null}
      </Page>
    </Document>
  );
}

export async function createUdfPdf(docModel: DocModel, title: string): Promise<Blob> {
  return pdf(createUdfPdfDocument(docModel, title, `${window.location.origin}/fonts`)).toBlob();
}
