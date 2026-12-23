import type { Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { isDeletedNode as isDeleted } from "./suggestions";
import { findTextMatchRanges, isRangeInsideWindow, toSafeReplaceRanges, type FindOptions, type MatchWindow, type ReplaceRange } from "./find-replace";

export interface FindMatch extends ReplaceRange {
  preview: string;
}

/** Metin paragraf paragraf aranır; bir bölümü kalın veya renkli yazılmış söz de bulunur. */
export function findInDocument(doc: ProseMirrorNode, query: string, options: FindOptions & { selectionWindow?: MatchWindow | null } = {}): FindMatch[] {
  const matches: FindMatch[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    // Görsel ve satır sonu tek karakter sayılır, böylece konumlar belgeyle aynı kalır.
    let text = node.textBetween(0, node.content.size, undefined, "\ufffc");
    // Silinmesi önerilen söz aranmaz; yoksa değiştirme aynı yeri yeniden bulur.
    node.forEach((child, offset) => {
      if (child.isText && isDeleted(child)) text = text.slice(0, offset) + "\ufffc".repeat(child.nodeSize) + text.slice(offset + child.nodeSize);
    });
    for (const range of findTextMatchRanges(text, query, { ...options, locale: "tr" })) {
      const match = { from: pos + 1 + range.from, to: pos + 1 + range.to };
      if (options.selectionWindow && !isRangeInsideWindow(match, options.selectionWindow)) continue;
      matches.push({ ...match, preview: text.slice(Math.max(0, range.from - 20), range.to + 20) });
    }
    return false;
  });
  return matches;
}

/** Bulunan yerlere düz metin yazar, yerine geçtiği yazının biçimi kalır. Hepsi tek adımda geri alınır. */
export function replaceMatches(editor: Editor, matches: ReplaceRange[], text: string, selectionWindow: MatchWindow | null = null): MatchWindow | null {
  const { state, view } = editor;
  const { tr, schema } = state;
  for (const { from, to } of toSafeReplaceRanges(matches)) {
    if (text) tr.replaceWith(from, to, schema.text(text, state.doc.resolve(from + 1).marks()));
    else tr.delete(from, to);
  }
  if (tr.docChanged) view.dispatch(tr);
  return selectionWindow && { from: tr.mapping.map(selectionWindow.from, -1), to: tr.mapping.map(selectionWindow.to, 1) };
}

interface Highlight {
  key: string;
  decorations: DecorationSet;
}

const highlightKey = new PluginKey<Highlight>("find-highlight");
const NONE: Highlight = { key: "", decorations: DecorationSet.empty };

function highlightPlugin() {
  return new Plugin<Highlight>({
    key: highlightKey,
    state: {
      init: () => NONE,
      apply: (tr, value) => (tr.getMeta(highlightKey) as Highlight | undefined) ?? (tr.docChanged ? { key: "", decorations: value.decorations.map(tr.mapping, tr.doc) } : value),
    },
    props: { decorations: (state) => highlightKey.getState(state)?.decorations },
  });
}

/** Bulunan yerleri boyar. Odak arama kutusunda kalır, sıradaki sonuç koyu görünür. */
export function highlightMatches(editor: Editor, matches: ReplaceRange[], active: number): void {
  if (editor.isDestroyed) return;
  if (!highlightKey.getState(editor.state)) {
    if (!matches.length) return;
    editor.registerPlugin(highlightPlugin());
  }
  const key = matches.length ? `${active}:${matches.map(({ from, to }) => `${from}-${to}`).join()}` : "";
  const current = highlightKey.getState(editor.state);
  if (current?.key === key && (key || current.decorations === DecorationSet.empty)) return;
  const { doc, tr } = editor.state;
  const decorations = matches
    .filter(({ to }) => to <= doc.content.size)
    .map(({ from, to }, index) => Decoration.inline(from, to, { "data-find": index === active ? "active" : "", style: `background:${index === active ? "#fb923c" : "#fde68a"};color:#000` }));
  editor.view.dispatch(tr.setMeta(highlightKey, { key, decorations: DecorationSet.create(doc, decorations) } satisfies Highlight).setMeta("addToHistory", false));
}

/** Sonucu seçer ve ekrana getirir; odağı belgeye taşımaz. */
export function revealMatch(editor: Editor, { from, to }: ReplaceRange): void {
  const { state, view } = editor;
  view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, from, to)).setMeta("addToHistory", false));
  const { node } = view.domAtPos(from);
  (node instanceof HTMLElement ? node : node.parentElement)?.scrollIntoView({ block: "center", inline: "nearest" });
}
