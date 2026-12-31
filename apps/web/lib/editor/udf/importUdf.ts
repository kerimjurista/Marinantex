import type { JSONContent } from "@tiptap/react";
import { isFootnoteBlock, restoreFootnotes } from "./footnote-blocks";
import { numberTypeStyle } from "./listFormat";
import { openZip } from "./readZip";
import { readUyapTemplate } from "./readTemplate";
import type {
  BlockNode,
  DocAlignment,
  DocModel,
  DocWarning,
  InlineNode,
  InlineStyle,
  ParagraphNode,
  TableCellNode,
  TableNode,
  UdfListItem,
  TableRowNode,
} from "./types";
import { EMPTY_PARAGRAPH_PLACEHOLDER } from "./xmlBuilder";
import { childrenByName, firstChild, parseXml, type XmlNode } from "./xmlParser";

export const MAX_UDF_FILE_BYTES = 16 * 1024 * 1024;

function parseAlignment(raw?: string): DocAlignment {
  if (raw === "center" || raw === "right" || raw === "justify") {
    return raw;
  }
  return "left";
}

function parsePositiveInt(raw?: string, fallback = 0): number {
  if (!raw || !/^\d+$/.test(raw)) {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return fallback;
  }
  return parsed;
}

function parseInlineStyle(attrs: Record<string, string>): InlineStyle {
  const style: InlineStyle = {};
  if (attrs.fontFamily) {
    style.fontFamily = attrs.fontFamily;
  }
  if (attrs.fontSize && /^\d+$/.test(attrs.fontSize)) {
    style.fontSize = Number.parseInt(attrs.fontSize, 10);
  }
  if (attrs.bold === "1") {
    style.bold = true;
  }
  if (attrs.italic === "1") {
    style.italic = true;
  }
  if (attrs.underline === "1") {
    style.underline = true;
  }
  return style;
}

function sliceByOffset(
  buffer: string,
  attrs: Record<string, string>,
  warnings: string[],
  path: string,
): string {
  const startOffset = parsePositiveInt(attrs.startOffset, -1);
  const length = parsePositiveInt(attrs.length, -1);
  if (startOffset < 0 || length <= 0) {
    warnings.push(`${path}: metin konumu geçersiz, bölüm atlandı.`);
    return "";
  }
  if (startOffset + length > buffer.length) {
    warnings.push(`${path}: metin konumu belge sınırını aşıyor, bölüm kırpıldı.`);
    return buffer.slice(Math.max(0, startOffset), Math.min(buffer.length, startOffset + length));
  }
  return buffer.slice(startOffset, startOffset + length);
}

function parseParagraphNode(
  paragraphNode: XmlNode,
  buffer: string,
  warnings: string[],
  path: string,
): ParagraphNode {
  const inlines: InlineNode[] = [];
  let preserveEmpty = false;

  paragraphNode.children.forEach((inlineNode, index) => {
    const inlinePath = `${path}/inline/${index}`;

    if (inlineNode.name === "lineBreak") {
      inlines.push({ kind: "lineBreak" });
      return;
    }

    if (inlineNode.name === "tab") {
      const value = sliceByOffset(buffer, inlineNode.attrs, warnings, inlinePath);
      if (value !== "\t") {
        warnings.push(`${inlinePath}: sekme konumu hatalı.`);
      }
      inlines.push({
        kind: "tab",
        style: parseInlineStyle(inlineNode.attrs),
      });
      return;
    }

    if (inlineNode.name === "text") {
      const value = sliceByOffset(buffer, inlineNode.attrs, warnings, inlinePath);
      if (inlineNode.attrs.placeholder === "1" && value === EMPTY_PARAGRAPH_PLACEHOLDER) {
        preserveEmpty = true;
        return;
      }
      if (!value) {
        return;
      }
      inlines.push({
        kind: "text",
        text: value,
        style: parseInlineStyle(inlineNode.attrs),
      });
      return;
    }

    warnings.push(`${inlinePath}: desteklenmeyen öğe '${inlineNode.name}' atlandı.`);
  });

  return {
    kind: "paragraph",
    alignment: parseAlignment(paragraphNode.attrs.alignment),
    inlines,
    preserveEmpty: preserveEmpty || inlines.length === 0,
    sourceNodeType: paragraphNode.attrs.source || "paragraph",
  };
}

