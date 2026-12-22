import type { Editor } from "@tiptap/core";
import type { Mark, Node as ProseMirrorNode } from "@tiptap/pm/model";
import { TextSelection, type EditorState } from "@tiptap/pm/state";
import { changeTextCase, nextTextCase, type TextCase } from "./text-case";
import { cssLengthToPx, ptToPx } from "./udf/units";

/** Paragraf biçimi: ölçüler CSS uzunluğu, `null` varsayılan demektir. */
export interface BlockFormat {
  textAlign?: string | null;
  lineHeight?: string | null;
  marginTop?: string | null;
  marginBottom?: string | null;
  marginLeft?: string | null;
  marginRight?: string | null;
  textIndent?: string | null;
  tabStops?: string | null;
}

const NO_LAYOUT = {
  lineHeight: null,
  marginTop: null,
  marginBottom: null,
  marginLeft: null,
  marginRight: null,
  textIndent: null,
  tabStops: null,
} satisfies BlockFormat;

const PX_PER_CM = 96 / 2.54;
export const cmToPx = (cm: number) => Math.round(cm * PX_PER_CM * 100) / 100;
export const pxToCm = (px: number) => Math.round((px / PX_PER_CM) * 100) / 100;
const cm = (value: number) => `${cmToPx(value)}px`;
const pt = (value: number) => `${ptToPx(value)}px`;

interface TextBlock {
  node: ProseMirrorNode;
  pos: number;
  inList: boolean;
}

/** Seçimin değdiği paragraf ve başlıklar. */
export function selectedBlocks({ selection, doc }: EditorState): TextBlock[] {
  const blocks = new Map<number, TextBlock>();
  for (const { $from, $to } of selection.ranges) {
    doc.nodesBetween($from.pos, $to.pos, (node, pos, parent) => {
      if (!node.isTextblock) return true;
      blocks.set(pos, { node, pos, inList: parent?.type.name === "listItem" });
      return false;
    });
  }
  return [...blocks.values()];
}

/** Listenin girintisi listeden gelir; maddeye ayrıca yazılmaz. */
function formatFor(block: TextBlock, format: BlockFormat): BlockFormat {
  if (!block.inList) return format;
  const { marginLeft: _left, textIndent: _indent, tabStops: _tabs, ...rest } = format;
  return rest;
}

