import { defaultFontFamily, normalizeFontFamily } from "../udf/font-normalization";
import { docModelToPlainText } from "../udf/mapEditorToDocModel";
import { INLINE_IMAGE_MAX_PT, resolveImageSize } from "../udf/imageSize";
import { ptToPx } from "../udf/units";
import { ALL_EDGES } from "../udf/tableLayout";
import { contentWidthPt, expandTable } from "../udf/xmlBuilder";
import type { DocModel, InlineStyle, ParagraphNode, TableCellNode } from "../udf/types";

export type ClipboardRenderProfile = "uyap" | "internal";

function esc(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function styleToCss(style: InlineStyle, profile: ClipboardRenderProfile): string {
  const css: string[] = [];
  const normalizedFont = normalizeFontFamily(style.fontFamily);

  if (profile === "uyap") {
    css.push(`font-family:${normalizedFont.normalized}`);
  } else {
    css.push(`font-family:${style.fontFamily || defaultFontFamily()}`);
  }

  if (typeof style.fontSize === "number" && Number.isFinite(style.fontSize)) {
    css.push(`font-size:${Math.max(8, Math.round(style.fontSize))}px`);
  }
  if (style.bold) css.push("font-weight:700");
  if (style.italic) css.push("font-style:italic");
  const decorations = [style.underline && "underline", style.strike && "line-through"].filter(Boolean);
  if (decorations.length) css.push(`text-decoration:${decorations.join(" ")}`);
  if (style.superscript) css.push("vertical-align:super");
  if (style.subscript) css.push("vertical-align:sub");
  if (style.color) css.push(`color:${style.color}`);
  if (style.background) css.push(`background-color:${style.background}`);

  return css.join(";");
}

function renderParagraph(
  paragraph: ParagraphNode,
  profile: ClipboardRenderProfile,
): string {
  const paragraphStyle = [
    `margin:${paragraph.spaceBefore ?? 0}px ${paragraph.indentRight ?? 0}px ${paragraph.spaceAfter ?? 8}px ${paragraph.indentLeft ?? 0}px`.replaceAll(/\b0px/g, "0"),
    `line-height:${paragraph.lineHeight ?? 1.5}`,
    `text-align:${paragraph.alignment}`,
    ...(paragraph.firstLineIndent ? [`text-indent:${paragraph.firstLineIndent}px`] : []),
  ].join(";");

  if (!paragraph.inlines.length) {
    return `<p style="${paragraphStyle}">&nbsp;</p>`;
  }

  const inlineHtml = paragraph.inlines
    .map((inline) => {
      if (inline.kind === "lineBreak") {
        return "<br />";
      }
      if (inline.kind === "image") {
        const size = resolveImageSize(inline, INLINE_IMAGE_MAX_PT);
        const sizeAttrs = size ? ` width="${Math.round(ptToPx(size.width))}" height="${Math.round(ptToPx(size.height))}"` : "";
        return `<img src="data:${inline.mime};base64,${inline.base64}"${sizeAttrs} style="display:inline;vertical-align:baseline" />`;
      }
      if (inline.kind === "tab") {
        const css = styleToCss(inline.style, profile);
        return `<span style="${css};white-space:pre;">&nbsp;&nbsp;&nbsp;&nbsp;</span>`;
      }
      const css = styleToCss(inline.style, profile);
      return `<span style="${css}">${esc(inline.text)}</span>`;
    })
    .join("");

  return `<p style="${paragraphStyle}">${inlineHtml}</p>`;
}

const EDGE_SIDES = [["t", "top"], ["r", "right"], ["b", "bottom"], ["l", "left"]] as const;

function renderCell(
  cell: TableCellNode,
  profile: ClipboardRenderProfile,
  bordered: boolean,
): string {
  const edges = cell.edges ?? (bordered ? ALL_EDGES : "");
  const borders = EDGE_SIDES.map(([edge, side]) => `border-${side}:${edges.includes(edge) ? "1px solid #000" : "none"}`);
  const cellStyle = [
    ...(edges === ALL_EDGES ? ["border:1px solid #000"] : borders),
    "padding:3px 7px",
    `vertical-align:${cell.verticalAlign ?? "top"}`,
    ...(cell.background ? [`background-color:${cell.background}`] : []),
  ].join(";");

  const spanAttrs: string[] = [];
  if (profile === "internal") {
    if (cell.colSpan > 1) spanAttrs.push(`colspan="${cell.colSpan}"`);
    if (cell.rowSpan > 1) spanAttrs.push(`rowspan="${cell.rowSpan}"`);
  }

  const html = cell.paragraphs.map((paragraph) => renderParagraph(paragraph, profile)).join("");
  const attrs = spanAttrs.length ? ` ${spanAttrs.join(" ")}` : "";
  return `<td${attrs} style="${cellStyle}">${html}</td>`;
}

function renderTable(docModel: DocModel, profile: ClipboardRenderProfile): string[] {
  const output: string[] = [];

  for (const block of docModel.blocks) {
    if (block.kind === "paragraph") {
      output.push(renderParagraph(block, profile));
      continue;
    }
    if (block.kind === "image") {
      const size = resolveImageSize(block, contentWidthPt(docModel));
      const sizeAttrs = size ? ` width="${Math.round(ptToPx(size.width))}" height="${Math.round(ptToPx(size.height))}"` : "";
      output.push(`<p style="text-align:${block.alignment}"><img src="data:${block.mime};base64,${block.base64}"${sizeAttrs} /></p>`);
      continue;
    }
    if (block.kind === "pageBreak") {
      output.push("<hr />");
      continue;
    }

    const tableStyle = [
      "border-collapse:collapse",
      "width:100%",
      "table-layout:fixed",
      "margin:0 0 10px 0",
    ].join(";");

    // UYAP profili birleşik hücre yazmaz; boş hücreler sütunların kaymasını önler.
    const tableRows =
      profile === "uyap"
        ? expandTable(block).map((cells) => cells.map((paragraphs) => ({ kind: "tableCell" as const, colSpan: 1, rowSpan: 1, paragraphs })))
        : block.rows.map((row) => row.cells);
    const rows = tableRows
      .map((row, rowIndex) => {
        const cells = row.map((cell) => renderCell(cell, profile, block.border !== "none")).join("");
        const height = block.rows[rowIndex]?.height;
        return `<tr${height ? ` style="height:${height}px"` : ""}>${cells}</tr>`;
      })
      .join("");

    output.push(`<table style="${tableStyle}"><tbody>${rows}</tbody></table>`);
  }

  return output;
}

export function renderClipboardHtml(
  docModel: DocModel,
  profile: ClipboardRenderProfile,
): string {
  const wrapperStyle = [
    `font-family:${defaultFontFamily()}`,
    "font-size:16px",
    "line-height:1.5",
    "color:#111",
  ].join(";");

  const body = renderTable(docModel, profile).join("");
  if (profile === "internal") {
    return `<div data-marinantex-udf-fragment="1" style="${wrapperStyle}">${body}</div>`;
  }
  return `<div style="${wrapperStyle}">${body}</div>`;
}

export function renderUyapCompatibleHtml(docModel: DocModel): string {
  return renderClipboardHtml(docModel, "uyap");
}

export function renderInternalClipboardHtml(docModel: DocModel): string {
  return renderClipboardHtml(docModel, "internal");
}

export function docModelPlainText(docModel: DocModel): string {
  return docModelToPlainText(docModel);
}