function parseCellNode(
  cellNode: XmlNode,
  buffer: string,
  warnings: string[],
  path: string,
): TableCellNode {
  const paragraphs = childrenByName(cellNode, "paragraph").map((paragraphNode, paragraphIndex) =>
    parseParagraphNode(paragraphNode, buffer, warnings, `${path}/paragraph/${paragraphIndex}`),
  );

  return {
    kind: "tableCell",
    colSpan: Math.max(1, parsePositiveInt(cellNode.attrs.colSpan, 1)),
    rowSpan: Math.max(1, parsePositiveInt(cellNode.attrs.rowSpan, 1)),
    paragraphs: paragraphs.length
      ? paragraphs
      : [
          {
            kind: "paragraph",
            alignment: "left",
            inlines: [],
            preserveEmpty: true,
            sourceNodeType: "tableCell",
          },
        ],
  };
}

function parseTableNode(
  tableNode: XmlNode,
  buffer: string,
  warnings: string[],
  path: string,
): TableNode {
  const rows: TableRowNode[] = childrenByName(tableNode, "row").map((rowNode, rowIndex) => {
    const cells = childrenByName(rowNode, "cell").map((cellNode, cellIndex) =>
      parseCellNode(cellNode, buffer, warnings, `${path}/row/${rowIndex}/cell/${cellIndex}`),
    );
    return {
      kind: "tableRow",
      cells,
    };
  });

  return {
    kind: "table",
    border: "single",
    rows,
  };
}

function warningCodeFromString(raw: string): DocWarning["code"] {
  const allowed: DocWarning["code"][] = [
    "UNSUPPORTED_BLOCK",
    "UNSUPPORTED_INLINE",
    "UNSUPPORTED_TABLE_NESTING",
    "TABLE_SPAN_DEGRADED",
    "FONT_FALLBACK",
    "EMPTY_DOCUMENT",
  ];
  return allowed.includes(raw as DocWarning["code"])
    ? (raw as DocWarning["code"])
    : "UNSUPPORTED_BLOCK";
}

/** Uygulamanın eski sürümlerinde indirilen, UYAP'a özgü olmayan UDF dosyalarını okur. */
function readLegacyDocument(udfContent: XmlNode): {
  docModel: DocModel;
  parserWarnings: string[];
} {
  const parserWarnings: string[] = [];
  const contentBufferNode = firstChild(udfContent, "contentBuffer");
  const bodyNode = firstChild(udfContent, "body");
  const warningsNode = firstChild(udfContent, "warnings");
  const buffer = contentBufferNode?.textContent ?? "";
  const blocks: Array<ParagraphNode | TableNode> = [];
  (bodyNode?.children ?? []).forEach((blockNode, index) => {
    const path = `body/block/${index}`;
    if (blockNode.name === "paragraph") {
      blocks.push(parseParagraphNode(blockNode, buffer, parserWarnings, path));
      return;
    }
    if (blockNode.name === "table") {
      blocks.push(parseTableNode(blockNode, buffer, parserWarnings, path));
      return;
    }
    parserWarnings.push(`${path}: desteklenmeyen bölüm '${blockNode.name}' atlandı.`);
  });

  const warningNodes = warningsNode ? childrenByName(warningsNode, "warning") : [];
  const warnings: DocWarning[] = warningNodes.map((warningNode) => ({
    code: warningCodeFromString(warningNode.attrs.code ?? ""),
    path: warningNode.attrs.path ?? "warnings",
    message: warningNode.textContent,
  }));

  const normalizedBlocks = blocks.length
    ? blocks
    : [
        {
          kind: "paragraph",
          alignment: "left",
          inlines: [],
          preserveEmpty: true,
          sourceNodeType: "udf-import-fallback",
        } satisfies ParagraphNode,
      ];

  return {
    docModel: {
      schemaVersion: 1,
      blocks: normalizedBlocks,
      warnings,
    },
    parserWarnings,
  };
}

