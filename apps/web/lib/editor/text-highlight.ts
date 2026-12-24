import type { Editor } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

const highlightKey = new PluginKey<DecorationSet>("text-highlight");

/** Verilen yerleri geçici olarak boyar; belgeye ve dosyalara yazılmaz. */
export function highlightText(editor: Editor, ranges: Array<{ from: number; to: number }>): void {
  if (editor.isDestroyed) return;
  if (!highlightKey.getState(editor.state)) {
    editor.registerPlugin(
      new Plugin<DecorationSet>({
        key: highlightKey,
        state: {
          init: () => DecorationSet.empty,
          apply: (tr, value) => (tr.getMeta(highlightKey) as DecorationSet | undefined) ?? value.map(tr.mapping, tr.doc),
        },
        props: { decorations: (state) => highlightKey.getState(state) },
      }),
    );
  }
  const marks = ranges.map(({ from, to }) => Decoration.inline(from, to, { class: "text-highlight" }));
  editor.view.dispatch(editor.state.tr.setMeta(highlightKey, DecorationSet.create(editor.state.doc, marks)).setMeta("addToHistory", false));
}

export function clearHighlight(editor: Editor): void {
  if (!editor.isDestroyed && highlightKey.getState(editor.state)) editor.unregisterPlugin(highlightKey);
}
