import { pastedEdges } from "../table/extension";
import { cssColorToHex, cssLengthToPx, parseLineHeight } from "../udf/units";

/** HTML'deki <font size="1..7"> değerlerinin punto karşılığı. */
const FONT_TAG_SIZES_PT = [8, 10, 12, 14, 18, 24, 36];

const ALIGNMENTS = new Set(["left", "center", "right", "justify"]);
const BLOCK_ELEMENTS = "p,h1,h2,h3,h4,h5,h6,div,ul,ol,li,table,blockquote,pre,hr";
const REMOVED_ELEMENTS = "style,script,meta,link,title,xml,iframe,object";

/** Editörün tanıdığı harfli ve Roma rakamlı numaralar; latin adları alpha ile aynıdır. */
const LIST_STYLES: Record<string, string> = {
  "lower-alpha": "lower-alpha",
  "lower-latin": "lower-alpha",
  "upper-alpha": "upper-alpha",
  "upper-latin": "upper-alpha",
  "lower-roman": "lower-roman",
  "upper-roman": "upper-roman",
};
/** <ol type="a"> yazımının karşılığı; büyük ve küçük harf farklıdır. */
const LIST_TYPES: Record<string, string> = { a: "lower-alpha", A: "upper-alpha", i: "lower-roman", I: "upper-roman" };

/** Google Dokümanlar numara biçimini listeye değil maddelerine yazar. */
export function cleanListStyle(listStyle?: string, type?: string | null, itemStyle?: string): Record<string, string> {
  const own = listStyle?.trim().toLowerCase();
  const value = own ? LIST_STYLES[own] : LIST_TYPES[type ?? ""] ?? LIST_STYLES[itemStyle?.trim().toLowerCase() ?? ""];
  return value ? { "list-style-type": value } : {};
}

/** Bir öğenin yalnızca editörün taşıyabildiği biçimlerini bırakır. */
export function cleanBlockStyle(style: Record<string, string>): Record<string, string> {
  const output: Record<string, string> = {};
  const align = style["text-align"]?.toLowerCase();
  if (align && ALIGNMENTS.has(align)) output["text-align"] = align;
  const lineHeight = parseLineHeight(style["line-height"]);
  if (lineHeight) output["line-height"] = String(lineHeight);
  for (const name of ["margin-left", "margin-right", "margin-top", "margin-bottom", "text-indent"]) {
    const px = cssLengthToPx(style[name]);
    if (px && px > 0) output[name] = `${px}px`;
  }
  // Asılı girinti ancak metni sayfanın dışına taşırmıyorsa korunur.
  const indent = cssLengthToPx(style["text-indent"]) ?? 0;
  if (indent < 0 && -indent <= (cssLengthToPx(style["margin-left"]) ?? 0)) {
    output["text-indent"] = `${indent}px`;
  }
  return output;
}

export function cleanInlineStyle(style: Record<string, string>): Record<string, string> {
  const output: Record<string, string> = {};
  if (style["font-family"]) output["font-family"] = style["font-family"];
  const fontSize = cssLengthToPx(style["font-size"]);
  if (fontSize && fontSize > 0) output["font-size"] = `${fontSize}px`;
  for (const name of ["font-weight", "font-style", "text-decoration", "vertical-align"]) {
    if (style[name]) output[name] = style[name];
  }
  const color = cssColorToHex(style.color);
  if (color && color !== "#000000") output.color = color;
  return output;
}

function readStyle(element: HTMLElement): Record<string, string> {
  const style: Record<string, string> = {};
  for (const name of Array.from(element.style)) {
    style[name] = element.style.getPropertyValue(name).trim();
  }
  const decoration = element.style.textDecorationLine || element.style.textDecoration;
  if (decoration) style["text-decoration"] = decoration;
  return style;
}

function writeStyle(element: HTMLElement, style: Record<string, string>) {
  const css = Object.entries(style).map(([name, value]) => `${name}:${value}`).join(";");
  if (css) element.setAttribute("style", css);
  else element.removeAttribute("style");
}

function unwrap(element: Element) {
  element.replaceWith(...Array.from(element.childNodes));
}