function marksFromStyle(style: InlineStyle): Array<{ type: string; attrs?: Record<string, unknown> }> {
  const marks: Array<{ type: string; attrs?: Record<string, unknown> }> = [];
  const textStyleAttrs: Record<string, unknown> = {};

  if (style.fontFamily) {
    textStyleAttrs.fontFamily = style.fontFamily;
  }
  if (typeof style.fontSize === "number" && Number.isFinite(style.fontSize)) {
    textStyleAttrs.fontSize = `${style.fontSize}px`;
  }
  if (style.color) {
    textStyleAttrs.color = style.color;
  }
  if (Object.keys(textStyleAttrs).length) {
    marks.push({
      type: "textStyle",
      attrs: textStyleAttrs,
    });
  }

  if (style.bold) {
    marks.push({ type: "bold" });
  }
  if (style.italic) {
    marks.push({ type: "italic" });
  }
  if (style.underline) {
    marks.push({ type: "underline" });
  }
  if (style.strike) {
    marks.push({ type: "strike" });
  }
  if (style.subscript) {
    marks.push({ type: "subscript" });
  }
  if (style.superscript) {
    marks.push({ type: "superscript" });
  }
  if (style.background) {
    marks.push({ type: "highlight", attrs: { color: style.background } });
  }

  return marks;
}

function paragraphToTiptapNode(paragraph: ParagraphNode): JSONContent {
  const content: JSONContent[] = [];

  paragraph.inlines.forEach((inline) => {
    if (inline.kind === "lineBreak") {
      content.push({ type: "hardBreak" });
      return;
    }
    if (inline.kind === "image") {
      content.push({
        type: "inlineImage",
        attrs: {
          src: `data:${inline.mime};base64,${inline.base64}`,
          ...(inline.widthPt && inline.heightPt ? { widthPt: inline.widthPt, heightPt: inline.heightPt } : {}),
        },
      });
      return;
    }
    if (inline.kind === "tab") {
      const marks = marksFromStyle(inline.style);
      content.push({
        type: "text",
        text: "\t",
        ...(marks.length ? { marks } : {}),
      });
      return;
    }
    if (inline.footnote !== undefined) {
      const marks = marksFromStyle({ ...inline.style, superscript: undefined });
      content.push({ type: "footnote", attrs: { content: inline.footnote }, ...(marks.length ? { marks } : {}) });
      return;
    }
    const marks = marksFromStyle(inline.style);
    content.push({
      type: "text",
      text: inline.text,
      ...(marks.length ? { marks } : {}),
    });
  });

  const px = (value: number | undefined) => (value ? `${value}px` : undefined);
  const layout = {
    textAlign: paragraph.alignment !== "left" ? paragraph.alignment : undefined,
    marginLeft: px(paragraph.indentLeft),
    marginRight: px(paragraph.indentRight),
    textIndent: px(paragraph.firstLineIndent),
    tabStops: paragraph.tabStops,
    marginTop: px(paragraph.spaceBefore),
    marginBottom: px(paragraph.spaceAfter),
    lineHeight: paragraph.lineHeight ? String(paragraph.lineHeight) : undefined,
    keepNext: paragraph.keepNext || undefined,
    keepLines: paragraph.keepLines || undefined,
    singleLines: paragraph.singleLines || undefined,
  };
  const entries = Object.entries(layout).filter(([, value]) => value !== undefined);
  const attrs = entries.length ? Object.fromEntries(entries) : undefined;

  return {
    type: "paragraph",
    ...(attrs ? { attrs } : {}),
    ...(content.length || !paragraph.preserveEmpty ? { content } : {}),
  };
}

