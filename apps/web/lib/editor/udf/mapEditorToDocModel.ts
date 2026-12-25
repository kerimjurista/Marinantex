import { hasSuggestions, withoutSuggestions } from "../suggestions";
import { readEdges } from "./tableLayout";
import type { JSONContent } from "@tiptap/react";
import {
  defaultFontFamily,
  normalizeFontFamily,
} from "./font-normalization";
import { defaultListAttrs, hasParenthesis, listLayout, matchesUyapNumbers, numberTypeStyle, parseListAttrs } from "./listFormat";
import { appendFootnotes } from "./footnote-blocks";
import { cssColorToHex, cssLengthToPx, isTabStops, parseLineHeight } from "./units";
import { readPageMargins } from "./xmlBuilder";
import type {
  BlockNode,
  DocAlignment,
  DocModel,
  DocPage,
  DocWarning,
  ImageData,
  ImageNode,
  InlineNode,
  InlineStyle,
  ParagraphNode,
  TableCellNode,
  TableNode,
  TableRowNode,
  UdfSource,
} from "./types";

function asArray<T>(value: T[] | undefined | null): T[] {
  return Array.isArray(value) ? value : [];
}

function toAlignment(raw: unknown): DocAlignment {
  if (raw === "center" || raw === "right" || raw === "justify") {
    return raw;
  }
  return "left";
}

function toNumber(raw: unknown): number | undefined {
  return cssLengthToPx(raw);
}

function warning(
  warnings: DocWarning[],
  code: DocWarning["code"],
  message: string,
  path: string,
) {
  warnings.push({ code, message, path });
}

/** macOS'ten gelen metinde "ş" iki ayrı karakter olabilir; UYAP ve PDF için tek harfe çevrilir. */
function toSafeText(value: unknown): string {
  return typeof value === "string" ? value.normalize("NFC") : "";
}

function collectText(node: JSONContent): string {
  if (node.type === "text") {
    return toSafeText(node.text);
  }

  if (node.type === "hardBreak") {
    return "\n";
  }

  if (node.type === "lawMention") {
    const attrs = (node.attrs ?? {}) as { label?: unknown; text?: unknown };
    const label = toSafeText(attrs.label).trim();
    const text = toSafeText(attrs.text).trim();
    if (text) return text;
    if (label) return `@${label}`;
    return "@Madde";
  }

  if (node.type === "dynamicField") {
    const attrs = (node.attrs ?? {}) as { label?: unknown; value?: unknown };
    const label = toSafeText(attrs.label).trim() || "Field";
    const value = toSafeText(attrs.value).trim();
    return value ? `{{${label}: ${value}}}` : `{{${label}}}`;
  }

  if (node.type === "footnote") {
    const attrs = (node.attrs ?? {}) as { content?: unknown };
    const content = toSafeText(attrs.content).trim();
    return content ? `[Dipnot: ${content}]` : "[Dipnot]";
  }

  return asArray(node.content).map((child) => collectText(child)).join("");
}

function splitTextWithControls(text: string, style: InlineStyle): InlineNode[] {
  const next: InlineNode[] = [];
  if (!text) {
    return next;
  }

  let buffer = "";
  const flush = () => {
    if (!buffer) return;
    next.push({
      kind: "text",
      text: buffer,
      style,
    });
    buffer = "";
  };

  for (const char of text) {
    if (char === "\t") {
      flush();
      next.push({
        kind: "tab",
        style,
      });
      continue;
    }

    if (char === "\n") {
      flush();
      next.push({
        kind: "lineBreak",
      });
      continue;
    }

    buffer += char;
  }

  flush();
  return next;
}