/** Paragrafın kendisine yazılmış kalın, eğik, yazı tipi gibi biçimleri içindeki metne taşır. */
function moveTextStyleInside(block: HTMLElement, style: Record<string, string>, doc: Document) {
  if (!Object.keys(style).length || !block.textContent?.trim() || block.querySelector(BLOCK_ELEMENTS)) return;
  const span = doc.createElement("span");
  writeStyle(span, style);
  span.append(...Array.from(block.childNodes));
  block.append(span);
}

function convertFontTag(element: Element, doc: Document) {
  const span = doc.createElement("span");
  const style: Record<string, string> = {};
  const face = element.getAttribute("face");
  if (face) style["font-family"] = face;
  const sizePt = FONT_TAG_SIZES_PT[Number(element.getAttribute("size")) - 1];
  if (sizePt) style["font-size"] = `${sizePt}pt`;
  const color = element.getAttribute("color");
  if (color) style.color = color;
  writeStyle(span, style);
  span.append(...Array.from(element.childNodes));
  element.replaceWith(span);
}

/** Word madde işareti metnini "1.     " yerine "1. " biçiminde bırakır. */
function normalizeWordListMarker(paragraph: HTMLElement) {
  for (const span of Array.from(paragraph.querySelectorAll("span"))) {
    if (!/mso-list\s*:\s*ignore/i.test(span.getAttribute("style") ?? "")) continue;
    const marker = (span.textContent ?? "").replaceAll(/[\s\u00a0]+/g, " ").trim();
    // Word, madde imlerini Symbol ve Wingdings yazı tipindeki özel karakterlerle yazar.
    span.textContent = /^[\p{L}\p{N}(]/u.test(marker) && marker !== "o" ? `${marker} ` : "• ";
    span.removeAttribute("style");
  }
}

/** Word, Google Dokümanlar ve UYAP Editör'den gelen HTML'yi sadeleştirir. */
export function cleanPastedHtml(source: string): string {
  // macOS panosunda "ş" harf ve işaret olarak ayrı gelebilir.
  const html = source.normalize("NFC");
  // Editörün kendi kopyası zaten temizdir; ona dokunmak biçim kaybettirir.
  if (html.includes("data-pm-slice") || html.includes("data-marinantex-udf-fragment")) {
    return html;
  }

  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll(REMOVED_ELEMENTS).forEach((element) => element.remove());

  const comments: Comment[] = [];
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_COMMENT);
  while (walker.nextNode()) comments.push(walker.currentNode as Comment);
  comments.forEach((comment) => comment.remove());

  doc.body.querySelectorAll<HTMLElement>("p").forEach(normalizeWordListMarker);

  for (const element of Array.from(doc.body.querySelectorAll<HTMLElement>("*"))) {
    const tag = element.tagName.toLowerCase();
    if (tag.includes(":")) {
      unwrap(element);
      continue;
    }
    if (tag === "font") {
      convertFontTag(element, doc);
      continue;
    }
    // Google Dokümanlar bütün metni kalın olmayan bir <b> içine koyar.
    if (tag === "b" && /^(normal|400)$/.test(element.style.fontWeight)) {
      unwrap(element);
      continue;
    }
    element.removeAttribute("class");
    element.removeAttribute("lang");

    const style = readStyle(element);
    const align = element.getAttribute("align")?.toLowerCase();
    if (/^(p|h[1-6]|div|li)$/.test(tag)) {
      moveTextStyleInside(element, cleanInlineStyle(style), doc);
      writeStyle(element, cleanBlockStyle({ ...(align ? { "text-align": align } : {}), ...style }));
    } else if (tag === "ol") {
      const item = element.querySelector<HTMLElement>(":scope > li");
      writeStyle(element, cleanListStyle(style["list-style-type"], element.getAttribute("type"), item?.style.listStyleType));
    } else if (tag === "td" || tag === "th") {
      const edges = pastedEdges(element.style);
      const background = cssColorToHex(style["background-color"] ?? element.getAttribute("bgcolor"));
      const vertical = style["vertical-align"];
      writeStyle(element, {
        ...cleanInlineStyle(style),
        ...(background && background !== "#ffffff" ? { "background-color": background } : {}),
        ...(vertical === "middle" || vertical === "bottom" ? { "vertical-align": vertical } : {}),
      });
      if (edges !== undefined) element.dataset.edges = edges;
    } else if (tag !== "img") {
      writeStyle(element, cleanInlineStyle(style));
    }
  }
  return doc.body.innerHTML;
}