/** Art arda gelen liste paragraflarını editörün gerçek listelerine toplar. */
function paragraphsToTiptapNodes(paragraphs: ParagraphNode[]): JSONContent[] {
  const nodes: JSONContent[] = [];
  /** Açık listeler, dıştan içe. */
  let open: Array<{ node: JSONContent; list: UdfListItem; level: number }> = [];
  for (const paragraph of paragraphs) {
    const { list } = paragraph;
    if (!list) {
      nodes.push(paragraphToTiptapNode(paragraph));
      open = [];
      continue;
    }
    // Girinti ve im listenin kendisinden gelir; paragrafa ikinci kez yazılmaz.
    const content = paragraphToTiptapNode({
      ...paragraph,
      inlines: paragraph.inlines.slice(1),
      preserveEmpty: paragraph.inlines.length === 1,
      indentLeft: undefined,
      firstLineIndent: undefined,
      tabStops: undefined,
    });
    const item: JSONContent = { type: "listItem", content: [content] };
    const level = list.level ?? 1;
    open = open.filter((entry) => entry.level <= level);
    const current = open[open.length - 1];
    if (current?.level === level) {
      const { list: previous } = current;
      const continues =
        previous.kind === list.kind &&
        previous.attrs.NumberType === list.attrs.NumberType &&
        (list.kind === "bullet" || list.value === previous.value + 1);
      if (continues) {
        current.node.content?.push(item);
        current.list = list;
        continue;
      }
      open.pop();
    }
    const udfList = JSON.stringify(list.attrs);
    const node: JSONContent =
      list.kind === "bullet"
        ? { type: "bulletList", attrs: { udfList }, content: [item] }
        : {
            type: "orderedList",
            attrs: { start: list.value, listStyleType: numberTypeStyle(list.attrs.NumberType), udfList },
            content: [item],
          };
    // Alt liste, üst listenin son maddesinin içine girer.
    const parent = open[open.length - 1]?.node.content;
    (parent?.[parent.length - 1]?.content ?? nodes).push(node);
    open.push({ node, list, level });
  }
  return nodes;
}

function tableToTiptapNode(table: TableNode): JSONContent {
  // Her sütun için, üst satırlardan sarkan birleştirilmiş hücrenin kapladığı satır sayısı.
  const covered: number[] = [];
  return {
    type: "table",
    ...(table.border === "none" ? { attrs: { tableStyle: "borderless" } } : {}),
    content: table.rows.map((row) => {
      const free = covered.map((rows) => rows === 0);
      covered.forEach((rows, column) => (covered[column] = Math.max(0, rows - 1)));
      let column = 0;
      return {
        type: "tableRow",
        ...(row.height ? { attrs: { height: row.height } } : {}),
        content: row.cells.map((cell) => {
          while (free[column] === false) column += 1;
          const widths = table.columnWidths?.slice(column, column + cell.colSpan);
          for (let end = column + cell.colSpan; column < end; column += 1) covered[column] = cell.rowSpan - 1;
          const attrs = {
            ...(cell.colSpan > 1 ? { colspan: cell.colSpan } : {}),
            ...(cell.rowSpan > 1 ? { rowspan: cell.rowSpan } : {}),
            ...(widths?.length === cell.colSpan ? { colwidth: widths } : {}),
            ...(cell.background ? { background: cell.background } : {}),
            ...(cell.verticalAlign ? { verticalAlign: cell.verticalAlign } : {}),
            ...(cell.edges === undefined ? {} : { edges: cell.edges }),
          };
          return {
            type: "tableCell",
            ...(Object.keys(attrs).length ? { attrs } : {}),
            content: paragraphsToTiptapNodes(cell.paragraphs),
          };
        }),
      };
    }),
  };
}