function extractStyle(
  marks: JSONContent["marks"],
  warnings: DocWarning[],
  path: string,
): InlineStyle {
  const style: InlineStyle = {};

  for (const mark of asArray(marks)) {
    if (mark.type === "bold") {
      style.bold = true;
      continue;
    }

    if (mark.type === "italic") {
      style.italic = true;
      continue;
    }

    if (mark.type === "underline") {
      style.underline = true;
      continue;
    }

    if (mark.type === "strike") {
      style.strike = true;
      continue;
    }

    if (mark.type === "subscript") {
      style.subscript = true;
      continue;
    }

    if (mark.type === "superscript") {
      style.superscript = true;
      continue;
    }

    if (mark.type === "highlight") {
      style.background = cssColorToHex(mark.attrs?.color) ?? "#ffff00";
      continue;
    }

    if (mark.type === "link") {
      const href = toSafeText(mark.attrs?.href);
      if (/^(https?:|mailto:)/i.test(href)) style.link = href;
      continue;
    }

    if (mark.type === "textStyle") {
      const attrs = (mark.attrs ?? {}) as {
        fontFamily?: unknown;
        fontSize?: unknown;
        color?: unknown;
      };

      const family = toSafeText(attrs.fontFamily);
      if (family.trim()) {
        const normalized = normalizeFontFamily(family);
        style.fontFamily = normalized.normalized;
        if (normalized.reason === "unsupported-family") {
          warning(
            warnings,
            "FONT_FALLBACK",
            `"${family}" yazı tipi yerine Times New Roman kullanıldı.`,
            path,
          );
        }
      }

      const fontSize = toNumber(attrs.fontSize);
      if (fontSize) {
        style.fontSize = fontSize;
      }

      const color = cssColorToHex(attrs.color);
      if (color && color !== "#000000") {
        style.color = color;
      }
    }
  }

  if (!style.fontFamily) {
    style.fontFamily = defaultFontFamily();
  }

  return style;
}

function mapInlineChildren(
  content: JSONContent[] | undefined,
  warnings: DocWarning[],
  path: string,
): InlineNode[] {
  const next: InlineNode[] = [];

  asArray(content).forEach((node, index) => {
    const nodePath = `${path}/content/${index}`;

    if (node.type === "text") {
      const style = extractStyle(node.marks, warnings, nodePath);
      next.push(...splitTextWithControls(toSafeText(node.text), style));
      return;
    }

    if (node.type === "hardBreak") {
      next.push({ kind: "lineBreak" });
      return;
    }

    if (node.type === "footnote") {
      // Numara belgenin bütünü okununca verilir.
      const footnote = toSafeText(node.attrs?.content).trim();
      if (footnote) next.push({ kind: "text", text: "*", style: { ...extractStyle(node.marks, warnings, nodePath), subscript: undefined, superscript: true }, footnote });
      return;
    }

    if (node.type === "inlineImage") {
      const image = readImageData(node);
      if (image) next.push({ kind: "image", ...image });
      else warning(warnings, "UNSUPPORTED_INLINE", "Bir görsel aktarılamadı. PNG veya JPEG olarak yeniden ekleyin.", nodePath);
      return;
    }

    if (
      node.type === "lawMention" ||
      node.type === "dynamicField"
    ) {
      const style = {
        fontFamily: defaultFontFamily(),
      } satisfies InlineStyle;
      next.push(...splitTextWithControls(collectText(node), style));
      return;
    }

    if (node.type && asArray(node.content).length > 0) {
      const nestedText = collectText(node);
      if (nestedText) {
        warning(
          warnings,
          "UNSUPPORTED_INLINE",
          `Desteklenmeyen öğe düz metne çevrildi (${node.type}).`,
          nodePath,
        );
        const style = {
          fontFamily: defaultFontFamily(),
        } satisfies InlineStyle;
        next.push(...splitTextWithControls(nestedText, style));
      }
      return;
    }

    warning(
      warnings,
      "UNSUPPORTED_INLINE",
      `Desteklenmeyen öğe aktarılamadı (${node.type ?? "bilinmeyen"}).`,
      nodePath,
    );
  });

  return next;
}

const HEADING_SIZES_PX: Record<number, number> = { 1: 21.33, 2: 18.67, 3: 17.33 };

/** UDF'de başlık türü yoktur; başlık kalın ve büyük metin olarak yazılır. */
function applyHeadingStyle(inlines: InlineNode[], level: unknown, plain: boolean) {
  const fallbackSize = HEADING_SIZES_PX[Number(level)] ?? 16;
  for (const inline of inlines) {
    if (inline.kind === "lineBreak" || inline.kind === "image") continue;
    inline.style = { ...inline.style, ...(plain ? {} : { bold: true }), fontSize: inline.style.fontSize ?? fallbackSize };
  }
}

