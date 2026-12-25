import type { Editor } from "@tiptap/core";
import { Fragment, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { untracked } from "../suggestions";
import { cmToPx } from "../word-tools";
import { ptToPx } from "../udf/units";

export const TOC_TITLE = "İÇİNDEKİLER";
const INDENT_CM: Record<number, number> = { 1: 0, 2: 0.75, 3: 1.5 };

interface Heading {
  level: number;
  text: string;
}
function headings(doc: ProseMirrorNode): Heading[] {
  const found: Heading[] = [];
  doc.forEach((node) => {
    const text = node.type.name === "heading" ? node.textContent.replace(/\s+/g, " ").trim() : "";
    if (text) found.push({ level: Number(node.attrs.level) || 1, text });
  });
  return found;
}

/** Belgedeki içindekiler satırlarının yeri; başlık satırı hariç. */
function tocRange(doc: ProseMirrorNode): { from: number; to: number } | null {
  let range: { from: number; to: number } | null = null;
  doc.forEach((node, pos) => {
    if (!/^toc[1-3]$/.test(String(node.attrs.textType ?? ""))) return;
    if (!range) range = { from: pos, to: pos + node.nodeSize };
    else if (range.to === pos) range.to = pos + node.nodeSize;
  });
  return range;
}
export const hasToc = (doc: ProseMirrorNode) => tocRange(doc) !== null;

function lines(doc: ProseMirrorNode, items: Heading[]): Fragment {
  const { schema } = doc.type;
  const top = Math.min(...items.map((item) => item.level));
  const line = (level: number, text: string) =>
    schema.nodes.paragraph!.create({ textType: `toc${level}`, textAlign: "left", marginLeft: INDENT_CM[level] ? `${cmToPx(INDENT_CM[level])}px` : null, marginBottom: `${ptToPx(2)}px` }, schema.text(text));
  return Fragment.fromArray(items.length ? items.map((item) => line(Math.min(3, item.level - top + 1), item.text)) : [line(1, "Belgede başlık yok.")]);
}

/** Başlıklar değiştiyse içindekiler satırlarını yeniler. */
export function refreshToc(tr: Transaction, before: ProseMirrorNode, after: ProseMirrorNode): boolean {
  const range = tocRange(after);
  if (!range) return false;
  const next = headings(after);
  if (JSON.stringify(next) === JSON.stringify(headings(before))) return false;
  const content = lines(after, next);
  if (after.slice(range.from, range.to).content.eq(content)) return false;
  tr.replaceWith(range.from, range.to, content);
  return true;
}

/** İmleçteki paragrafın önüne içindekiler ekler; belgede varsa onu yeniler. Başlık yoksa `false` döner. */
export function insertToc(editor: Editor): boolean {
  const { state, view } = editor;
  const { doc, selection } = state;
  const items = headings(doc);
  if (!items.length) return false;
  const tr = untracked(state.tr);
  const range = tocRange(doc);
  if (range) tr.replaceWith(range.from, range.to, lines(doc, items));
  else {
    const { paragraph } = state.schema.nodes;
    const bold = state.schema.marks.bold;
    const title = paragraph!.create({ textType: "tocTitle", textAlign: "center", marginBottom: `${ptToPx(6)}px` }, state.schema.text(TOC_TITLE, bold ? [bold.create()] : []));
    const at = selection.$from.depth ? selection.$from.before(1) : selection.from;
    tr.insert(at, Fragment.from(title).append(lines(doc, items)));
  }
  view.dispatch(tr.scrollIntoView());
  view.focus();
  return true;
}
