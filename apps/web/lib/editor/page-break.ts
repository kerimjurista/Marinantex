import type { Editor } from "@tiptap/core";
import { TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";

/**
 * İmlecin yerinde yeni sayfaya geçer. Cümle ortasında paragrafı ikiye böler, boş satır bırakmaz;
 * paragraf sonunda yeni sayfada boş paragraf açar. Seçili metin silinmez, sayfa seçimin önünden bölünür.
 */
export function pageBreakTransaction(state: EditorState): Transaction {
  const { tr, schema } = state;
  const { $from } = state.selection;
  const marks = state.storedMarks ?? $from.marks();
  let boundary: number;
  if ($from.depth === 0) {
    boundary = $from.pos;
  } else {
    const inside = $from.parentOffset > 0;
    let at = $from.pos;
    let depth = $from.depth;
    // Paragrafın başındaysa bölünmez; liste maddesinin başındaysa liste önceki maddeden ayrılır.
    if (!inside) {
      do {
        at = $from.before(depth);
        depth -= 1;
      } while (depth > 0 && $from.index(depth) === 0);
    }
    if (depth > 0) tr.split(at, depth);
    boundary = at + depth;

    const list = $from.node(1);
    const items = $from.depth > 1 ? $from.index(1) + (inside ? 1 : 0) : 0;
    if (items && list.type.name === "orderedList") tr.setNodeMarkup(boundary, undefined, { ...list.attrs, start: Number(list.attrs.start ?? 1) + items });
    // Başlığın sonundan geçilince yeni sayfa başlık yazısıyla başlamaz.
    if (inside && $from.depth === 1 && $from.parentOffset === $from.parent.content.size && $from.parent.type.name === "heading") {
      tr.setNodeMarkup(boundary, schema.nodes.paragraph);
    }
  }
  tr.insert(boundary, schema.nodes.horizontalRule!.create());
  tr.setSelection(TextSelection.near(tr.doc.resolve(boundary + 1)));
  if ($from.parent.type.name === "paragraph") tr.ensureMarks(marks);
  return tr.scrollIntoView();
}

/** Tablonun içindeyse bir şey yapmaz ve `false` döner. */
export function insertPageBreak(editor: Editor): boolean {
  if (editor.isActive("table")) return false;
  editor.view.dispatch(pageBreakTransaction(editor.state));
  editor.commands.focus();
  return true;
}
