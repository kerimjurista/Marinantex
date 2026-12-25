import { Extension, type Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { isDeletedNode } from "./suggestions";

export interface TextIssue {
  from: number;
  to: number;
  kind: string;
  message: string;
  suggestions: string[];
}
/** Paragraf metnini denetleyen taraf; sonuç hazır değilse `undefined` verir ve hazır olunca haber eder. */
export interface ProofSource {
  result: (text: string) => TextIssue[] | undefined;
  request: (texts: string[]) => void;
  listen: (listener: () => void) => () => void;
}
/** Belgedeki yeriyle bir hata. */
export interface FoundIssue extends TextIssue {
  text: string;
}

interface ProofState {
  source: ProofSource | null;
  /** Yoksayılan veya kullanıcının sözlüğünde olan sözler çizilmez. */
  skip: (text: string, kind: string) => boolean;
  marks: DecorationSet;
  /** Yazılmakta olan sözcük bitmeden çizilmez. */
  typing: boolean;
}
type ProofMeta = Partial<Pick<ProofState, "source" | "skip">> & { refresh?: true };

const proofKey = new PluginKey<ProofState>("udf-proofing");
const TYPING_PAUSE_MS = 350;

interface BlockText {
  text: string;
  /** Metindeki her parçanın belgedeki yeri; silinmesi önerilen metin atlanır. */
  parts: Array<{ offset: number; pos: number }>;
}

function readBlock(block: ProseMirrorNode, start: number): BlockText {
  let text = "";
  const parts: BlockText["parts"] = [];
  block.forEach((node, offset) => {
    if (isDeletedNode(node)) return;
    parts.push({ offset: text.length, pos: start + offset });
    text += node.isText ? (node.text ?? "") : node.type.name === "hardBreak" ? "\n" : "\uFFFC".repeat(node.nodeSize);
  });
  return { text, parts };
}

function readBlocks(doc: ProseMirrorNode): BlockText[] {
  const blocks: BlockText[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    if (node.content.size) blocks.push(readBlock(node, pos + 1));
    return false;
  });
  return blocks;
}

function place({ parts }: BlockText, offset: number, end: boolean): number {
  let part = parts[0]!;
  for (const next of parts) {
    if (end ? next.offset >= offset : next.offset > offset) break;
    part = next;
  }
  return part.pos + offset - part.offset;
}

function draw(state: EditorState, { source, skip }: Pick<ProofState, "source" | "skip">, before: DecorationSet): DecorationSet {
  if (!source) return DecorationSet.empty;
  const marks: Decoration[] = [];
  for (const block of readBlocks(state.doc)) {
    const issues = source.result(block.text);
    if (!issues) {
      // Sonuç gelene kadar o paragraftaki eski çizgiler kalır, ekran yanıp sönmez.
      const last = block.parts[block.parts.length - 1];
      if (last) marks.push(...before.find(block.parts[0]!.pos, last.pos + block.text.length - last.offset));
      continue;
    }
    for (const issue of issues) {
      const text = block.text.slice(issue.from, issue.to);
      if (skip(text, issue.kind)) continue;
      const found: FoundIssue = { ...issue, text };
      marks.push(Decoration.inline(place(block, issue.from, false), place(block, issue.to, true), { class: "doc-issue", "data-issue": issue.kind }, { issue: found, inclusiveStart: false, inclusiveEnd: false }));
    }
  }
  return DecorationSet.create(state.doc, marks);
}

const toIssue = ({ from, to, spec }: Decoration): FoundIssue => ({ ...(spec as { issue: FoundIssue }).issue, from, to });

/** Yazım ve noktalama hatalarının altını çizer. Çizgiler belgeye ve dosyalara yazılmaz. */
export const Proofing = Extension.create({
  name: "proofing",
  addProseMirrorPlugins() {
    let timer: number | undefined;
    let stopListening: (() => void) | undefined;
    const send = (view: EditorView, meta: ProofMeta) => view.dispatch(view.state.tr.setMeta(proofKey, meta).setMeta("addToHistory", false));
    const check = (view: EditorView) => {
      const source = proofKey.getState(view.state)?.source;
      if (!source || view.isDestroyed) return;
      source.request(readBlocks(view.state.doc).map(({ text }) => text));
      send(view, { refresh: true });
    };
    return [
      new Plugin<ProofState>({
        key: proofKey,
        state: {
          init: () => ({ source: null, skip: () => false, marks: DecorationSet.empty, typing: false }),
          apply(tr, value, _before, state) {
            const meta = tr.getMeta(proofKey) as ProofMeta | undefined;
            const typing = tr.docChanged ? true : tr.selectionSet ? false : value.typing;
            const marks = tr.docChanged ? value.marks.map(tr.mapping, tr.doc) : value.marks;
            if (!meta) return tr.docChanged || typing !== value.typing ? { ...value, marks, typing } : value;
            const next = { ...value, ...meta, typing };
            return { source: next.source, skip: next.skip, typing, marks: draw(state, next, marks) };
          },
        },
        props: {
          decorations(state) {
            const value = proofKey.getState(state);
            if (!value?.source) return null;
            const { from, empty } = state.selection;
            if (!value.typing || !empty) return value.marks;
            const current = value.marks.find(from, from).filter((mark) => mark.to === from);
            return current.length ? value.marks.remove(current) : value.marks;
          },
        },
        view: () => ({
          update(view, before) {
            const value = proofKey.getState(view.state);
            const old = proofKey.getState(before);
            if (value?.source !== old?.source) {
              stopListening?.();
              stopListening = value?.source?.listen(() => !view.isDestroyed && send(view, { refresh: true }));
            }
            if (!value?.source || (view.state.doc === before.doc && value.source === old?.source)) return;
            window.clearTimeout(timer);
            timer = window.setTimeout(() => !view.isDestroyed && check(view), value.source === old?.source ? TYPING_PAUSE_MS : 0);
          },
          destroy() {
            window.clearTimeout(timer);
            stopListening?.();
          },
        }),
      }),
    ];
  },
});

