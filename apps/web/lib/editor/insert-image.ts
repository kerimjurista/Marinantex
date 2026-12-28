import type { Editor } from "@tiptap/core";
import { NodeSelection } from "@tiptap/pm/state";
import { Slice, Fragment } from "@tiptap/pm/model";
import { dropPoint } from "@tiptap/pm/transform";
import type { EditorView } from "@tiptap/pm/view";

/** Ekrandaki noktaya en yakın belge konumu. Kâğıdın kenar boşluğuna veya dışına bırakılan görsel de o satıra gider. */
export function imageDropPosition(view: EditorView, { left, top }: { left: number; top: number }): number {
  const box = view.dom.getBoundingClientRect();
  if (top >= box.bottom) return view.state.doc.content.size;
  const at = view.posAtCoords({ left: Math.min(Math.max(left, box.left + 1), box.right - 1), top: Math.max(top, box.top + 1) });
  return at?.pos ?? view.state.selection.to;
}

/**
 * Görseli ekler ve bittiği yeri döndürür. `at` yoksa imlecin yerine; seçili görselin üstüne yazılmaz, altına konur.
 * Sade görünümde hücredeki görsel yazıyla aynı satırda durur; UDF'ye böyle yazılır.
 */
export function insertImage(editor: Editor, src: string, at: number | null, inlineInTables: boolean): number {
  const { state } = editor;
  const { image, inlineImage } = state.schema.nodes;
  const { selection } = state;
  const from = Math.min(at ?? (selection instanceof NodeSelection ? selection.to : selection.from), state.doc.content.size);
  const $from = state.doc.resolve(from);
  const inTable = Array.from({ length: $from.depth }, ($_, depth) => $from.node(depth + 1)).some((node) => node.type.name === "table");
  if (at === null && !(selection instanceof NodeSelection) && !(inlineInTables && inTable)) {
    editor.chain().focus().setImage({ src }).run();
    return editor.state.selection.to;
  }
  const node = inlineInTables && inTable && inlineImage ? inlineImage.create({ src }) : image!.create({ src });
  const pos = node.isInline ? from : (dropPoint(state.doc, from, new Slice(Fragment.from(node), 0, 0)) ?? from);
  const tr = state.tr.insert(pos, node);
  if (NodeSelection.isSelectable(node)) tr.setSelection(NodeSelection.create(tr.doc, pos));
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus();
  return pos + node.nodeSize;
}
