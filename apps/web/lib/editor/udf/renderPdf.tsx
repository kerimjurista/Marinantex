import { Fragment, type ReactNode } from "react";
import { Document, Font, Image, Link, Page, StyleSheet, Text, View, pdf } from "@react-pdf/renderer";
import type {
  BlockNode,
  DocModel,
  ImageInline,
  ImageNode,
  InlineNode,
  InlineStyle,
  ParagraphNode,
  TableCellNode,
  TableNode,
} from "./types";
import { INLINE_IMAGE_MAX_PT, resolveImageSize } from "./imageSize";
import { formatPageNumber, hasContent } from "./pageParts";
import { SHARED_FONTS } from "./shared-fonts";
import { coveringCell, layoutTable } from "./tableLayout";
import { firstTabStopPt, pxToPt } from "./units";
import { DEFAULT_FONT_SIZE_PT, contentWidthPt, pageMarginsPt, resolvePagePart } from "./xmlBuilder";

const FOOTER_BOTTOM_PT = 20;
const SERIF = "UdfSerif";
const SANS = "UdfSans";
const MONO = "UdfMono";
/** Belgedeki yazı tipi adının PDF'e gömülen karşılığı. */
const PDF_FAMILIES = new Map(
  SHARED_FONTS.map(({ name, file }) => [name.toLowerCase(), { "Times New Roman": SERIF, Arial: SANS, "Courier New": MONO }[name] ?? `Udf${file}`]),
);
/** Liberation yazı tiplerinde olmayan ₺, ☐, ✓ gibi işaretler. */
const SYMBOLS = "UdfSymbols";
/** Sekme durakları PDF'te yoktur; sekme sabit genişlikte boşlukla gösterilir. */
const TAB_SPACES = "\u00a0".repeat(8);

export { formatPageNumber, layoutTable };

const registered = new Set<string>();

function registerFonts(fontBase: string) {
  if (registered.has(fontBase)) return;
  for (const { name, file } of SHARED_FONTS) {
    Font.register({
      family: PDF_FAMILIES.get(name.toLowerCase()) ?? SERIF,
      fonts: [
        { src: `${fontBase}/${file}-Regular.ttf` },
        { src: `${fontBase}/${file}-Bold.ttf`, fontWeight: "bold" },
        { src: `${fontBase}/${file}-Italic.ttf`, fontStyle: "italic" },
        { src: `${fontBase}/${file}-BoldItalic.ttf`, fontWeight: "bold", fontStyle: "italic" },
      ],
    });
  }
  Font.register({
    family: SYMBOLS,
    fonts: (["normal", "italic"] as const).flatMap((fontStyle) => [
      { src: `${fontBase}/LexlieuSymbols-Regular.ttf`, fontStyle },
      { src: `${fontBase}/LexlieuSymbols-Bold.ttf`, fontStyle, fontWeight: "bold" as const },
    ]),
  });
  // Kütüphane İngilizce kurallarla heceler; Türkçe sözcükler bölünmemeli. Art arda
  // gelen boşlukları sözcük sanıp satır sonuna tire koymasın diye tek tek verilir.
  Font.registerHyphenationCallback((word) => (word.trim() ? [word] : [...word]));
  registered.add(fontBase);
}

const styles = StyleSheet.create({
  row: { flexDirection: "row" },
  cell: { paddingVertical: 2.35, paddingHorizontal: 5.4 },
  footer: { position: "absolute", bottom: FOOTER_BOTTOM_PT },
  pageNumber: { fontFamily: SANS, fontSize: 9, textAlign: "center" },
  numberBeside: { position: "absolute", left: 0, right: 0, bottom: 0 },
});