function paragraphLayout(attrs: Record<string, unknown>): Partial<ParagraphNode> {
  const layout = {
    indentLeft: toNumber(attrs.marginLeft),
    indentRight: toNumber(attrs.marginRight),
    firstLineIndent: toNumber(attrs.textIndent),
    spaceBefore: toNumber(attrs.marginTop),
    spaceAfter: toNumber(attrs.marginBottom),
    lineHeight: parseLineHeight(attrs.lineHeight),
    tabStops: isTabStops(attrs.tabStops) ? attrs.tabStops : undefined,
    keepNext: attrs.keepNext === true,
    keepLines: attrs.keepLines === true,
    singleLines: attrs.singleLines === true,
    border: ["box", "top", "bottom", "left"].includes(attrs.border as string) ? (attrs.border as ParagraphNode["border"]) : undefined,
    shading: cssColorToHex(attrs.shading),
  };
  return Object.fromEntries(Object.entries(layout).filter(([, value]) => value));
}

function mapParagraphNode(
  node: JSONContent,
  warnings: DocWarning[],
  path: string,
): ParagraphNode {
  const attrs = node.attrs ?? {};
  const inlines = mapInlineChildren(node.content, warnings, path);
  if (node.type === "heading") {
    applyHeadingStyle(inlines, attrs.level, attrs.plain === true);
  }

  return {
    kind: "paragraph",
    alignment: toAlignment(attrs.textAlign),
    inlines,
    preserveEmpty: inlines.length === 0,
    sourceNodeType: node.type ?? "paragraph",
    ...(node.type === "heading" && inlines.length ? { outline: Math.min(6, Math.max(1, Number(attrs.level) || 1)) } : {}),
    ...paragraphLayout(attrs),
  };
}

function paragraphFromText(text: string, sourceNodeType: string): ParagraphNode {
  const style = {
    fontFamily: defaultFontFamily(),
  } satisfies InlineStyle;
  const inlines = splitTextWithControls(text, style);
  return {
    kind: "paragraph",
    alignment: "left",
    inlines,
    preserveEmpty: inlines.length === 0,
    sourceNodeType,
  };
}

function mapCellParagraphs(
  content: JSONContent[] | undefined,
  warnings: DocWarning[],
  path: string,
): ParagraphNode[] {
  const paragraphs: ParagraphNode[] = [];

  asArray(content).forEach((child, index) => {
    const childPath = `${path}/content/${index}`;

    if (
      child.type === "paragraph" ||
      child.type === "heading" ||
      child.type === "codeBlock"
    ) {
      paragraphs.push(mapParagraphNode(child, warnings, childPath));
      return;
    }

    if (child.type === "table") {
      warning(
        warnings,
        "UNSUPPORTED_TABLE_NESTING",
        "İç içe tablo düz metne çevrildi.",
        childPath,
      );
      const text = collectText(child).trim();
      paragraphs.push(paragraphFromText(text || "[İç içe tablo]", "nested-table"));
      return;
    }

    if (child.type === "bulletList" || child.type === "orderedList" || child.type === "taskList") {
      const listParagraphs = mapListNode(child, warnings, childPath);
      paragraphs.push(...listParagraphs);
      return;
    }

    if (child.type === "image") {
      paragraphs.push(imageParagraph(mapImageNode(child), warnings, childPath));
      return;
    }

    const text = collectText(child).trim();
    if (text) {
      warning(
        warnings,
        "UNSUPPORTED_BLOCK",
        `Tablo hücresindeki öğe düz metne çevrildi (${child.type ?? "bilinmeyen"}).`,
        childPath,
      );
      paragraphs.push(paragraphFromText(text, child.type ?? "unknown"));
    }
  });

  if (!paragraphs.length) {
    paragraphs.push({
      kind: "paragraph",
      alignment: "left",
      inlines: [],
      preserveEmpty: true,
      sourceNodeType: "tableCell",
    });
  }

  return paragraphs;
}