/** `null` verilirse denetim kapanır ve çizgiler kalkar. */
export function setProofing(editor: Editor, source: ProofSource | null, skip: ProofState["skip"]): void {
  editor.view.dispatch(editor.state.tr.setMeta(proofKey, { source, skip } satisfies ProofMeta).setMeta("addToHistory", false));
}

export function listIssues(state: EditorState): FoundIssue[] {
  return (proofKey.getState(state)?.marks.find() ?? []).map(toIssue).sort((a, b) => a.from - b.from);
}

export function issueAt(state: EditorState, pos: number): FoundIssue | null {
  const [mark] = proofKey.getState(state)?.marks.find(pos, pos) ?? [];
  return mark ? toIssue(mark) : null;
}

/** İmleçten sonraki hatayı seçer; sona gelince baştan başlar. */
export function selectNextIssue(editor: Editor): FoundIssue | null {
  const issues = listIssues(editor.state);
  const { from, to } = editor.state.selection;
  const next = issues.find((issue) => issue.from > from || (issue.from === from && issue.to > to)) ?? issues[0];
  if (!next) return null;
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, next.from, next.to)).scrollIntoView());
  return next;
}

/** Hatalı yerin yazısını biçimini koruyarak değiştirir. */
export function fixIssue(editor: Editor, { from, to, text }: FoundIssue, replacement: string): boolean {
  const { state, view } = editor;
  if (!editor.isEditable || !issueAt(state, from) || state.doc.textBetween(from, to, "\n", "\uFFFC").length < text.length) return false;
  const tr = state.tr.insertText(replacement, from, to);
  tr.setSelection(TextSelection.near(tr.doc.resolve(tr.mapping.map(to))));
  view.dispatch(tr.scrollIntoView());
  view.focus();
  return true;
}

/** Denetlenen paragraf; `start` ve `end` hatanın paragraf metnindeki yeridir. */
export interface ProofBlock {
  from: number;
  to: number;
  text: string;
  issues: Array<FoundIssue & { start: number; end: number }>;
  /** Sonucu henüz gelmedi. */
  waiting: boolean;
}

/** Seçilen, seçim yoksa imlecin bulunduğu paragraflar; `all` ise bütün belge. */
export function listProofBlocks(state: EditorState, all: boolean): ProofBlock[] {
  const { source = null, skip = () => false } = proofKey.getState(state) ?? {};
  const { ranges } = state.selection;
  return readBlocks(state.doc).flatMap((block) => {
    const from = place(block, 0, false);
    const to = place(block, block.text.length, true);
    if (!block.text.trim() || !(all || ranges.some(({ $from, $to }) => $from.pos <= to && $to.pos >= from))) return [];
    const found = source?.result(block.text);
    const issues = (found ?? []).flatMap((issue) => {
      const text = block.text.slice(issue.from, issue.to);
      return skip(text, issue.kind) ? [] : [{ ...issue, text, start: issue.from, end: issue.to, from: place(block, issue.from, false), to: place(block, issue.to, true) }];
    });
    return [{ from, to, text: block.text, issues, waiting: Boolean(source) && !found }];
  });
}

/** Düzeltmelerin hepsini tek adımda, biçimi koruyarak işler; Ctrl+Z hepsini birden geri alır. */
export function applyFixes(editor: Editor, fixes: Array<Pick<FoundIssue, "from" | "to"> & { replacement: string }>): boolean {
  if (!editor.isEditable || !fixes.length) return false;
  const { tr } = editor.state;
  for (const { from, to, replacement } of [...fixes].sort((a, b) => b.from - a.from)) tr.insertText(replacement, from, to);
  tr.setSelection(TextSelection.near(tr.doc.resolve(tr.mapping.map(Math.max(...fixes.map(({ to }) => to))))));
  editor.view.dispatch(tr);
  return true;
}

export interface TextBlock {
  text: string;
  place: (offset: number, end: boolean) => number;
}

/** Verilen aralıktaki, aralık yoksa bütün belgedeki metin ve yerleri; yarım seçilen paragrafın yalnız seçili bölümü alınır. */
export function listTextBlocks(state: EditorState, range?: { from: number; to: number }): TextBlock[] {
  return readBlocks(state.doc).flatMap((block) => {
    if (!range) return block.parts.length ? [{ text: block.text, place: (offset: number, end: boolean) => place(block, offset, end) }] : [];
    const offsets = Array.from({ length: block.text.length }, (_, offset) => offset).filter((offset) => {
      const at = place(block, offset, false);
      return at >= range.from && at < range.to;
    });
    const start = offsets[0];
    if (start === undefined) return [];
    return [{ text: block.text.slice(start, offsets[offsets.length - 1]! + 1), place: (offset: number, end: boolean) => place(block, start + offset, end) }];
  });
}
