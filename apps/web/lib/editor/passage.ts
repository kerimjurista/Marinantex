import type { Editor } from "@tiptap/core";
import { Fragment, type Mark, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { compareWords } from "./review/compareDocuments";
import { selectedBlocks, selectedParts } from "./word-tools";

const FIRST_OBJECT = 0xe000;
const MAX_OBJECTS = 6000;
const isObject = (char: string) => char >= "\ue000" && char <= "\uf8ff";

export interface PassageLine {
  text: string;
  /** Satır sonu, sekme ve görsel gibi öğeler; metinde sırayla \uE000'den başlayan işaretlerle durur. */
  objects: { char: string; node: ProseMirrorNode }[];
}

/** Belgenin yapay zekâ ile düzenlenen bölümü. Boş paragraflar atlanır. */
export interface Passage {
  lines: PassageLine[];
}

interface Range {
  from: number;
  to: number;
}

const passageKey = new PluginKey<Range[]>("passage");

/** İşaretli bölüm yazı yazıldıkça kayar ve ekranda gölgeli görünür. */
function passagePlugin(ranges: Range[]) {
  return new Plugin<Range[]>({
    key: passageKey,
    state: {
      init: () => ranges,
      apply: (tr, value) => (tr.docChanged ? value.map(({ from, to }) => ({ from: tr.mapping.map(from, 1), to: Math.max(tr.mapping.map(from, 1), tr.mapping.map(to, -1)) })) : value),
    },
    props: {
      decorations: (state) =>
        DecorationSet.create(
          state.doc,
          (passageKey.getState(state) ?? []).filter(({ from, to }) => to > from).map(({ from, to }) => Decoration.inline(from, to, { class: "passage-mark" })),
        ),
    },
  });
}

const clip = (node: ProseMirrorNode, from: number, to: number) => node.cut(Math.max(0, from), Math.min(node.nodeSize, to));

function readLine(doc: ProseMirrorNode, { from, to }: Range, firstObject: number): PassageLine {
  const objects: PassageLine["objects"] = [];
  let text = "";
  const addObject = (node: ProseMirrorNode) => {
    const char = String.fromCharCode(firstObject + objects.length);
    objects.push({ char, node });
    text += char;
  };
  doc.nodesBetween(from, to, (node, pos) => {
    // Silinmesi önerilen metin düzeltmeye katılmaz, yerinde kalır.
    if (node.isText && node.marks.some((mark) => mark.type.name === "suggestDelete")) addObject(clip(node, from - pos, to - pos));
    else if (node.isText) {
      const start = Math.max(from, pos) - pos;
      const end = Math.min(to, pos + node.nodeSize) - pos;
      // Belgede bu aralıktan bir karakter varsa o da öğe gibi taşınır.
      for (const char of (node.text ?? "").slice(start, end).split("")) {
        if (char === "\t" || isObject(char)) addObject(node.type.schema.text(char, node.marks));
        else text += char;
      }
    } else if (node.isInline) addObject(node);
    return true;
  });
  return { text, objects };
}

function readLines(doc: ProseMirrorNode, ranges: Range[]): PassageLine[] {
  let count = 0;
  return ranges.map((range) => {
    const line = readLine(doc, range, FIRST_OBJECT + count);
    count += line.objects.length;
    return line;
  });
}

function lineRanges(state: EditorState): Range[] {
  return (state.selection.empty ? selectedBlocks(state).map(({ node, pos }) => ({ from: pos + 1, to: pos + 1 + node.content.size })) : selectedParts(state))
    .map(({ from, to }) => ({ from, to }))
    .filter(({ from, to }) => to > from && state.doc.textBetween(from, to, "\n", "").trim());
}

/** Seçili metni, seçim yoksa imlecin bulunduğu paragrafı işaretler. Metin yoksa boş bölüm döner. */
export function markPassage(editor: Editor): Passage {
  releasePassage(editor);
  const ranges = lineRanges(editor.state);
  // Boş paragrafta eklenecek metnin yeri imleçtir.
  const { from } = editor.state.selection;
  editor.registerPlugin(passagePlugin(ranges.length ? ranges : [{ from, to: from }]));
  const lines = ranges.length ? readLines(editor.state.doc, ranges) : [];
  return { lines: lines.reduce((sum, line) => sum + line.objects.length, 0) > MAX_OBJECTS ? [] : lines };
}

export function releasePassage(editor: Editor): void {
  if (!editor.isDestroyed && passageKey.getState(editor.state)) editor.unregisterPlugin(passageKey);
}

/** İşaretli bölümün çevresindeki metin; yapay zekâ konuyu buradan anlar. */
export function textAround(editor: Editor, limit: number): string {
  const ranges = passageKey.getState(editor.state);
  const first = ranges?.[0];
  const last = ranges?.[ranges.length - 1];
  if (!first || !last) return "";
  const { doc } = editor.state;
  const before = doc.textBetween(0, first.from, "\n", " ").trim();
  const after = doc.textBetween(last.to, doc.content.size, "\n", " ").trim();
  return [before.slice(-Math.ceil(limit * 0.7)), after.slice(0, Math.floor(limit * 0.3))].filter(Boolean).join("\n[...]\n");
}

function pieces(text: string, marks: readonly Mark[], objects: Map<string, ProseMirrorNode>, state: EditorState): ProseMirrorNode[] {
  return (text.match(/[\uE000-\uF8FF]|[^\uE000-\uF8FF]+/g) ?? []).flatMap((part) => {
    if (!isObject(part)) return [state.schema.text(part, marks)];
    const object = objects.get(part);
    return object ? [object] : [];
  });
}

/** Yalnız değişen sözcükleri yazar; aynı kalan sözcüklerin kalın, italik gibi biçimleri korunur. */
function rewriteLine(tr: Transaction, state: EditorState, range: Range, line: PassageLine, next: string, objects: Map<string, ProseMirrorNode>): void {
  let at = range.from;
  // Silinmesi önerilen yazı metinde tek işarettir, belgede ise kendi uzunluğundadır.
  const sizeOf = (text: string) => text.split("").reduce((sum, char) => sum + ((isObject(char) && objects.get(char)?.nodeSize) || 1), 0);
  const steps: { from: number; to: number; text: string }[] = [];
  for (const part of compareWords(line.text, next).parts) {
    const last = steps[steps.length - 1];
    if (part.type === "same") at += sizeOf(part.text);
    else if (part.type === "removed") {
      const size = sizeOf(part.text);
      if (last?.to === at) last.to += size;
      else steps.push({ from: at, to: at + size, text: "" });
      at += size;
    } else if (last?.to === at) last.text += part.text;
    else steps.push({ from: at, to: at, text: part.text });
  }
  for (const step of steps.reverse()) {
    // Eklenen sözcük, yerine geçtiği veya hemen önündeki sözcüğün biçimini alır.
    const probe = step.to > step.from || step.from === range.from ? step.from + 1 : step.from;
    const marks = state.doc.resolve(Math.min(probe, range.to)).marks().filter((mark) => mark.type.name !== "suggestDelete");
    tr.replaceWith(step.from, step.to, pieces(step.text, marks, objects, state));
  }
}

/** Paragrafı, içinde yalnız kaldığı madde veya listeyle birlikte siler. Tablo hücresi boş kalır. */
function removeBlock(tr: Transaction, pos: number): void {
  const $pos = tr.doc.resolve(pos);
  let depth = $pos.depth;
  let from = pos;
  let to = pos + ($pos.nodeAfter?.nodeSize ?? 0);
  while (depth > 0 && /^(listItem|taskItem|bulletList|orderedList|taskList)$/.test($pos.node(depth).type.name) && $pos.node(depth).childCount === 1) {
    from = $pos.before(depth);
    to = $pos.after(depth);
    depth -= 1;
  }
  if ($pos.node(depth).childCount > 1) tr.delete(from, to);
  else tr.delete(pos + 1, pos + 1 + ($pos.nodeAfter?.content.size ?? 0));
}

/** Verilen konumu içeren paragrafın altına paragraflar ekler; liste maddesindeyse yeni madde olur. */
function insertBelow(tr: Transaction, inside: number, blocks: ProseMirrorNode[]): number {
  const $at = tr.doc.resolve(inside);
  const item = $at.depth > 1 ? $at.node($at.depth - 1) : null;
  if (item?.type.name === "listItem" && blocks.every((block) => block.type.name === "paragraph")) {
    const pos = $at.after($at.depth - 1);
    tr.insert(pos, Fragment.from(blocks.map((block) => item.type.create(item.attrs, block))));
    return pos;
  }
  const pos = $at.after($at.depth);
  tr.insert(pos, Fragment.from(blocks));
  return pos;
}

/**
 * Kabul edilen metni tek geri alma adımında yazar. İşaretli bölüm bu arada elle değiştirildiyse
 * dokunmaz ve `false` döner. `below` verilirse metin bölümün altına yeni paragraf olarak eklenir.
 */
export function applyPassage(editor: Editor, passage: Passage, next: string[], below = false): boolean {
  const { state, view } = editor;
  const ranges = passageKey.getState(state);
  const last = ranges?.[ranges.length - 1];
  if (!ranges || !last || !next.length) return false;
  if (passage.lines.length && readLines(state.doc, ranges).map((line) => line.text).join("\n") !== passage.lines.map((line) => line.text).join("\n")) return false;

  const objects = new Map(passage.lines.flatMap((line) => line.objects.map(({ char, node }) => [char, node] as const)));
  const { tr } = state;
  const $last = state.doc.resolve(last.to);
  const model = $last.parent;
  const plain = model.type.name === "heading" ? state.schema.nodes.paragraph! : model.type;
  const attrs = { ...model.attrs, level: undefined };
  const marks = passage.lines.length ? state.doc.resolve(Math.max(last.from, last.to)).marks().filter((mark) => mark.type.name === "textStyle") : [];
  const newBlocks = (lines: string[]) => lines.map((line) => plain.create(attrs, pieces(line, marks, objects, state)));

  if (below || !passage.lines.length) {
    if (model.content.size || !$last.depth) insertBelow(tr, last.to, newBlocks(next));
    else tr.replaceWith($last.before(), $last.after(), newBlocks(next));
  } else {
    const kept = Math.min(ranges.length, next.length);
    const extra = next.slice(ranges.length);
    if (extra.length) insertBelow(tr, last.to, newBlocks(extra));
    for (let index = ranges.length - 1; index >= 0; index -= 1) {
      const range = ranges[index]!;
      if (index < kept) rewriteLine(tr, state, range, passage.lines[index]!, next[index]!, objects);
      else {
        const $from = state.doc.resolve(range.from);
        const whole = range.from === $from.start() && range.to === $from.end();
        if (whole) removeBlock(tr, $from.before());
        else tr.delete(range.from, range.to);
      }
    }
  }
  view.dispatch(tr.scrollIntoView());
  releasePassage(editor);
  return true;
}

// ---------------------------------------------------------------- Hazır paragraf ve ek yazımı

/** Seçimi, seçim yoksa imleçteki paragrafı biçimiyle ayrı bir belge olarak verir. */
export function copyBlocks(state: EditorState): ProseMirrorNode | null {
  const { selection, doc } = state;
  const { $from, from, to, empty, ranges } = selection;
  if (empty && !$from.depth) return null;
  // Hücre seçiminde tablo değil, hücrelerin paragrafları alınır.
  const whole = empty || ranges.length > 1;
  const cut = whole ? doc.type.create(null, selectedBlocks(state).map(({ node }) => node)) : doc.cut(from, to);
  return cut.textContent.trim() ? cut : null;
}

/**
 * Paragrafları imleçteki paragrafın altına ekler; o paragraf boşsa yerine geçer. Listede her paragraf
 * yeni bir madde olur; `sameItem` verilirse hepsi imleçteki maddenin numarasız devamı olarak kalır.
 */
export function insertBlocks(editor: Editor, content: unknown, sameItem = false): boolean {
  const { state, view } = editor;
  const blocks: ProseMirrorNode[] = [];
  try {
    state.schema.nodeFromJSON(content).forEach((block) => void blocks.push(block));
  } catch {
    return false;
  }
  if (!blocks.length) return false;
  const { tr } = state;
  const { $to } = state.selection;
  // Tablonun içine tablo veya sayfa sonu konmaz; o zaman tablonun altına eklenir.
  let outer = 0;
  for (let depth = 1; depth <= $to.depth; depth += 1) if ($to.node(depth).type.name === "table") outer = depth;
  const simple = blocks.every((block) => block.isTextblock);
  let start: number;
  if (outer && !simple) {
    start = $to.after(outer);
    tr.insert(start, Fragment.from(blocks));
  } else if ($to.depth === 1 && !$to.parent.content.size) {
    start = $to.before();
    tr.replaceWith(start, $to.after(), blocks);
  } else if ($to.depth) {
    const item = $to.depth > 1 && /^(?:listItem|taskItem)$/.test($to.node(-1).type.name) ? $to.node(-1) : null;
    const next = $to.indexAfter(-1);
    if (sameItem && item?.canReplace(next, next, Fragment.from(blocks))) {
      start = $to.after();
      tr.insert(start, Fragment.from(blocks));
    } else if (simple) start = insertBelow(tr, $to.pos, blocks);
    else {
      start = $to.after(1);
      tr.insert(start, Fragment.from(blocks));
    }
  } else {
    start = $to.pos;
    tr.insert(start, Fragment.from(blocks));
  }
  const size = tr.doc.content.size - state.doc.content.size;
  const end = Math.min(tr.doc.content.size, start + Math.max(1, size));
  tr.setSelection(TextSelection.near(tr.doc.resolve(end), -1));
  view.dispatch(tr.scrollIntoView());
  view.focus();
  return true;
}