function mapTableNode(
  node: JSONContent,
  warnings: DocWarning[],
  path: string,
): TableNode {
  const rows: TableRowNode[] = [];
  let columnWidths: number[] | undefined;

  asArray(node.content).forEach((rowNode, rowIndex) => {
    const rowPath = `${path}/content/${rowIndex}`;
    if (rowNode.type !== "tableRow") {
      warning(
        warnings,
        "UNSUPPORTED_BLOCK",
        `Tablodaki beklenmeyen öğe aktarılamadı (${rowNode.type ?? "bilinmeyen"}).`,
        rowPath,
      );
      return;
    }

    const cells: TableCellNode[] = [];
    const widths: unknown[] = [];
    asArray(rowNode.content).forEach((cellNode, cellIndex) => {
      const cellPath = `${rowPath}/content/${cellIndex}`;
      if (cellNode.type !== "tableCell" && cellNode.type !== "tableHeader") {
        warning(
          warnings,
          "UNSUPPORTED_BLOCK",
          `Tablo satırındaki beklenmeyen öğe aktarılamadı (${cellNode.type ?? "bilinmeyen"}).`,
          cellPath,
        );
        return;
      }

      const attrs = (cellNode.attrs ?? {}) as {
        colspan?: unknown;
        rowspan?: unknown;
        colwidth?: unknown;
        background?: unknown;
        verticalAlign?: unknown;
        edges?: unknown;
      };

      const colSpan = Math.max(1, Math.round(toNumber(attrs.colspan) ?? 1));
      const rowSpan = Math.max(1, Math.round(toNumber(attrs.rowspan) ?? 1));

      if (rowSpan > 1) {
        warning(
          warnings,
          "TABLE_SPAN_DEGRADED",
          "Alt alta birleştirilmiş hücreler UDF'de ayrı hücrelerdir; aralarındaki çizgi yazılmaz, görünüş aynı kalır.",
          cellPath,
        );
      }

      const paragraphs = mapCellParagraphs(cellNode.content, warnings, cellPath);
      if (cellNode.type === "tableHeader") {
        for (const inline of paragraphs.flatMap((paragraph) => paragraph.inlines)) {
          if (inline.kind === "text" || inline.kind === "tab") inline.style = { ...inline.style, bold: true };
        }
      }
      widths.push(...(Array.isArray(attrs.colwidth) ? attrs.colwidth : [null]));
      const background = cssColorToHex(attrs.background);
      const edges = readEdges(attrs.edges);
      cells.push({
        kind: "tableCell",
        colSpan,
        rowSpan,
        paragraphs,
        ...(background ? { background } : {}),
        ...(attrs.verticalAlign === "middle" || attrs.verticalAlign === "bottom" ? { verticalAlign: attrs.verticalAlign } : {}),
        ...(edges === undefined ? {} : { edges }),
      });
    });
    if (rowIndex === 0 && widths.every((width) => typeof width === "number" && width > 0)) {
      columnWidths = widths as number[];
    }

    const height = toNumber(rowNode.attrs?.height);
    rows.push({
      kind: "tableRow",
      cells,
      ...(height && height > 0 ? { height } : {}),
    });
  });

  return {
    kind: "table",
    border: node.attrs?.tableStyle === "borderless" ? "none" : "single",
    rows,
    ...(columnWidths ? { columnWidths } : {}),
  };
}

const LIST_INDENT_PX = 24;

function toAlpha(value: number): string {
  let rest = value;
  let output = "";
  while (rest > 0) {
    rest -= 1;
    output = String.fromCharCode(97 + (rest % 26)) + output;
    rest = Math.floor(rest / 26);
  }
  return output;
}

