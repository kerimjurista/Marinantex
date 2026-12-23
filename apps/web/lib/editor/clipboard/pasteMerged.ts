import type { Editor } from "@tiptap/core";
import { formatFor, selectedBlocks, type BlockFormat } from "../word-tools";

const EMPHASIS = ["font-weight", "font-style", "text-decoration", "text-decoration-line", "vertical-align"];
const LOOK_ATTRIBUTES = ["class", "align", "face", "size", "color", "bgcolor", "width", "height", "data-pm-slice"];
const BLOCK_ATTRIBUTES = ["textAlign", "lineHeight", "marginTop", "marginBottom", "marginLeft", "marginRight", "textIndent", "tabStops"] as const;

/** Kalın, italik, altı çizili, liste ve tablo kalır; yazı tipi, boyut, renk ve paragraf ölçüleri atılır. */
export function keepEmphasis(html: string, headings = false): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const element of Array.from(doc.body.querySelectorAll<HTMLElement>("*"))) {
    if (!headings && /^H[1-6]$/.test(element.tagName)) {
      const paragraph = doc.createElement("p");
      paragraph.append(...Array.from(element.childNodes));
      element.replaceWith(paragraph);
      continue;
    }
    if (element.tagName === "MARK") {
      element.replaceWith(...Array.from(element.childNodes));
      continue;
    }
    const kept = EMPHASIS.map((name) => [name, element.style.getPropertyValue(name)] as const).filter(([, value]) => value);
    if (element.tagName !== "IMG") for (const name of LOOK_ATTRIBUTES) element.removeAttribute(name);
    element.removeAttribute("style");
    if (kept.length) element.setAttribute("style", kept.map(([name, value]) => `${name}:${value}`).join(";"));
  }
  return doc.body.innerHTML;
}

/** Word'deki "Biçimlendirmeyi birleştir": yapışan metin, imleçteki yazının tipini, boyutunu ve paragraf biçimini alır. */
export function pasteMerged(editor: Editor, html: string, headings = false): void {
  const { state, view } = editor;
  const { $from, from } = state.selection;
  const look = (state.storedMarks ?? $from.marks()).filter((mark) => mark.type.name === "textStyle" || mark.type.name === "highlight");
  const format = Object.fromEntries(BLOCK_ATTRIBUTES.map((name) => [name, $from.parent.attrs[name] ?? null])) as BlockFormat;
  view.pasteHTML(keepEmphasis(html, headings));

  const next = editor.state;
  const to = Math.max(from, next.selection.to);
  const { tr } = next;
  for (const mark of look) tr.addMark(from, to, mark);
  const pasted = selectedBlocks({ doc: next.doc, selection: { ranges: [{ $from: next.doc.resolve(from), $to: next.doc.resolve(to) }] } });
  for (const block of pasted) {
    if (block.node.type.name === "paragraph") tr.setNodeMarkup(block.pos, undefined, { ...block.node.attrs, ...formatFor(block, format) });
  }
  if (tr.docChanged) view.dispatch(tr);
}
