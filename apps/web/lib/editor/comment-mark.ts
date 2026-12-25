import { Mark, type Editor, type JSONContent } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { TextSelection } from "@tiptap/pm/state";
import { withoutSuggestions } from "./suggestions";
import { selectedBlocks, wordParts } from "./word-tools";

export interface TextComment {
  id: string;
  body: string;
  createdAt: string;
  /** Yorumun durduğu metin ve yeri. */
  quote: string;
  from: number;
  to: number;
}

/**
 * Metne bağlı yorum. Yalnız taslakta durur: UDF, PDF ve Word'e yazılmaz. Panoya giden HTML'de
 * yorumun metni bulunmaz; kopyalanan yazı başka yere yorumsuz yapışır.
 */
export const CommentMark = Mark.create({
  name: "comment",
  inclusive: false,
  excludes: "",
  addAttributes() {
    return {
      id: { default: null },
      body: { default: "", rendered: false },
      createdAt: { default: "", rendered: false },
    };
  },
  renderHTML({ HTMLAttributes }) {
    return ["span", { class: "doc-comment", "data-comment": String(HTMLAttributes.id ?? "") }, 0];
  },
});

/** Yorumlar belgedeki sırasıyla; biçimle bölünen metin tek yorum sayılır. */
export function listComments(doc: ProseMirrorNode): TextComment[] {
  const found = new Map<string, TextComment>();
  doc.descendants((node, pos) => {
    if (!node.isInline) return;
    for (const mark of node.marks) {
      if (mark.type.name !== "comment") continue;
      const { id, body, createdAt } = mark.attrs as { id: string; body: string; createdAt: string };
      const known = found.get(id);
      if (known) known.to = pos + node.nodeSize;
      else found.set(id, { id, body, createdAt, quote: "", from: pos, to: pos + node.nodeSize });
    }
  });
  return [...found.values()].map((comment) => ({ ...comment, quote: doc.textBetween(comment.from, comment.to, " ", " ").trim() }));
}

/** Seçim, seçim yoksa imleçteki sözcük; imleç sözcükte değilse paragrafın tamamı. */
function commentParts({ state }: Editor): { from: number; to: number }[] {
  const parts = wordParts(state);
  return parts.length ? parts : selectedBlocks(state).map(({ node, pos }) => ({ from: pos + 1, to: pos + 1 + node.content.size }));
}

/** Yorum yazılacak metin. */
export function commentTarget(editor: Editor): string {
  return commentParts(editor)
    .map(({ from, to }) => editor.state.doc.textBetween(from, to, " ", " "))
    .join(" ")
    .trim();
}

export function addComment(editor: Editor, body: string): string | null {
  const { state, view } = editor;
  const type = state.schema.marks.comment;
  const parts = commentParts(editor).filter(({ from, to }) => to > from);
  if (!type || !parts.length || !commentTarget(editor)) return null;
  const id = crypto.randomUUID();
  const { tr } = state;
  for (const { from, to } of parts) tr.addMark(from, to, type.create({ id, body, createdAt: new Date().toISOString() }));
  view.dispatch(tr);
  return id;
}

/** `body` verilirse yorumu değiştirir, verilmezse siler. */
export function changeComment(editor: Editor, id: string, body?: string): void {
  const { state, view } = editor;
  const { tr } = state;
  state.doc.descendants((node, pos) => {
    const mark = node.marks.find((item) => item.type.name === "comment" && item.attrs.id === id);
    if (!mark) return;
    tr.removeMark(pos, pos + node.nodeSize, mark);
    if (body !== undefined) tr.addMark(pos, pos + node.nodeSize, mark.type.create({ ...mark.attrs, body }));
  });
  if (tr.docChanged) view.dispatch(tr);
}

export function showComment(editor: Editor, { from, to }: Pick<TextComment, "from" | "to">): void {
  const { state, view } = editor;
  view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, from, to)));
  // Yazıya hiç tıklanmadıysa ProseMirror sayfayı kaydırmaz; yer doğrudan gösterilir.
  const { node } = view.domAtPos(from, 1);
  (node instanceof Element ? node : node.parentElement)?.scrollIntoView({ block: "center" });
}

/** Şablon ve hazır paragraf başka belgede kullanılır; yorumlar oraya geçmez, öneriler kabul edilmiş sayılır. */
export function withoutComments(content: JSONContent): JSONContent {
  return dropComments(withoutSuggestions(content));
}

function dropComments(content: JSONContent): JSONContent {
  const { marks, ...rest } = content;
  const kept = marks?.filter((mark) => mark.type !== "comment");
  return { ...rest, ...(kept?.length ? { marks: kept } : {}), ...(content.content ? { content: content.content.map(dropComments) } : {}) };
}