/** Yazı tipinin PDF'teki karşılığı; listede olmayanlar tırnaklı veya tırnaksız benzerine düşer. */
function pdfFamily(fontFamily = ""): string {
  const name = fontFamily.split(",")[0]?.replaceAll(/["']/g, "").trim().toLowerCase() ?? "";
  const own = PDF_FAMILIES.get(name);
  if (own) return own;
  if (/monospace|courier|consolas/i.test(fontFamily)) return MONO;
  return /sans-serif|arial|helvetica|verdana|tahoma/i.test(fontFamily) ? SANS : SERIF;
}

const LINK_COLOR = "#1d4ed8";

function runStyle(style: InlineStyle) {
  const decorations = [(style.underline || style.link) && "underline", style.strike && "line-through"].filter(Boolean);
  const size = style.fontSize ? pxToPt(style.fontSize) : DEFAULT_FONT_SIZE_PT;
  const shifted = style.superscript || style.subscript;
  return {
    fontFamily: [pdfFamily(style.fontFamily), SYMBOLS],
    fontSize: shifted ? size * 0.65 : size,
    ...(style.bold ? { fontWeight: "bold" as const } : {}),
    ...(style.italic ? { fontStyle: "italic" as const } : {}),
    ...(decorations.length
      ? { textDecoration: decorations.join(" ") as "underline" | "line-through" | "underline line-through" }
      : {}),
    ...(style.color || style.link ? { color: style.color ?? LINK_COLOR } : {}),
    ...(style.background ? { backgroundColor: style.background } : {}),
    ...(style.superscript ? { verticalAlign: "super" as const } : {}),
    ...(style.subscript ? { verticalAlign: "sub" as const } : {}),
  };
}

/** Kütüphanenin satırı hiç bölmediği değer; biçimi ortasında değişen sözcük tireyle ayrılmaz. */
const NEVER_BREAK_WORDS = { hyphenationPenalty: 10_000 };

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

/**
 * Kütüphane satır başındaki boşlukları atar; boşlukla ortalanmış başlıklar sola
 * kayar. Bölünmez boşluk atılmaz, sondaki normal boşluk satırın bölünmesine izin verir.
 */
export function keepLeadingSpaces(inlines: InlineNode[]): InlineNode[] {
  let atLineStart = true;
  return inlines.map((inline) => {
    if (inline.kind !== "text") {
      atLineStart = inline.kind === "lineBreak";
      return inline;
    }
    const spaces = atLineStart ? (/^ +/.exec(inline.text)?.[0].length ?? 0) : 0;
    atLineStart = atLineStart && spaces === inline.text.length;
    if (!spaces) return inline;
    return { ...inline, text: `${"\u00a0".repeat(Math.max(1, spaces - 1))}${spaces > 1 ? " " : ""}${inline.text.slice(spaces)}` };
  });
}

function InlinePicture({ image }: { image: ImageInline }) {
  const size = resolveImageSize(image, INLINE_IMAGE_MAX_PT);
  if (!size || image.mime === "image/gif") return <Text>[Görsel]</Text>;
  // eslint-disable-next-line jsx-a11y/alt-text
  return <Image src={`data:${image.mime};base64,${image.base64}`} style={{ ...size }} />;
}

/** Sonraki paragrafın en az iki satırı. */
const KEEP_NEXT_PT = 36;
/** Kütüphane bölünmesi yasak ve sayfaya sığmayan öğeyi keser; bu boydan uzunu her zaman bölünebilir. */
const KEEP_MAX_PT = 500;

function Paragraph({ node, unsplit = false }: { node: ParagraphNode; unsplit?: boolean }) {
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
    fontFamily: [SERIF, SYMBOLS],
    fontSize: sizes.length ? Math.max(...sizes) : DEFAULT_FONT_SIZE_PT,
    // Sabit satır yüksekliği verilirse görsel alttaki satırın üstüne biner.
    ...(node.inlines.some((inline) => inline.kind === "image") ? {} : { lineHeight: (node.lineHeight ?? 1) * 1.15 }),
    textAlign: node.alignment,
  };
  // Kütüphane ilk satır girintisini paragraftan değil ilk yazı parçasından okur.
  const indent = columns ? undefined : { textIndent: pxToPt(node.firstLineIndent ?? 0) };
  const runs = (inlines: InlineNode[]) =>
    inlines.length
      ? keepLeadingSpaces(inlines).map((inline, index) =>
          inline.kind === "lineBreak" ? (
            "\n"
          ) : inline.kind === "image" ? (
            <Fragment key={index}>
              {/* Satır, görselin iki yanından bölünebilsin. */}
              <Text style={{ fontSize: 0.1 }}> </Text>
              <InlinePicture image={inline} />
              <Text style={{ fontSize: 0.1 }}> </Text>
            </Fragment>
          ) : inline.kind === "text" && inline.style.link ? (
            <Link key={index} src={inline.style.link} style={{ ...runStyle(inline.style), ...(index ? {} : indent) }}>
              {inline.text}
            </Link>
          ) : (
            <Text key={index} style={{ ...runStyle(inline.style), ...(index ? {} : indent) }}>
              {inline.kind === "tab" ? TAB_SPACES : inline.text}
            </Text>
          ),
        )
      : " ";

  const paging = {
    ...(unsplit ? { wrap: false } : {}),
    // PDF okuyucunun yan bölmesinde başlıklar görünür.
    ...(node.outline ? { bookmark: node.inlines.map((inline) => (inline.kind === "text" && inline.footnote === undefined ? inline.text : " ")).join("").trim() } : {}),
  };
  const edge = "0.75pt solid #000000";
  const frame = {
    ...(node.shading ? { backgroundColor: node.shading } : {}),
    ...(node.border === "box" ? { border: edge, paddingHorizontal: 4.5, paddingVertical: 2.25 } : {}),
    ...(node.border === "top" ? { borderTop: edge, paddingVertical: 2.25 } : {}),
    ...(node.border === "bottom" ? { borderBottom: edge, paddingVertical: 2.25 } : {}),
    ...(node.border === "left" ? { borderLeft: edge, paddingLeft: 4.5 } : {}),
  };

  if (columns) {
    return (
      <View {...paging} style={{ flexDirection: "row", marginLeft: pxToPt(node.indentLeft ?? 0) - hanging, marginRight: pxToPt(node.indentRight ?? 0), ...spacing, ...frame }}>
        <Text {...NEVER_BREAK_WORDS} style={{ ...text, textAlign: "left", width: columns.width }}>{runs(columns.label)}</Text>
        <Text {...NEVER_BREAK_WORDS} style={{ ...text, flex: 1 }}>{runs(columns.rest)}</Text>
      </View>
    );
  }
  return (
    <Text
      {...NEVER_BREAK_WORDS}
      {...paging}
      orphans={node.singleLines ? 1 : 2}
      widows={node.singleLines ? 1 : 2}
      style={{
        ...text,
        ...spacing,
        ...frame,
        marginLeft: pxToPt(node.indentLeft ?? 0),
        marginRight: pxToPt(node.indentRight ?? 0),
        textIndent: pxToPt(node.firstLineIndent ?? 0),
      }}
    >
      {runs(node.inlines)}
    </Text>
  );
}

/** Word'ün ince tablo çizgisi. */
const TABLE_LINE_PT = 0.5;
/** Bundan alçak satırlar sayfa sonunda bölünmez, bütünüyle sonraki sayfaya geçer. */
const UNSPLIT_ROW_PT = 300;

function Table({ node, width: tableWidth }: { node: TableNode; width: number }) {
  const { rows, columnCount } = layoutTable(node);
  const widths =
    node.columnWidths?.length === columnCount
      ? node.columnWidths
      : Array.from({ length: columnCount }, () => 1);
  const total = widths.reduce((sum, width) => sum + width, 0);
  const line = (visible: boolean) => (visible ? TABLE_LINE_PT : 0);
  return (
    <View style={{ marginVertical: 4 }}>
      {rows.map((slots, rowIndex) => {
        const row = node.rows[rowIndex];
        const minHeight = row?.height ? pxToPt(row.height) : undefined;
        return (
          <View key={rowIndex} style={[styles.row, minHeight ? { minHeight } : {}]} wrap={rowHeightPt(row?.cells ?? [], tableWidth) > UNSPLIT_ROW_PT}>
            {slots.map((slot, cellIndex) => {
              const { cell, column, colSpan, continues, edges } = slot;
              const width = widths.slice(column, column + colSpan).reduce((sum, value) => sum + value, 0);
              const above = rowIndex ? (rows[rowIndex - 1] ?? []).filter((other) => other.column < column + colSpan && column < other.column + other.colSpan) : [];
              const shading = cell ?? coveringCell(rows, rowIndex, column);
              return (
                <View
                  key={cellIndex}
                  style={[
                    styles.cell,
                    {
                      width: `${(width / total) * 100}%`,
                      // Ortak çizgi bir kez, üstteki ve soldaki hücreye çizilir.
                      borderTopWidth: line(edges.top && !(above.length && above.every((other) => other.edges.bottom))),
                      borderLeftWidth: line(edges.left && column === 0),
                      borderRightWidth: line(edges.right),
                      borderBottomWidth: line(edges.bottom && !continues),
                      borderColor: "#000",
                      ...(shading?.background ? { backgroundColor: shading.background } : {}),
                      ...(cell?.verticalAlign ? { justifyContent: cell.verticalAlign === "middle" ? "center" : "flex-end" } : {}),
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
  const unsplit = (block: BlockNode) => block.kind === "paragraph" && Boolean(block.keepLines) && estimateBlocksHeightPt([block], width) <= KEEP_MAX_PT;
  const render = (block: BlockNode, index: number) => {
    if (block.kind === "paragraph") return <Paragraph key={index} node={block} unsplit={unsplit(block)} />;
    if (block.kind === "table") return <Table key={index} node={block} width={width} />;
    if (block.kind === "image") return <Picture key={index} node={block} maxWidth={width} />;
    return <View key={index} break />;
  };

  const output: ReactNode[] = [];
  for (let index = 0; index < blocks.length; index += 1) {
    let end = index;
    for (let block = blocks[end]; block?.kind === "paragraph" && block.keepNext; block = blocks[end]) end += 1;
    const next = blocks[end];
    if (end > index && next && next.kind !== "pageBreak") {
      // Sonraki bölünemiyorsa onunla aynı kutuya girer; bölünebiliyorsa altta iki satırlık yer yeter.
      const whole = next.kind === "image" || unsplit(next);
      const group = blocks.slice(index, whole ? end + 1 : end);
      if (estimateBlocksHeightPt(group, width) <= KEEP_MAX_PT) {
        output.push(
          <View key={index} wrap={false} {...(whole ? {} : { minPresenceAhead: KEEP_NEXT_PT })}>
            {group.map((block, offset) => render(block, index + offset))}
          </View>,
        );
        index += group.length - 1;
        continue;
      }
    }
    output.push(render(blocks[index]!, index));
  }
  return output;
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
  const images = node.inlines.flatMap((inline) => (inline.kind === "image" ? [resolveImageSize(inline, INLINE_IMAGE_MAX_PT)?.height ?? 0] : []));
  const lineHeight = (sizes.length ? Math.max(...sizes) : DEFAULT_FONT_SIZE_PT) * (node.lineHeight ?? 1) * 1.15;
  return count * lineHeight + images.reduce((sum, height) => sum + height, 0) + pxToPt((node.spaceBefore ?? 0) + (node.spaceAfter ?? 0));
}

function rowHeightPt(cells: TableCellNode[], width: number): number {
  const cellWidth = width / Math.max(1, cells.length) - 11;
  return 5.2 + Math.max(0, ...cells.map((cell) => estimateBlocksHeightPt(cell.paragraphs, cellWidth)));
}

/** Altbilgi sayfaya sabitlenir; gövdenin üstüne binmemesi için yüksekliği önceden hesaplanır. */
export function estimateBlocksHeightPt(blocks: BlockNode[], width: number): number {
  return blocks.reduce((sum, block) => {
    if (block.kind === "paragraph") return sum + paragraphHeightPt(block, width);
    if (block.kind === "image") return sum + (resolveImageSize(block, width)?.height ?? 0);
    if (block.kind === "pageBreak") return sum;
    return sum + 8 + block.rows.reduce((total, row) => total + Math.max(rowHeightPt(row.cells, width), pxToPt(row.height ?? 0)), 0);
  }, 0);
}

/** Belgenin arkasına resim olarak eklenen dosya. Ölçüler yalnız en boy oranı içindir. */
export interface PdfAttachment {
  label: string;
  name: string;
  pages: { src: string; width: number; height: number }[];
}

const ATTACHMENT_LABEL_PT = 22;

function AttachmentPages({ attachment, cover }: { attachment: PdfAttachment; cover: boolean }) {
  return (
    <>
      {cover ? (
        <Page size="A4" style={{ justifyContent: "center", alignItems: "center", padding: 72 }}>
          <Text style={{ fontFamily: [SERIF, SYMBOLS], fontWeight: "bold", fontSize: 32 }}>{attachment.label}</Text>
          <Text style={{ fontFamily: [SERIF, SYMBOLS], fontSize: 16, marginTop: 16, textAlign: "center" }}>{attachment.name}</Text>
        </Page>
      ) : null}
      {attachment.pages.map((page, index) => (
        <Page key={index} size="A4" orientation={page.width > page.height ? "landscape" : "portrait"} style={{ paddingTop: ATTACHMENT_LABEL_PT }}>
          <Text style={{ position: "absolute", top: 7, right: 24, fontFamily: [SANS, SYMBOLS], fontWeight: "bold", fontSize: 10 }}>
            {attachment.pages.length > 1 ? `${attachment.label} (${index + 1}/${attachment.pages.length})` : attachment.label}
          </Text>
          {/* eslint-disable-next-line jsx-a11y/alt-text */}
          <Image src={page.src} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
        </Page>
      ))}
    </>
  );
}

/** Belge modelinden, tarayıcıda seçilebilir metinli bir PDF üretir. */
export function createUdfPdfDocument(docModel: DocModel, title: string, fontBase: string, attachments: PdfAttachment[] = [], covers = false) {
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
                // Eklerin sayfaları belgenin sayfa sayısına katılmaz.
                render={({ pageNumber, totalPages, subPageTotalPages }) => formatPageNumber(footer?.attrs ?? {}, pageNumber, attachments.length ? subPageTotalPages : totalPages)}
              />
            ) : null}
          </View>
        ) : null}
      </Page>
      {attachments.map((attachment) => (
        <AttachmentPages key={attachment.label} attachment={attachment} cover={covers} />
      ))}
    </Document>
  );
}

const BASE_LETTERS = Array.from("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZı\u0302\u0306\u0307\u0308\u0327¨¸˘˙ˆ.,", (char) => char.codePointAt(0)!);

/**
 * "ş" gibi harfler dosyada "s" çiziminden yararlanır. Kütüphane o çizimi harf bilgisi
 * olmadan saklarsa sonraki PDF'lerde "s" harfi kopyalanamaz ve aranamaz; harfler bu
 * yüzden önceden tanıtılır.
 */
function introduceLetters(font: { data?: unknown } | null | undefined) {
  const data = font?.data as { glyphForCodePoint?: (codePoint: number) => { codePoints: number[] } | null } | null | undefined;
  for (const codePoint of BASE_LETTERS) {
    const glyph = data?.glyphForCodePoint?.(codePoint);
    if (glyph && !glyph.codePoints.length) glyph.codePoints = [codePoint];
  }
}

/**
 * Kütüphane, sayfaya göre çizilen antetin yazı tiplerini kendisi yüklemez. Kalın
 * yazı yalnızca antette geçiyorsa Türkçe harfleri olmayan bir yazı tipine düşer.
 */
export async function loadPdfFonts(docModel: DocModel, fontBase: string): Promise<void> {
  registerFonts(fontBase);
  const blocks = [...(resolvePagePart(docModel, "header")?.blocks ?? []), ...docModel.blocks, ...(resolvePagePart(docModel, "footer")?.blocks ?? [])];
  const paragraphs = blocks.flatMap((block) => {
    if (block.kind === "paragraph") return [block];
    return block.kind === "table" ? block.rows.flatMap((row) => row.cells.flatMap((cell) => cell.paragraphs)) : [];
  });
  const runs = paragraphs.flatMap((paragraph) => paragraph.inlines.flatMap((inline) => (inline.kind === "text" || inline.kind === "tab" ? [inline.style] : [])));
  const faces = new Map(
    [{}, ...runs].flatMap((style: InlineStyle) =>
      [pdfFamily(style.fontFamily), SYMBOLS].map((fontFamily) => {
        const face = { fontFamily, fontWeight: style.bold ? 700 : 400, fontStyle: style.italic ? ("italic" as const) : ("normal" as const) };
        return [JSON.stringify(face), face] as const;
      }),
    ),
  );
  await Promise.all(
    [...faces.values()].map(async (face) => {
      await Font.load(face);
      introduceLetters(Font.getFont(face));
    }),
  );
}

export async function createUdfPdf(docModel: DocModel, title: string, attachments: PdfAttachment[] = [], covers = false): Promise<Blob> {
  const fontBase = `${window.location.origin}/fonts`;
  await loadPdfFonts(docModel, fontBase);
  return pdf(createUdfPdfDocument(docModel, title, fontBase, attachments, covers)).toBlob();
}
