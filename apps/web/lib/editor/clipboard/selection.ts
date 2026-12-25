import type { Editor, JSONContent } from "@tiptap/react";
import type { Slice } from "@tiptap/pm/model";
import { docModelToPlainText, mapTiptapNodesToDocModel } from "../udf/mapEditorToDocModel";
import type { SelectionSnapshot } from "../udf/types";

function asNodeArray(value: unknown): JSONContent[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value as JSONContent[];
}

/**
 * Panoya yazılan düz metin. UYAP Editör panodan yalnız bunu alır; liste numaraları ve tablo sütunları
 * bu yüzden metne yazılır. Tek paragrafın içinden seçilen sözcüklere numara eklenmez.
 */
export function slicePlainText(slice: Slice): string {
  let content = slice.content;
  let depth = 0;
  while (content.childCount === 1 && !content.firstChild!.isTextblock && !content.firstChild!.isLeaf) {
    content = content.firstChild!.content;
    depth += 1;
  }
  const insideOneBlock =
    content.childCount === 1 && content.firstChild!.isTextblock && slice.openStart > depth && slice.openEnd > depth;
  if (insideOneBlock || content.firstChild?.isInline) return slice.content.textBetween(0, slice.content.size, "\n", (leaf) => (leaf.type.name === "footnote" ? "" : "\n"));
  return docModelToPlainText(mapTiptapNodesToDocModel((slice.content.toJSON() ?? []) as JSONContent[]));
}

export function extractSelectionSnapshot(editor: Editor): SelectionSnapshot {
  const { from, to, empty } = editor.state.selection;

  if (empty) {
    const full = editor.getJSON();
    return {
      tiptapNodes: asNodeArray(full.content),
      selectionText: editor.getText(),
    };
  }

  const slice = editor.state.doc.slice(from, to);
  return {
    tiptapNodes: asNodeArray(slice.content.toJSON()),
    selectionText: editor.state.doc.textBetween(from, to, "\n", "\0"),
  };
}