/** Seçili bütün paragrafların biçimini tek geri alma adımında değiştirir. */
export function formatBlocks(editor: Editor, format: BlockFormat): void {
  const { state, view } = editor;
  const { tr } = state;
  for (const block of selectedBlocks(state)) {
    tr.setNodeMarkup(block.pos, undefined, { ...block.node.attrs, ...formatFor(block, format) });
  }
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

/** Seçim yoksa imlecin içinde durduğu sözcük. */
function wordRange(state: EditorState): { from: number; to: number } | null {
  const { $from, from, to, empty } = state.selection;
  if (!empty) return { from, to };
  if (!$from.parent.isTextblock) return null;
  const text = $from.parent.textBetween(0, $from.parent.content.size, undefined, "\ufffc");
  const before = /[\p{L}\p{M}\p{N}'’]*$/u.exec(text.slice(0, $from.parentOffset))?.[0].length ?? 0;
  const after = /^[\p{L}\p{M}\p{N}'’]*/u.exec(text.slice($from.parentOffset))?.[0].length ?? 0;
  return before + after ? { from: from - before, to: from + after } : null;
}

/** Seçili metnin, seçim yoksa imleçteki sözcüğün harf düzenini değiştirir; yazı biçimi korunur. */
export function changeSelectedCase(editor: Editor, to?: TextCase): boolean {
  const { state, view } = editor;
  const range = wordRange(state);
  if (!range) return false;
  const { tr } = state;
  let target = to;
  state.doc.nodesBetween(range.from, range.to, (block, pos) => {
    if (!block.isTextblock) return true;
    const start = pos + 1;
    const from = Math.max(range.from, start) - start;
    const until = Math.min(range.to, start + block.content.size) - start;
    if (until <= from) return false;
    // Sözcük birden çok biçim parçasına bölünmüş olabilir; dönüşüm paragrafın bütününe bakarak yapılır.
    const text = block.textBetween(from, until, "\ufffc", "\ufffc");
    target ??= nextTextCase(text);
    const changed = changeTextCase(text, target);
    block.forEach((child, offset) => {
      if (!child.isText) return;
      const left = Math.max(offset, from);
      const right = Math.min(offset + child.nodeSize, until);
      const next = changed.slice(left - from, right - from);
      if (right > left && next !== text.slice(left - from, right - from)) {
        tr.replaceWith(start + left, start + right, state.schema.text(next, child.marks));
      }
    });
    return false;
  });
  if (tr.docChanged) {
    tr.setSelection(TextSelection.create(tr.doc, state.selection.from, state.selection.to));
    view.dispatch(tr);
  }
  view.focus();
  return true;
}

/** Yazı ve paragraf biçimini varsayılana döndürür. Seçim yoksa imleçteki paragrafın tamamına uygulanır; hizalama kalır. */
export function clearFormatting(editor: Editor): void {
  const { state, view } = editor;
  const { tr, selection } = state;
  const { paragraph } = state.schema.nodes;
  for (const block of selectedBlocks(state)) {
    const from = block.pos + 1;
    const to = from + block.node.content.size;
    const whole = selection.empty || (selection.from <= from && selection.to >= to);
    tr.removeMark(whole ? from : Math.max(from, selection.from), whole ? to : Math.min(to, selection.to));
    if (whole && paragraph) tr.setNodeMarkup(block.pos, paragraph, { ...block.node.attrs, level: undefined, ...NO_LAYOUT });
  }
  view.dispatch(tr.setStoredMarks([]));
  view.focus();
}

export function insertPlainText(editor: Editor, text: string): void {
  editor
    .chain()
    .focus()
    .command(({ tr }) => {
      tr.insertText(text);
      return true;
    })
    .run();
}

// ---------------------------------------------------------------- Biçim boyacısı

export interface CopiedFormat {
  marks: readonly Mark[];
  block: BlockFormat;
  /** Başlıksa düzeyi. */
  level: number | null;
}

/** Bağlantı biçim değildir, boyayla taşınmaz. */
const paintable = (marks: readonly Mark[]) => marks.filter((mark) => mark.type.name !== "link");

export function copyFormat({ selection, storedMarks, doc }: EditorState): CopiedFormat {
  const { $from, from, to, empty } = selection;
  let marks: readonly Mark[] = storedMarks ?? $from.marks();
  if (!empty) {
    let found = false;
    doc.nodesBetween(from, to, (node) => {
      if (!found && node.isText) {
        marks = node.marks;
        found = true;
      }
      return !found;
    });
  }
  const { attrs, type } = $from.parent;
  const block = Object.fromEntries(["textAlign", ...Object.keys(NO_LAYOUT)].map((name) => [name, attrs[name] ?? null])) as BlockFormat;
  return { marks: paintable(marks), block, level: type.name === "heading" ? Number(attrs.level) : null };
}

/** Kopyalanan biçimi seçime uygular. Paragrafın tamamı seçiliyse paragraf biçimi de geçer. */
export function applyFormat(editor: Editor, format: CopiedFormat): boolean {
  const { state, view } = editor;
  const range = wordRange(state);
  if (!range) return false;
  const { tr, schema } = state;
  for (const block of selectedBlocks(state)) {
    const start = block.pos + 1;
    const end = start + block.node.content.size;
    const from = Math.max(start, range.from);
    const to = Math.min(end, range.to);
    if (to > from) {
      block.node.forEach((child, offset) => {
        if (!child.isInline) return;
        const left = Math.max(from, start + offset);
        const right = Math.min(to, start + offset + child.nodeSize);
        if (right <= left) return;
        for (const mark of paintable(child.marks)) tr.removeMark(left, right, mark);
      });
      for (const mark of format.marks) tr.addMark(from, to, mark);
    }
    if (range.from > start || range.to < end) continue;
    const type = format.level && !block.inList ? schema.nodes.heading : schema.nodes.paragraph;
    if (type) tr.setNodeMarkup(block.pos, type, { ...block.node.attrs, ...formatFor(block, format.block), level: format.level ?? undefined });
  }
  view.dispatch(tr);
  view.focus();
  return true;
}

// ---------------------------------------------------------------- Hazır metin türleri

export type TextStyleId = "normal" | "heading1" | "heading2" | "heading3" | "court" | "section" | "party" | "body" | "quote" | "signature";

interface TextStyle {
  id: TextStyleId;
  label: string;
  hint?: string;
  level?: number;
  bold?: boolean;
  italic?: boolean;
  block: BlockFormat;
}

const PARTY_INDENT_CM = 4;

export const TEXT_STYLES: TextStyle[] = [
  { id: "normal", label: "Normal", block: NO_LAYOUT },
  { id: "heading1", label: "Başlık 1", level: 1, block: NO_LAYOUT },
  { id: "heading2", label: "Başlık 2", level: 2, block: NO_LAYOUT },
  { id: "heading3", label: "Başlık 3", level: 3, block: NO_LAYOUT },
  { id: "court", label: "Mahkeme başlığı", hint: "Ortalı ve kalın", bold: true, block: { ...NO_LAYOUT, textAlign: "center", marginBottom: pt(12) } },
  { id: "section", label: "Bölüm başlığı", hint: "AÇIKLAMALAR, DELİLLER gibi", bold: true, block: { ...NO_LAYOUT, textAlign: "left", marginTop: pt(12), marginBottom: pt(6) } },
  {
    id: "party",
    label: "Taraf satırı",
    hint: "DAVACI, sekme, : ad",
    block: { ...NO_LAYOUT, textAlign: "left", marginLeft: cm(PARTY_INDENT_CM), textIndent: cm(-PARTY_INDENT_CM), tabStops: "113.4:0:0", marginBottom: pt(6) },
  },
  { id: "body", label: "Açıklama", hint: "İlk satır içeriden, 1,5 aralık", block: { ...NO_LAYOUT, textAlign: "justify", textIndent: cm(1.25), lineHeight: "1.5", marginBottom: pt(6) } },
  { id: "quote", label: "Alıntı", hint: "Karar ve kanun metni", italic: true, block: { ...NO_LAYOUT, textAlign: "justify", marginLeft: cm(1.25), marginRight: cm(1.25), marginTop: pt(6), marginBottom: pt(6) } },
  { id: "signature", label: "İmza bölümü", hint: "Sağda ortalı", block: { ...NO_LAYOUT, textAlign: "center", marginLeft: cm(9) } },
];

const STYLE_MARKS = ["bold", "italic"] as const;

/** Paragrafın bütün yazısı bu biçimdeyse biçim türden gelmiş sayılır. */
function allText(node: ProseMirrorNode, markName: string): boolean {
  let found = false;
  let all = true;
  node.forEach((child) => {
    if (!child.isText || !child.text?.trim()) return;
    found = true;
    if (!child.marks.some((mark) => mark.type.name === markName)) all = false;
  });
  return found && all;
}

/** Seçili paragraflara metin türünü uygular; tek tek kalın yapılmış sözcüklere dokunmaz. */
export function applyTextStyle(editor: Editor, id: TextStyleId): void {
  const style = TEXT_STYLES.find((item) => item.id === id);
  if (!style) return;
  const { state, view } = editor;
  const { tr, schema } = state;
  const stored: Mark[] = [];
  for (const name of STYLE_MARKS) {
    const mark = schema.marks[name]?.create();
    if (style[name] && mark) stored.push(mark);
  }
  let empty = false;
  for (const block of selectedBlocks(state)) {
    const from = block.pos + 1;
    const to = from + block.node.content.size;
    // Madde, başlıkla başlayamaz.
    const type = style.level && !block.inList ? schema.nodes.heading : schema.nodes.paragraph;
    if (type) tr.setNodeMarkup(block.pos, type, { ...block.node.attrs, level: style.level, ...formatFor(block, style.block) });
    if (to === from) {
      empty = true;
      continue;
    }
    for (const name of STYLE_MARKS) {
      const mark = schema.marks[name];
      if (!mark) continue;
      if (style[name]) tr.addMark(from, to, mark.create());
      else if (allText(block.node, name)) tr.removeMark(from, to, mark);
    }
    // Başlıktan kalan elle verilmiş boyut yeni türün boyutunu bozmasın.
    const textStyle = schema.marks.textStyle;
    if (!textStyle) continue;
    block.node.forEach((child, offset) => {
      const mark = child.marks.find((item) => item.type === textStyle);
      if (!mark?.attrs.fontSize) return;
      const attrs = { ...mark.attrs, fontSize: null };
      tr.removeMark(from + offset, from + offset + child.nodeSize, mark);
      if (Object.values(attrs).some(Boolean)) tr.addMark(from + offset, from + offset + child.nodeSize, textStyle.create(attrs));
    });
  }
  if (empty && state.selection.empty) tr.setStoredMarks(stored);
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

/** İmleçteki paragrafın türü; elle biçimlenmiş paragraf "Normal" sayılır. */
export function activeTextStyle({ selection }: EditorState): TextStyle {
  const node = selection.$from.parent;
  const level = node.type.name === "heading" ? Number(node.attrs.level) : undefined;
  if (level) return TEXT_STYLES.find((style) => style.level === level) ?? TEXT_STYLES[0]!;
  return (
    TEXT_STYLES.find(
      (style) =>
        !style.level &&
        style.id !== "normal" &&
        Object.entries(style.block).every(([name, value]) => (node.attrs[name] ?? null) === value) &&
        STYLE_MARKS.every((name) => !style[name] || !node.content.size || allText(node, name)),
    ) ?? TEXT_STYLES[0]!
  );
}

// ---------------------------------------------------------------- Belge ana hattı ve sayım

export interface OutlineEntry {
  pos: number;
  level: number;
  text: string;
}

const MAX_TITLE_LENGTH = 90;

/** Başlıklar ve UDF'de başlık türü olmadığı için bütünü kalın yazılmış kısa satırlar. */
export function documentOutline(doc: ProseMirrorNode): OutlineEntry[] {
  const entries: OutlineEntry[] = [];
  doc.forEach((node, pos) => {
    if (!node.isTextblock) return;
    const text = node.textContent.replace(/\s+/g, " ").trim();
    if (!text) return;
    if (node.type.name === "heading") entries.push({ pos, level: Number(node.attrs.level) || 1, text });
    else if (text.length <= MAX_TITLE_LENGTH && allText(node, "bold")) entries.push({ pos, level: node.attrs.textAlign === "center" ? 1 : 2, text });
  });
  return entries;
}

export interface TextStats {
  words: number;
  characters: number;
  charactersWithoutSpaces: number;
  paragraphs: number;
}

/** Belgenin veya seçimin sözcük, karakter ve dolu paragraf sayısı. */
export function textStats(doc: ProseMirrorNode, from = 0, to = doc.content.size): TextStats {
  const text = doc.textBetween(from, to, "\n", " ");
  const flat = text.replaceAll("\n", "");
  return {
    words: text.split(/\s+/).filter(Boolean).length,
    characters: flat.length,
    charactersWithoutSpaces: flat.replace(/\s/g, "").length,
    paragraphs: text.split("\n").filter((line) => line.trim()).length,
  };
}

/** Paragraf ölçüsünün piksel karşılığı. */
export const blockPx = (value: unknown) => cssLengthToPx(value) ?? 0;

/** Tablodaki bütün sütunları aynı genişliğe getirir. */
export function equalizeColumns(editor: Editor): void {
  const { state, view } = editor;
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const table = $from.node(depth);
    if (table.type.name !== "table") continue;
    const { tr } = state;
    const start = $from.start(depth);
    table.descendants((node, pos) => {
      if (/^table(Cell|Header)$/.test(node.type.name)) {
        tr.setNodeMarkup(start + pos, undefined, { ...node.attrs, colwidth: null });
        return false;
      }
      return true;
    });
    view.dispatch(tr);
    view.focus();
    return;
  }
}