function blockToTiptapNode(block: Exclude<BlockNode, ParagraphNode>): JSONContent {
  if (block.kind === "table") return tableToTiptapNode(block);
  if (block.kind === "pageBreak") return { type: "horizontalRule" };
  return {
    type: "image",
    attrs: {
      src: `data:${block.mime};base64,${block.base64}`,
      align: block.alignment === "justify" ? "left" : block.alignment,
      ...(block.widthPt && block.heightPt ? { widthPt: block.widthPt, heightPt: block.heightPt } : {}),
    },
  };
}

function blocksToTiptapNodes(blocks: BlockNode[]): JSONContent[] {
  const nodes: JSONContent[] = [];
  let paragraphs: ParagraphNode[] = [];
  const flush = () => {
    nodes.push(...paragraphsToTiptapNodes(paragraphs));
    paragraphs = [];
  };
  for (const block of blocks) {
    if (block.kind === "paragraph") {
      paragraphs.push(block);
      continue;
    }
    flush();
    nodes.push(blockToTiptapNode(block));
  }
  flush();
  return nodes;
}

export function docModelToEditorJson(docModel: DocModel): JSONContent {
  const { page } = docModel;
  const pageMeta = page && {
    headerText: page.headerText,
    footerText: page.footerText,
    showPageNumbers: page.showPageNumbers,
    pageOrientation: page.orientation,
    pageMarginPreset: page.marginPreset,
    ...(page.margins ? { pageMargins: page.margins } : {}),
  };
  return {
    type: "doc",
    content: blocksToTiptapNodes(docModel.blocks.filter((block) => !isFootnoteBlock(block))),
    ...(pageMeta ? { pageMeta } : {}),
    ...(docModel.source ? { udfSource: docModel.source } : {}),
  };
}

export interface ImportedUdfDocument {
  docModel: DocModel;
  /** Kökteki `pageMeta` editörün sayfa ayarlarını, `udfSource` ise antet biçimini taşır. */
  editorJson: JSONContent;
  parserWarnings: string[];
  sourceEntry: "content.xml" | "document.xml";
  /** Dosyada elektronik imza var; düzenlenen kopya imzasız olur. */
  signed: boolean;
}

function decodeXmlBytes(bytes: Uint8Array): string {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 200));
  const encoding = /<\?xml[^>]*encoding\s*=\s*["']([\w-]+)["']/i.exec(head)?.[1] ?? "utf-8";
  try {
    return new TextDecoder(encoding).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

export async function importUdfArchive(archive: Uint8Array): Promise<ImportedUdfDocument> {
  const zip = openZip(archive);
  const sourceEntry = zip.names.includes("content.xml") ? "content.xml" : "document.xml";
  const source = await zip.read(sourceEntry);
  if (!source) {
    throw new Error("Bu dosyada UDF içeriği bulunamadı.");
  }

  const tree = parseXml(decodeXmlBytes(source));
  const template = firstChild(tree, "template");
  const legacy = firstChild(tree, "udfContent");
  if (!template && !legacy) {
    throw new Error("Bu UDF dosyasının yapısı tanınmadı.");
  }
  const parsed = template ? readUyapTemplate(template) : readLegacyDocument(legacy as XmlNode);
  restoreFootnotes(parsed.docModel.blocks);

  return {
    docModel: parsed.docModel,
    editorJson: docModelToEditorJson(parsed.docModel),
    parserWarnings: parsed.parserWarnings,
    sourceEntry,
    signed: zip.names.some((name) => name.toLowerCase().endsWith(".sgn")),
  };
}

export async function importUdfFile(file: File): Promise<ImportedUdfDocument> {
  if (file.size <= 0) {
    throw new Error("UDF dosyası boş.");
  }
  if (file.size > MAX_UDF_FILE_BYTES) {
    throw new Error(`UDF dosyası çok büyük. En fazla ${MAX_UDF_FILE_BYTES / 1024 / 1024} MB açılabilir.`);
  }
  const buffer = new Uint8Array(await file.arrayBuffer());
  return importUdfArchive(buffer);
}
