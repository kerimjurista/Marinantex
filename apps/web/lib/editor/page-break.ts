import type { Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";

const isItem = (node: ProseMirrorNode) => node.type.name === "listItem" || node.type.name === "taskItem";

/**
 * Alt maddeden bölünen listenin yeni sayfaya geçen bölümü. Madde paragrafla başlamak zorunda olduğu için
 * alt liste tek başına yazılır, üst liste kaldığı numaradan onun ardından sürer.
 */
function nestedRemainder({ selection: { $from } }: EditorState, inside: boolean): ProseMirrorNode[] {
  let head = [$from.parent.cut($from.parentOffset)];
  // Başından bölünen madde bütünüyle geçer ve numarası değişmez.
  let whole = !inside;
  for (let depth = $from.depth - 1; depth > 0; depth -= 1) {
    const node = $from.node(depth);
    const index = $from.index(depth);
    const rest: ProseMirrorNode[] = [];
    node.forEach((child, _offset, at) => {
      if (at > index) rest.push(child);
    });
    if (isItem(node)) {
      const children = [...head, ...rest];
      whole &&= index === 0;
      head = children[0]?.type.name === "paragraph" ? [node.type.create(node.attrs, children)] : children;
      continue;
    }
    const continues = head[0] !== undefined && isItem(head[0]);
    const items = continues ? [...head, ...rest] : rest;
    const start = Number(node.attrs.start ?? 1) + index + (continues && whole ? 0 : 1);
    whole &&= index === 0;
    const list = items.length ? [node.type.create(node.type.name === "orderedList" ? { ...node.attrs, start } : node.attrs, items)] : [];
    head = continues ? list : [...head, ...list];
  }
  return head;
}

/**
 * İmlecin yerinde yeni sayfaya geçer. Cümle ortasında paragrafı ikiye böler, boş satır bırakmaz;
 * paragraf sonunda yeni sayfada boş paragraf açar. Seçili metin silinmez, sayfa seçimin önünden bölünür.
 */
export function pageBreakTransaction(state: EditorState): Transaction {
  const { tr, schema } = state;
  const { $from } = state.selection;
  const marks = state.storedMarks ?? $from.marks();
  let boundary: number;
  let nested = false;
  for (let depth = $from.depth - 1; depth > 0; depth -= 1) nested ||= isItem($from.node(depth)) && $from.index(depth) > 0;
  if (nested) {
    const blocks = nestedRemainder(state, $from.parentOffset > 0);
    // Alt maddenin başındaysa madde bütünüyle geçer, önceki sayfada boş madde kalmaz.
    let at = $from.pos;
    for (let depth = $from.depth; depth > 1 && at === $from.start(depth); depth -= 1) at = $from.before(depth);
    tr.delete(at, $from.end(1));
    boundary = tr.mapping.map($from.after(1));
    tr.insert(boundary, blocks);
  } else if ($from.depth === 0) {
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
  // Seçim tablodan dışarı taşabilir; bölünecek yer seçimin başıdır.
  const { $from } = editor.state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) if ($from.node(depth).type.spec.tableRole) return false;
  editor.view.dispatch(pageBreakTransaction(editor.state));
  editor.commands.focus();
  return true;
}

/** İmleçteki paragrafın hemen önünde sayfa sonu var mı; tabloda ve listede sorulmaz (`null`). */
export function pageBreakBefore({ doc, selection: { $from } }: EditorState): boolean | null {
  if ($from.depth !== 1) return null;
  const index = $from.index(0);
  return index > 0 && doc.child(index - 1).type.name === "horizontalRule";
}

/** Paragrafı yeni sayfadan başlatır veya önündeki sayfa sonunu kaldırır. */
export function togglePageBreakBefore(editor: Editor): void {
  const { state, view } = editor;
  const has = pageBreakBefore(state);
  if (has === null) return;
  const at = state.selection.$from.before(1);
  view.dispatch(has ? state.tr.delete(at - 1, at) : state.tr.insert(at, state.schema.nodes.horizontalRule!.create()));
  view.focus();
}