function toRoman(value: number): string {
  const parts: Array<[number, string]> = [
    [1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"],
    [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"],
  ];
  let rest = value;
  let output = "";
  for (const [amount, symbol] of parts) {
    while (rest >= amount) {
      output += symbol;
      rest -= amount;
    }
  }
  return output;
}

export function listNumber(value: number, listStyleType: unknown): string {
  if (value < 1) return String(value);
  if (listStyleType === "lower-alpha") return toAlpha(value);
  if (listStyleType === "upper-alpha") return toAlpha(value).toUpperCase();
  if (listStyleType === "lower-roman") return toRoman(value);
  if (listStyleType === "upper-roman") return toRoman(value).toUpperCase();
  return String(value);
}

function mapListNode(
  node: JSONContent,
  warnings: DocWarning[],
  path: string,
  parentNumber = "",
  level = 1,
): ParagraphNode[] {
  const ordered = node.type === "orderedList";
  const attrs = node.attrs ?? {};
  const start = typeof attrs.start === "number" ? attrs.start : 1;
  const hierarchical = ordered && attrs.legalHierarchy === true;
  const paragraphs: ParagraphNode[] = [];
  // Kullanıcı editörde numara biçimini değiştirdiyse dosyadan gelen biçim geçersizdir.
  const storedAttrs = parseListAttrs(attrs.udfList);
  const styleType = typeof attrs.listStyleType === "string" ? attrs.listStyleType : "decimal";
  const keepsStored = !ordered || numberTypeStyle(storedAttrs.NumberType) === styleType;
  const kind = ordered ? "number" as const : "bullet" as const;
  const listAttrs = { ...defaultListAttrs(kind, false, level, styleType), ...(keepsStored ? storedAttrs : {}) };
  const lastValue = start + asArray(node.content).length - 1;
  const native =
    node.type !== "taskList" && !hierarchical && (!ordered || matchesUyapNumbers(styleType, lastValue) || Boolean(keepsStored && storedAttrs.NumberType));
  const suffix = ordered && keepsStored && hasParenthesis(storedAttrs.NumberType) ? ")" : ".";

  asArray(node.content).forEach((itemNode, itemIndex) => {
    const itemPath = `${path}/content/${itemIndex}`;
    if (itemNode.type !== "listItem" && itemNode.type !== "taskItem") {
      warning(
        warnings,
        "UNSUPPORTED_BLOCK",
        `Listedeki beklenmeyen öğe düz metne çevrildi (${itemNode.type ?? "bilinmeyen"}).`,
        itemPath,
      );
      const text = collectText(itemNode).trim();
      if (text) {
        paragraphs.push(paragraphFromText(text, itemNode.type ?? "unknown"));
      }
      return;
    }

    const number = hierarchical
      ? `${parentNumber}${start + itemIndex}`
      : listNumber(start + itemIndex, attrs.listStyleType);
    const checkbox = itemNode.attrs?.checked === true ? "☑ " : "☐ ";
    const prefix = ordered ? `${number}${suffix} ` : itemNode.type === "taskItem" ? checkbox : "• ";
    const list = native ? { list: { kind, value: start + itemIndex, attrs: listAttrs, ...(level > 1 ? { level } : {}) } } : {};
    const itemBlocks = asArray(itemNode.content).flatMap((child, childIndex) => {
      const childPath = `${itemPath}/content/${childIndex}`;
      if (child.type !== "orderedList" && child.type !== "bulletList" && child.type !== "taskList") return mapNodeToBlocks(child, warnings, childPath);
      return mapListNode(child, warnings, childPath, hierarchical && child.attrs?.legalHierarchy === true ? `${number}.` : "", level + 1);
    });

    if (!itemBlocks.length) {
      paragraphs.push({ ...paragraphFromText(prefix, "listItem"), ...list });
      return;
    }

    itemBlocks.forEach((block, blockIndex) => {
      if (block.kind === "image" || block.kind === "pageBreak") {
        if (block.kind === "image") {
          paragraphs.push({ ...imageParagraph(block, warnings, itemPath), indentLeft: LIST_INDENT_PX });
        }
        return;
      }

      if (block.kind === "table") {
        const tableText = tableToPlainText(block);
        paragraphs.push(paragraphFromText(`${prefix}${tableText}`, "list-table"));
        warning(
          warnings,
          "UNSUPPORTED_BLOCK",
          "Listedeki tablo düz metne çevrildi.",
          `${itemPath}/block/${blockIndex}`,
        );
        return;
      }

      if (blockIndex === 0) {
        const first = block.inlines[0];
        const { fontFamily, fontSize } = first?.kind === "text" || first?.kind === "tab" ? first.style : {};
        const prefixStyle = { fontFamily: fontFamily ?? defaultFontFamily(), ...(fontSize ? { fontSize } : {}) };
        const prefixed = [...splitTextWithControls(prefix, prefixStyle), ...block.inlines];
        paragraphs.push({
          ...block,
          inlines: prefixed,
          preserveEmpty: prefixed.length === 0,
          indentLeft: LIST_INDENT_PX,
          ...(native ? listLayout(listAttrs) : {}),
          list: undefined,
          ...list,
        });
      } else if (block.list) {
        paragraphs.push(block);
      } else {
        paragraphs.push({ ...block, indentLeft: (block.indentLeft ?? 0) + LIST_INDENT_PX });
      }
    });
  });

  return paragraphs;
}

function readImageData(node: JSONContent): ImageData | null {
  const attrs = node.attrs ?? {};
  const match = /^data:(image\/(?:png|jpeg|gif));base64,([a-z0-9+/=\s]+)$/i.exec(toSafeText(attrs.src));
  if (!match) return null;
  const widthPercent = Number(attrs.widthPercent);
  return {
    mime: (match[1] ?? "").toLowerCase() as ImageData["mime"],
    base64: (match[2] ?? "").replaceAll(/\s+/g, ""),
    ...(Number(attrs.widthPt) > 0 && Number(attrs.heightPt) > 0
      ? { widthPt: Number(attrs.widthPt), heightPt: Number(attrs.heightPt) }
      : {}),
    ...(widthPercent > 0 && widthPercent < 100 ? { widthPercent } : {}),
  };
}

function mapImageNode(node: JSONContent): ImageNode | null {
  const image = readImageData(node);
  return image && { kind: "image", alignment: toAlignment(node.attrs?.align), ...image };
}

/** Hücrede ve listede görsel, UYAP'taki gibi paragrafın içinde durur. */
function imageParagraph(image: ImageNode | null, warnings: DocWarning[], path: string): ParagraphNode {
  if (!image) {
    warning(warnings, "UNSUPPORTED_BLOCK", "Bir görsel aktarılamadı. PNG veya JPEG olarak yeniden ekleyin.", path);
    return paragraphFromText("[Görsel]", "image");
  }
  const { alignment, ...inline } = image;
  return { kind: "paragraph", alignment, inlines: [inline], preserveEmpty: false, sourceNodeType: "image" };
}

function mapNodeToBlocks(
  node: JSONContent,
  warnings: DocWarning[],
  path: string,
): BlockNode[] {
  if (
    node.type === "paragraph" ||
    node.type === "heading" ||
    node.type === "codeBlock"
  ) {
    return [mapParagraphNode(node, warnings, path)];
  }

  if (node.type === "table") {
    return [mapTableNode(node, warnings, path)];
  }

  if (node.type === "bulletList" || node.type === "orderedList" || node.type === "taskList") {
    return mapListNode(node, warnings, path);
  }

  if (node.type === "blockquote") {
    return mapNodesToBlocks(node.content, warnings, path);
  }

  if (node.type === "horizontalRule") {
    // Editörde "Sayfa Sonu" düğmesi yatay çizgi ekler.
    return [{ kind: "pageBreak" }];
  }

  if (node.type === "image") {
    const image = mapImageNode(node);
    if (image) return [image];
    warning(warnings, "UNSUPPORTED_BLOCK", "Bir görsel aktarılamadı. PNG veya JPEG olarak yeniden ekleyin.", path);
    return [paragraphFromText("[Görsel]", "image")];
  }

  if (node.type === "text") {
    return [paragraphFromText(toSafeText(node.text), "text")];
  }

  const fallback = collectText(node).trim();
  if (fallback) {
    warning(
      warnings,
      "UNSUPPORTED_BLOCK",
      `Desteklenmeyen bölüm düz metne çevrildi (${node.type ?? "bilinmeyen"}).`,
      path,
    );
    return [paragraphFromText(fallback, node.type ?? "unknown")];
  }

  warning(
    warnings,
    "UNSUPPORTED_BLOCK",
    `Desteklenmeyen bölüm aktarılamadı (${node.type ?? "bilinmeyen"}).`,
    path,
  );
  return [];
}

function mapNodesToBlocks(
  nodes: JSONContent[] | undefined,
  warnings: DocWarning[],
  path: string,
): BlockNode[] {
  const blocks: BlockNode[] = [];

  asArray(nodes).forEach((node, index) => {
    blocks.push(...mapNodeToBlocks(node, warnings, `${path}/content/${index}`));
  });

  return blocks;
}

/** Editör, sayfa ayarlarını belge kökünde `pageMeta` alanında tutar. */
function readPageMeta(content: JSONContent): DocPage | undefined {
  const raw = (content as { pageMeta?: unknown }).pageMeta;
  // Editör varsayılan ayarları null olarak bildirir; alanın hiç olmaması ayarın bilinmediğini gösterir.
  if (raw === null) return { orientation: "portrait", marginPreset: "normal", headerText: "", footerText: "", showPageNumbers: false };
  if (!raw || typeof raw !== "object") return undefined;
  const meta = raw as Record<string, unknown>;
  const margins = readPageMargins(meta.pageMargins);
  return {
    ...(margins ? { margins } : {}),
    orientation: meta.pageOrientation === "landscape" ? "landscape" : "portrait",
    marginPreset:
      meta.pageMarginPreset === "narrow" || meta.pageMarginPreset === "wide"
        ? meta.pageMarginPreset
        : "normal",
    headerText: toSafeText(meta.headerText),
    footerText: toSafeText(meta.footerText),
    showPageNumbers: meta.showPageNumbers === true,
  };
}

export function mapEditorJsonToDocModel(content: JSONContent): DocModel {
  const warnings: DocWarning[] = [];
  if (hasSuggestions(content)) {
    warning(warnings, "SUGGESTIONS_ACCEPTED", "Belgede bekleyen öneriler var. Dosyaya kabul edilmiş hâlleri yazıldı: eklenenler var, silinmesi önerilenler yok.", "doc");
    content = withoutSuggestions(content);
  }
  const root: JSONContent = content.type === "doc"
    ? content
    : {
      type: "doc",
      content: [content],
    };

  const blocks = mapNodesToBlocks(root.content, warnings, "doc");

  if (!blocks.length) {
    warning(
      warnings,
      "EMPTY_DOCUMENT",
      "Belge boş.",
      "doc",
    );
    blocks.push({
      kind: "paragraph",
      alignment: "left",
      inlines: [],
      preserveEmpty: true,
      sourceNodeType: "doc",
    });
  }

  appendFootnotes(blocks);
  const page = readPageMeta(content);
  const source = (content as { udfSource?: UdfSource }).udfSource;
  return {
    schemaVersion: 1,
    blocks,
    warnings,
    ...(page ? { page } : {}),
    ...(source ? { source } : {}),
  };
}

export function mapTiptapNodesToDocModel(nodes: JSONContent[]): DocModel {
  return mapEditorJsonToDocModel({
    type: "doc",
    content: nodes,
  });
}

function paragraphToPlainText(paragraph: ParagraphNode): string {
  if (!paragraph.inlines.length) {
    return "";
  }

  return paragraph.inlines
    .map((inline) => {
      if (inline.kind === "tab") return "\t";
      if (inline.kind === "lineBreak") return "\n";
      if (inline.kind === "image") return "";
      return inline.text;
    })
    .join("");
}

function tableToPlainText(table: TableNode): string {
  return table.rows
    .map((row) => row.cells
      .map((cell) => cell.paragraphs.map((paragraph) => paragraphToPlainText(paragraph)).join("\n"))
      .join("\t"))
    .join("\n");
}

export function docModelToPlainText(docModel: DocModel): string {
  return docModel.blocks
    .map((block) => {
      if (block.kind === "paragraph") {
        return paragraphToPlainText(block);
      }
      if (block.kind === "image" || block.kind === "pageBreak") {
        return "";
      }
      return tableToPlainText(block);
    })
    .join("\n");
}
