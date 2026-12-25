import type { Editor } from "@tiptap/core";
import type { Mark, Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { cssLengthToPx, ptToPx, pxToPt } from "./udf/units";
import { NO_LAYOUT, allText, cmToPx, formatFor, selectedBlocks, wordParts, type BlockFormat, type TextBlock } from "./word-tools";

const cm = (value: number) => `${cmToPx(value)}px`;
const pt = (value: number) => `${ptToPx(value)}px`;

/** Metin türü: paragraf ve yazı biçimi. UDF'de adı saklanmaz, yalnız görünüşü yazılır. */
export interface TextStyle {
  id: string;
  label: string;
  hint?: string;
  group?: "word" | "petition" | "own";
  level?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  /** Punto. */
  fontSize?: number;
  color?: string;
  fontFamily?: string;
  /** Yalnız adından tanınır; aynı görünen başka paragraflar bu türden sayılmaz. */
  byName?: boolean;
  block: BlockFormat;
}

const PARTY_INDENT_CM = 4;

const TITLE_COLOR = "#595959";

export const TEXT_STYLES: TextStyle[] = [
  { id: "normal", label: "Normal", group: "word", block: NO_LAYOUT },
  { id: "noSpacing", label: "Aralık Yok", hint: "Tek satır, paragraflar arası boşluksuz", group: "word", byName: true, block: { lineHeight: null, marginTop: null, marginBottom: null } },
  { id: "heading1", label: "Başlık 1", group: "word", level: 1, block: NO_LAYOUT },
  { id: "heading2", label: "Başlık 2", group: "word", level: 2, block: NO_LAYOUT },
  { id: "heading3", label: "Başlık 3", group: "word", level: 3, block: NO_LAYOUT },
  { id: "title", label: "Unvan", hint: "Belgenin adı, 28 punto", group: "word", fontSize: 28, block: { ...NO_LAYOUT, marginBottom: pt(4) } },
  { id: "subtitle", label: "Alt Yazı", hint: "Unvanın altındaki gri satır", group: "word", fontSize: 14, color: TITLE_COLOR, block: { ...NO_LAYOUT, marginBottom: pt(8) } },
  { id: "quote", label: "Alıntı", hint: "Karar ve kanun metni", group: "word", italic: true, block: { ...NO_LAYOUT, textAlign: "justify", marginLeft: cm(1.25), marginRight: cm(1.25), marginTop: pt(6), marginBottom: pt(6) } },
  { id: "listParagraph", label: "Liste Paragraf", hint: "Soldan 1,27 cm içeride", group: "word", block: { ...NO_LAYOUT, marginLeft: cm(1.27) } },
  { id: "court", label: "Mahkeme başlığı", hint: "Ortalı ve kalın", group: "petition", bold: true, block: { ...NO_LAYOUT, textAlign: "center", marginBottom: pt(12) } },
  { id: "section", label: "Bölüm başlığı", hint: "AÇIKLAMALAR, DELİLLER gibi", group: "petition", bold: true, block: { ...NO_LAYOUT, textAlign: "left", marginTop: pt(12), marginBottom: pt(6) } },
  {
    id: "party",
    label: "Taraf satırı",
    hint: "DAVACI, sekme, : ad",
    group: "petition",
    block: { ...NO_LAYOUT, textAlign: "left", marginLeft: cm(PARTY_INDENT_CM), textIndent: cm(-PARTY_INDENT_CM), tabStops: "113.4:0:0", marginBottom: pt(6) },
  },
  { id: "body", label: "Açıklama", hint: "İlk satır içeriden, 1,5 aralık", group: "petition", block: { ...NO_LAYOUT, textAlign: "justify", textIndent: cm(1.25), lineHeight: "1.5", marginBottom: pt(6) } },
  { id: "signature", label: "İmza bölümü", hint: "Sağda ortalı", group: "petition", block: { ...NO_LAYOUT, textAlign: "center", marginLeft: cm(9) } },
];

/** Kişinin değiştirdiği hazır türler yerine geçer, kendi türleri sona eklenir. */
export function resolveTextStyles(saved: readonly TextStyle[]): TextStyle[] {
  const changed = new Map(saved.map((style) => [style.id, style]));
  const known = TEXT_STYLES.map((style) => {
    const own = changed.get(style.id);
    return own ? { ...own, block: { ...NO_LAYOUT, ...own.block }, label: style.label, group: style.group, level: style.level, byName: style.byName, hint: "Sizin değiştirdiğiniz hâli" } : style;
  });
  const ready = new Set(TEXT_STYLES.map((style) => style.id));
  return [...known, ...saved.filter((style) => !ready.has(style.id)).map((style) => ({ ...style, block: { ...NO_LAYOUT, ...style.block }, group: "own" as const }))];
}

const STYLE_MARKS = ["bold", "italic", "underline"] as const;

type RunLook = { fontSize?: number; color?: string; fontFamily?: string };

/** Bütün yazıda aynı olan boyut, renk ve yazı tipi. */
function runLook(node: ProseMirrorNode): RunLook {
  const runs: RunLook[] = [];
  node.forEach((child) => {
    if (!child.isText || !child.text?.trim()) return;
    const attrs = child.marks.find((mark) => mark.type.name === "textStyle")?.attrs ?? {};
    const size = cssLengthToPx(attrs.fontSize);
    runs.push({
      ...(size ? { fontSize: Math.round(pxToPt(size) * 10) / 10 } : {}),
      ...(attrs.color ? { color: String(attrs.color) } : {}),
      ...(attrs.fontFamily ? { fontFamily: String(attrs.fontFamily) } : {}),
    });
  });
  const [first] = runs;
  if (!first) return {};
  return Object.fromEntries(Object.entries(first).filter(([key, value]) => runs.every((run) => run[key as keyof RunLook] === value)));
}

const DEFAULT_SIZE_PT = 12;

/** Adı yazılı olmayan paragraf, örneğin UDF'den açılan, görünüşünden tanınır. */
function looksLike(node: ProseMirrorNode, style: TextStyle): boolean {
  if (style.level || style.byName) return false;
  if (!Object.entries(style.block).every(([name, value]) => (node.attrs[name] ?? (name === "textAlign" ? "left" : null)) === value)) return false;
  if (!node.content.size) return true;
  const look = runLook(node);
  return (
    STYLE_MARKS.every((name) => !style[name] || allText(node, name)) &&
    (!style.fontSize || Math.round(look.fontSize ?? DEFAULT_SIZE_PT) === Math.round(style.fontSize)) &&
    (!style.color || look.color?.toLowerCase() === style.color.toLowerCase())
  );
}

/** Paragrafın türü; elle biçimlenmiş paragraf "Normal" sayılır. */
export function textStyleOf(node: ProseMirrorNode, styles: readonly TextStyle[] = TEXT_STYLES): TextStyle {
  const named = node.attrs.textType ? styles.find((style) => style.id === node.attrs.textType) : undefined;
  if (node.type.name === "heading") {
    const level = Number(node.attrs.level);
    return named?.level === level ? named : (styles.find((style) => style.level === level) ?? styles[0]!);
  }
  if (named && !named.level) return named;
  return styles.find((style) => style.id !== "normal" && looksLike(node, style)) ?? styles[0]!;
}

export const activeTextStyle = ({ selection }: EditorState, styles?: readonly TextStyle[]): TextStyle => textStyleOf(selection.$from.parent, styles);

function writeStyle(tr: Transaction, block: TextBlock, style: TextStyle, previous: TextStyle) {
  const { schema } = tr.doc.type;
  const from = block.pos + 1;
  const to = from + block.node.content.size;
  // Madde, başlıkla başlayamaz.
  const type = style.level && !block.inList ? schema.nodes.heading : schema.nodes.paragraph;
  if (type) tr.setNodeMarkup(block.pos, type, { ...block.node.attrs, level: style.level, ...formatFor(block, style.block), textType: style.id === "normal" ? null : style.id });
  if (to === from) return;
  for (const name of STYLE_MARKS) {
    const mark = schema.marks[name];
    if (!mark) continue;
    if (style[name]) tr.addMark(from, to, mark.create());
    // Tek tek kalın yapılmış sözcüklere dokunulmaz; altı çizili yazı yalnız önceki türden geldiyse kalkar.
    else if ((name !== "underline" || previous.underline) && allText(block.node, name)) tr.removeMark(from, to, mark);
  }
  const textStyle = schema.marks.textStyle;
  if (!textStyle) return;
  block.node.forEach((child, offset) => {
    if (!child.isText) return;
    const mark = child.marks.find((item) => item.type === textStyle);
    const attrs = {
      ...mark?.attrs,
      // Önceki türden kalan elle verilmiş boyut yeni türün boyutunu bozmasın.
      fontSize: style.fontSize ? pt(style.fontSize) : null,
      ...(style.color ? { color: style.color } : previous.color && mark?.attrs.color === previous.color ? { color: null } : {}),
      ...(style.fontFamily ? { fontFamily: style.fontFamily } : previous.fontFamily && mark?.attrs.fontFamily === previous.fontFamily ? { fontFamily: null } : {}),
    };
    const start = from + offset;
    if (mark) tr.removeMark(start, start + child.nodeSize, mark);
    if (Object.values(attrs).some(Boolean)) tr.addMark(start, start + child.nodeSize, textStyle.create(attrs));
  });
}

function storedMarks(state: EditorState, style: TextStyle): Mark[] {
  const { marks } = state.schema;
  const stored = STYLE_MARKS.flatMap((name) => (style[name] && marks[name] ? [marks[name].create()] : []));
  if (marks.textStyle && (style.fontSize || style.color || style.fontFamily)) {
    stored.push(marks.textStyle.create({ fontSize: style.fontSize ? pt(style.fontSize) : null, color: style.color ?? null, fontFamily: style.fontFamily ?? null }));
  }
  return stored;
}

/** Seçili paragraflara metin türünü uygular. */
export function applyTextStyle(editor: Editor, id: string, styles: readonly TextStyle[] = TEXT_STYLES): void {
  const style = styles.find((item) => item.id === id);
  if (!style) return;
  const { state, view } = editor;
  const { tr } = state;
  const blocks = selectedBlocks(state);
  for (const block of blocks) writeStyle(tr, block, style, textStyleOf(block.node, styles));
  if (state.selection.empty && blocks.some((block) => !block.node.content.size)) tr.setStoredMarks(storedMarks(state, style));
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

/** İmleçteki paragrafın biçimi, yeni bir türün tanımı olarak. */
export function captureTextStyle(state: EditorState, id: string, label: string): TextStyle {
  const node = state.selection.$from.parent;
  const { fontFamily, color, fontSize } = runLook(node);
  // Varsayılanlar yazılmaz; hesaptaki yer sınırlıdır.
  const block = Object.fromEntries([["textAlign", node.attrs.textAlign ?? "left"], ...Object.keys(NO_LAYOUT).map((name) => [name, node.attrs[name]])].filter(([, value]) => value != null)) as BlockFormat;
  return {
    id,
    label,
    ...(node.type.name === "heading" ? { level: Number(node.attrs.level) } : {}),
    ...Object.fromEntries(STYLE_MARKS.filter((name) => allText(node, name)).map((name) => [name, true])),
    ...(fontSize ? { fontSize } : {}),
    ...(color ? { color } : {}),
    ...(fontFamily ? { fontFamily } : {}),
    block,
  };
}

/** Türün yeni tanımını belgede o türden olan bütün paragraflara uygular; kaç paragrafın değiştiğini verir. */
export function restyleDocument(editor: Editor, next: TextStyle, styles: readonly TextStyle[]): number {
  const { state, view } = editor;
  const { tr } = state;
  const current = styles.find((style) => style.id === next.id) ?? next;
  const updated: TextStyle = { ...next, level: current.level, block: { ...NO_LAYOUT, ...next.block } };
  const selected = state.selection.$from.depth ? state.selection.$from.before() : -1;
  let count = 0;
  state.doc.descendants((node, pos, parent) => {
    if (!node.isTextblock) return true;
    // "Normal" sayılan ama elle biçimlenmiş paragraflar korunur.
    const same = textStyleOf(node, styles).id === next.id && (next.id !== "normal" || looksLike(node, { ...current, level: undefined }));
    if (same || pos === selected) {
      writeStyle(tr, { node, pos, inList: parent?.type.name === "listItem" }, updated, current);
      count += 1;
    }
    return false;
  });
  view.dispatch(tr);
  view.focus();
  return count;
}

// ---------------------------------------------------------------- Seçili yazıya uygulanan türler

export interface CharacterStyle {
  id: string;
  label: string;
  bold?: boolean;
  italic?: boolean;
  color?: string;
}

export const CHARACTER_STYLES: CharacterStyle[] = [
  { id: "emphasis", label: "Vurgu", italic: true },
  { id: "strong", label: "Güçlü", bold: true },
  { id: "subtleReference", label: "Hafif Başvuru", color: TITLE_COLOR },
  { id: "intenseReference", label: "Güçlü Başvuru", bold: true, color: "#0f4761" },
  { id: "bookTitle", label: "Kitap Başlığı", bold: true, italic: true },
];

const CHARACTER_COLORS = CHARACTER_STYLES.flatMap((style) => (style.color ? [style.color] : []));

/** Seçili yazıya, seçim yoksa imleçteki sözcüğe uygular; hepsi zaten bu biçimdeyse biçimi kaldırır. */
export function applyCharacterStyle(editor: Editor, style: CharacterStyle): boolean {
  const { state, view } = editor;
  const parts = wordParts(state).filter((part) => part.to > part.from);
  const { bold, italic, textStyle } = state.schema.marks;
  if (!parts.length || !bold || !italic || !textStyle) return false;
  const runs: { from: number; to: number; marks: readonly Mark[] }[] = [];
  for (const part of parts) {
    part.node.forEach((child, offset) => {
      const from = Math.max(part.from, part.pos + 1 + offset);
      const to = Math.min(part.to, part.pos + 1 + offset + child.nodeSize);
      if (child.isText && to > from) runs.push({ from, to, marks: child.marks });
    });
  }
  const colorOf = (marks: readonly Mark[]) => (marks.find((mark) => mark.type === textStyle)?.attrs.color as string | null | undefined) ?? undefined;
  const on = runs.every(
    ({ marks }) =>
      Boolean(style.bold) === Boolean(bold.isInSet(marks)) &&
      Boolean(style.italic) === Boolean(italic.isInSet(marks)) &&
      (style.color ? colorOf(marks) === style.color : !CHARACTER_COLORS.includes(colorOf(marks) ?? "")),
  );
  const { tr } = state;
  for (const { from, to, marks } of runs) {
    for (const [type, wanted] of [[bold, style.bold], [italic, style.italic]] as const) {
      if (wanted && !on) tr.addMark(from, to, type.create());
      else tr.removeMark(from, to, type);
    }
    const mark = marks.find((item) => item.type === textStyle);
    const old = colorOf(marks);
    const color = on ? undefined : (style.color ?? (CHARACTER_COLORS.includes(old ?? "") ? undefined : old));
    if (color === old) continue;
    const attrs = { ...mark?.attrs, color: color ?? null };
    if (mark) tr.removeMark(from, to, mark);
    if (Object.values(attrs).some(Boolean)) tr.addMark(from, to, textStyle.create(attrs));
  }
  view.dispatch(tr);
  view.focus();
  return true;
}
