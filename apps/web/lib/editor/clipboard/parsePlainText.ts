import { Fragment, Slice, type Mark, type ResolvedPos } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";

/**
 * Düz metin (UYAP Editör, Not Defteri, PDF) imleçteki yazı ve paragraf biçimiyle yapışır.
 * Tek satır cümlenin içine girer; boş satırlar korunur.
 */
export function parsePlainText(text: string, $context: ResolvedPos, _plain?: boolean, view?: EditorView): Slice {
  const normalized = text.replace(/\r\n?/g, "\n");
  const lines = normalized.replace(/^([^\n]+)\n$/, "$1").split("\n");
  const { schema } = $context.doc.type;
  const paragraph = schema.nodes.paragraph!;
  const attrs = $context.parent.type === paragraph ? $context.parent.attrs : null;
  const marks: readonly Mark[] = (view?.state.storedMarks ?? $context.marks()).filter((mark) => mark.type.name !== "link" && mark.type.name !== "comment");
  const blocks = lines.map((line) => paragraph.create(attrs, line ? schema.text(line, marks) : null));
  return new Slice(Fragment.from(blocks), 1, 1);
}
