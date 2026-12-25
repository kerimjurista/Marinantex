import type { Editor } from "@tiptap/core";
import type { Mark, Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { normalizeFontFamily } from "../udf/font-normalization";
import { cssColorToHex, cssLengthToPx, ptToPx, pxToPt } from "../udf/units";
import { untracked } from "../suggestions";
import { writeDesign, type TableDesign } from "../table/commands";
import { cmToPx, pxToCm, selectedBlocks, selectedParts, wordParts, type TextBlock } from "../word-tools";
import {
  BLOCK_KEYS,
  DEFAULT_FONT,
  DEFAULT_SIZE_PT,
  HEADING_SIZE_PT,
  RUN_KEYS,
  isReady,
  isUntouched,
  READY_STYLES,
  chainOf,
  isTextStyle,
  levelOf,
  mergeSheet,
  ownProps,
  readDocumentStyles,
  recognisableStyles,
  resolveProps,
  styleOfId,
  type BlockKey,
  type BlockProps,
  type DocumentStyles,
  type ListKind,
  type PropKey,
  type RunKey,
  type RunProps,
  type StyleDef,
  type StyleProps,
  type StyleSheet,
  type TextProps,
} from "./model";

// ---------------------------------------------------------------- Belgenin stilleri

const NO_TEMPLATE: StyleSheet = [];
const docStylesCache = new WeakMap<object, DocumentStyles | null>();
const sheetCache = new WeakMap<object, WeakMap<object, StyleSheet>>();
const NO_STYLES = {};

export function documentStyles(doc: ProseMirrorNode): DocumentStyles | null {
  const raw = doc.attrs.styles as object | null | undefined;
  if (!raw) return null;
  let known = docStylesCache.get(raw);
  if (known === undefined) docStylesCache.set(raw, (known = readDocumentStyles(raw)));
  return known;
}

/** Belgede geçerli bütün stiller. Aynı belge ve şablon için hep aynı dizidir. */
export function sheetOf(doc: ProseMirrorNode, template: StyleSheet = NO_TEMPLATE): StyleSheet {
  const own = documentStyles(doc);
  let byTemplate = sheetCache.get(template);
  if (!byTemplate) sheetCache.set(template, (byTemplate = new WeakMap()));
  const key = own ?? NO_STYLES;
  let sheet = byTemplate.get(key);
  if (!sheet) byTemplate.set(key, (sheet = mergeSheet(template, own)));
  return sheet;
}

const canStore = (tr: Transaction) => Boolean(tr.doc.type.spec.attrs && "styles" in tr.doc.type.spec.attrs);

function writeDocumentStyles(tr: Transaction, next: DocumentStyles | null) {
  if (!canStore(tr)) return;
  const value = next && (next.list.length || next.ignoreTemplate) ? next : null;
  if (JSON.stringify(value) !== JSON.stringify(tr.doc.attrs.styles ?? null)) tr.setDocAttribute("styles", value);
}

/** Şablondan gelen stil kullanılınca tanımı belgeye de yazılır; şablon sonradan değişse de belge değişmez. */
function stamp(tr: Transaction, sheet: StyleSheet, style: StyleDef) {
  const current = documentStyles(tr.doc);
  const list = current?.list ?? [];
  const missing = chainOf(sheet, style).filter((item) => !list.some((known) => known.id === item.id) && !isUntouched(item));
  if (missing.length) writeDocumentStyles(tr, { ...current, list: [...list, ...missing] });
}

// ---------------------------------------------------------------- Görünüşü okuma

type FullRun = Required<RunProps>;
type FullBlock = Required<BlockProps>;

const round = (value: number, step: number) => Math.round(value / step) * step;
const same = (a: unknown, b: unknown) => (typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 0.06 : a === b);
const familyOf = (value: unknown) => String(value ?? "").split(",")[0]!.replaceAll(/['"]/g, "").trim();

function readBlock({ attrs }: ProseMirrorNode): FullBlock {
  const pt = (value: unknown) => round(pxToPt(cssLengthToPx(value) ?? 0), 0.1);
  const cm = (value: unknown) => pxToCm(cssLengthToPx(value) ?? 0);
  return {
    textAlign: attrs.textAlign ?? "left",
    lineHeight: Number(attrs.lineHeight) || 1,
    spaceBefore: pt(attrs.marginTop),
    spaceAfter: pt(attrs.marginBottom),
    indentLeft: cm(attrs.marginLeft),
    indentRight: cm(attrs.marginRight),
    firstLine: cm(attrs.textIndent),
    tabStops: attrs.tabStops ?? null,
    border: attrs.border ?? null,
    shading: attrs.shading ?? null,
  };
}

const px = (value: number) => (Math.abs(value) < 0.05 ? null : `${value}px`);
function blockAttr(key: BlockKey, props: FullBlock): [string, unknown] {
  if (key === "lineHeight") return ["lineHeight", props.lineHeight === 1 ? null : String(props.lineHeight)];
  if (key === "spaceBefore") return ["marginTop", px(ptToPx(props.spaceBefore))];
  if (key === "spaceAfter") return ["marginBottom", px(ptToPx(props.spaceAfter))];
  if (key === "indentLeft") return ["marginLeft", px(cmToPx(props.indentLeft))];
  if (key === "indentRight") return ["marginRight", px(cmToPx(props.indentRight))];
  if (key === "firstLine") return ["textIndent", px(cmToPx(props.firstLine))];
  return [key, props[key]];
}

/** Başlığın yazısı, üzerinde işaret olmadan da kalın ve büyüktür. */
type Implicit = { bold: boolean; fontSize: number };
const implicitOf = (level: number | null, plain: boolean): Implicit => ({ bold: level !== null && !plain, fontSize: level === null ? DEFAULT_SIZE_PT : HEADING_SIZE_PT[level] ?? DEFAULT_SIZE_PT });
const headingLevel = (node: ProseMirrorNode) => (node.type.name === "heading" ? Number(node.attrs.level) || 1 : null);

function readRun(marks: readonly Mark[], implicit: Implicit): FullRun {
  const find = (name: string) => marks.find((mark) => mark.type.name === name);
  const attrs = find("textStyle")?.attrs ?? {};
  const size = cssLengthToPx(attrs.fontSize);
  return {
    fontFamily: familyOf(attrs.fontFamily) || DEFAULT_FONT,
    fontSize: size ? round(pxToPt(size), 0.1) : implicit.fontSize,
    bold: implicit.bold || Boolean(find("bold")),
    italic: Boolean(find("italic")),
    underline: Boolean(find("underline")),
    color: inkOf(attrs.color),
  };
}

/** Siyah, otomatik renkle aynı görünür. */
function inkOf(raw: unknown): string | null {
  const color = raw ? cssColorToHex(raw)?.toLowerCase() : undefined;
  return color && color !== "#000000" ? color : null;
}

const characterIdOf = (marks: readonly Mark[]) => (marks.find((mark) => mark.type.name === "textStyle")?.attrs.charStyle as string | null | undefined) ?? null;
function characterStyleOf(marks: readonly Mark[], sheet: StyleSheet): StyleDef | undefined {
  const style = styleOfId(sheet, characterIdOf(marks));
  return style && (style.type === "character" || style.type === "linked") ? style : undefined;
}

/** Bağlı stil seçili yazıya uygulanınca yalnız Normal'den ayrılan yazı özellikleri geçer. */
function characterProps(sheet: StyleSheet, style: StyleDef | undefined): RunProps {
  if (!style) return {};
  const props = resolveProps(sheet, style);
  const normal = style.type === "linked" ? resolveProps(sheet, sheet[0]!) : null;
  return Object.fromEntries(RUN_KEYS.filter((key) => props[key] !== undefined && (!normal || props[key] !== normal[key])).map((key) => [key, props[key]]));
}

interface Run {
  node: ProseMirrorNode;
  offset: number;
  value: FullRun;
}
function runsOf(node: ProseMirrorNode): Run[] {
  const implicit = implicitOf(headingLevel(node), node.attrs.plain === true);
  const runs: Run[] = [];
  node.forEach((child, offset) => {
    if (child.isText) runs.push({ node: child, offset, value: readRun(child.marks, implicit) });
  });
  return runs;
}
/** Yalnız boşluk olan parça, paragrafın bütününün biçimini belirlemez. */
const wordy = (runs: Run[]) => {
  const filled = runs.filter((run) => run.node.text?.trim());
  return filled.length ? filled : runs;
};

// ---------------------------------------------------------------- Paragrafın stili

const styleCache = new WeakMap<StyleSheet, WeakMap<ProseMirrorNode, StyleDef>>();

function looksLike(node: ProseMirrorNode, props: StyleProps, normal: StyleProps, runs: Run[]): boolean {
  const block = readBlock(node);
  if (!BLOCK_KEYS.every((key) => props[key] === undefined || same(props[key], block[key]))) return false;
  // Boş paragrafta yazıya bakılamaz; paragraf biçimi Normal'den ayrılmıyorsa tanınmaz.
  if (!runs.length) return BLOCK_KEYS.some((key) => props[key] !== undefined && !same(props[key], normal[key]));
  return wordy(runs).every(({ value }) =>
    RUN_KEYS.every((key) => {
      const wanted = props[key];
      if (wanted === undefined) return true;
      if (key === "fontSize") return Math.round(value.fontSize) === Math.round(wanted as number);
      // Stilde olmayan kalın, italik, altı çizili ve renk tanımayı bozmaz.
      return wanted ? same(value[key], wanted) : true;
    }),
  );
}

/** Paragrafın stili: adı yazılıysa o, değilse (örneğin UDF'den açıldıysa) görünüşü; hiçbiri değilse Normal metin. */
export function styleOf(node: ProseMirrorNode, sheet: StyleSheet = READY_STYLES): StyleDef {
  let known = styleCache.get(sheet);
  if (!known) styleCache.set(sheet, (known = new WeakMap()));
  const cached = known.get(node);
  if (cached) return cached;
  const found = findStyle(node, sheet);
  known.set(node, found);
  return found;
}

function findStyle(node: ProseMirrorNode, sheet: StyleSheet): StyleDef {
  const named = styleOfId(sheet, node.attrs.textType);
  const level = headingLevel(node);
  if (level) return named && levelOf(sheet, named) === level ? named : (styleOfId(sheet, `heading${level}`) ?? sheet[0]!);
  if (named && isTextStyle(named) && !levelOf(sheet, named)) return named;
  const normal = resolveProps(sheet, sheet[0]!);
  const runs = runsOf(node);
  return recognisableStyles(sheet).find((style) => looksLike(node, resolveProps(sheet, style), normal, runs)) ?? sheet[0]!;
}

/** İmlecin bulunduğu, "Tümünü seç"te ilk paragraf. */
function currentBlock(state: EditorState): TextBlock | undefined {
  const { $from } = state.selection;
  if ($from.parent.isTextblock) return { node: $from.parent, pos: $from.before(), inList: $from.depth > 1 && ITEM.test($from.node(-1).type.name) };
  return selectedBlocks(state)[0];
}
const ITEM = /^(list|task)Item$/;

/** İmlecin bulunduğu paragrafın stili. */
export const activeStyle = (state: EditorState, sheet: StyleSheet): StyleDef => {
  const block = currentBlock(state);
  return block ? styleOf(block.node, sheet) : sheet[0]!;
};

// ---------------------------------------------------------------- Paragrafı yeniden yazma

const LIST_OWNED: readonly BlockKey[] = ["indentLeft", "firstLine", "tabStops"];

interface Target {
  style: StyleDef;
  /** `undefined` olan özellik olduğu gibi kalır. */
  block: (key: BlockKey, current: FullBlock) => unknown;
  run: (key: RunKey, run: Run) => unknown;
  /** Parçanın karakter stili; `undefined` değiştirmez. */
  character?: (run: Run) => string | null | undefined;
}

function rewrite(tr: Transaction, block: TextBlock, sheet: StyleSheet, target: Target): boolean {
  const { node, pos, inList } = block;
  const { schema } = tr.doc.type;
  const steps = tr.steps.length;
  const runs = runsOf(node);
  const wantedLevel = levelOf(sheet, target.style);
  // Madde, başlıkla başlayamaz.
  const level = inList || !schema.nodes.heading ? null : wantedLevel;
  const runValues = runs.map((run) => {
    const value: Record<string, unknown> = { ...run.value };
    for (const key of RUN_KEYS) {
      const next = target.run(key, run);
      if (next !== undefined) value[key] = next;
    }
    return value as unknown as FullRun;
  });
  const plain = level !== null && (runValues.length ? !runValues.every((value) => value.bold) : resolveProps(sheet, target.style).bold === false);
  const implicit = implicitOf(level, plain);

  const current = readBlock(node);
  const wanted: Record<string, unknown> = { ...current };
  for (const key of BLOCK_KEYS) {
    const next = inList && LIST_OWNED.includes(key) ? undefined : target.block(key, current);
    if (next !== undefined) wanted[key] = next;
  }
  const attrs: Record<string, unknown> = { ...node.attrs };
  for (const key of BLOCK_KEYS) {
    if (same(wanted[key], current[key])) continue;
    const [name, value] = blockAttr(key, wanted as unknown as FullBlock);
    if (name in attrs) attrs[name] = value;
  }
  attrs.textType = target.style.id === "normal" || (wantedLevel && level === null) ? null : target.style.id;
  if ("plain" in attrs) attrs.plain = plain || null;
  const type = level ? schema.nodes.heading! : schema.nodes.paragraph!;
  if (level) attrs.level = level;
  else delete attrs.level;
  if (type !== node.type || Object.keys(attrs).some((name) => attrs[name] !== node.attrs[name])) tr.setNodeMarkup(pos, type, attrs);

  runs.forEach((run, index) => {
    const from = pos + 1 + run.offset;
    writeRun(tr, from, from + run.node.nodeSize, run.node.marks, run.value, runValues[index]!, implicit, target.character?.(run));
  });
  return tr.steps.length > steps;
}

function writeRun(tr: Transaction, from: number, to: number, marks: readonly Mark[], current: FullRun, wanted: FullRun, implicit: Implicit, character: string | null | undefined) {
  const types = tr.doc.type.schema.marks;
  for (const name of ["bold", "italic", "underline"] as const) {
    const type = types[name];
    if (!type) continue;
    const has = Boolean(type.isInSet(marks));
    const needs = wanted[name] && !(name === "bold" && implicit.bold);
    if (needs && !has) tr.addMark(from, to, type.create());
    else if (!needs && has) tr.removeMark(from, to, type);
  }
  const type = types.textStyle;
  if (!type) return;
  const old = type.isInSet(marks);
  const attrs: Record<string, unknown> = { ...old?.attrs };
  attrs.fontSize = same(wanted.fontSize, implicit.fontSize) ? null : same(wanted.fontSize, current.fontSize) && attrs.fontSize ? attrs.fontSize : `${ptToPx(wanted.fontSize)}px`;
  if (wanted.fontFamily !== current.fontFamily) attrs.fontFamily = wanted.fontFamily === DEFAULT_FONT ? null : normalizeFontFamily(wanted.fontFamily).normalized;
  if (wanted.color !== current.color) attrs.color = wanted.color;
  if (character !== undefined) attrs.charStyle = character;
  const next = Object.values(attrs).some(Boolean) ? type.create(attrs) : null;
  if (old ? next?.eq(old) : !next) return;
  if (old) tr.removeMark(from, to, old);
  if (next) tr.addMark(from, to, next);
}

const fallback = (key: PropKey) => (key === "fontFamily" ? DEFAULT_FONT : key === "textAlign" ? "left" : undefined);
/** Stil hizayı söylemiyorsa sola ve iki yana yaslı yazı elle biçimlenmiş sayılmaz. */
const matches = (key: PropKey, current: unknown, base: unknown) =>
  base === undefined ? (key === "textAlign" ? current === "left" || current === "justify" : same(current, fallback(key))) : same(current, base);

/** Paragrafa stili uygular: paragraf biçimi stile döner, paragrafın yalnız bir bölümündeki yazı biçimi kalır. */
function applyToBlock(tr: Transaction, block: TextBlock, sheet: StyleSheet, style: StyleDef) {
  const before = resolveProps(sheet, styleOf(block.node, sheet));
  const after = resolveProps(sheet, style);
  const runs = runsOf(block.node);
  const plainRuns = wordy(runs).filter((run) => !characterIdOf(run.node.marks));
  const uniform = new Set(RUN_KEYS.filter((key) => plainRuns.every((run) => same(run.value[key], plainRuns[0]!.value[key]))));
  rewrite(tr, block, sheet, {
    style,
    block: (key, current) => after[key] ?? (after[key] === null ? null : before[key] !== undefined && same(current[key], before[key]) ? fallback(key) : undefined),
    run: (key, run) => {
      const character = characterProps(sheet, characterStyleOf(run.node.marks, sheet));
      if (character[key] !== undefined) return undefined;
      if (after[key] === undefined) return before[key] !== undefined && same(run.value[key], before[key]) ? fallback(key) : undefined;
      return uniform.has(key) || matches(key, run.value[key], before[key]) ? after[key] : undefined;
    },
  });
}

function storedMarks(state: EditorState, sheet: StyleSheet, style: StyleDef, inList: boolean): Mark[] {
  const { marks } = state.schema;
  const props = resolveProps(sheet, style);
  const implicit = implicitOf(inList ? null : levelOf(sheet, style), props.bold === false);
  const stored = (["bold", "italic", "underline"] as const).flatMap((name) => (props[name] && !(name === "bold" && implicit.bold) && marks[name] ? [marks[name].create()] : []));
  const attrs = {
    fontSize: props.fontSize !== undefined && !same(props.fontSize, implicit.fontSize) ? `${ptToPx(props.fontSize)}px` : null,
    color: props.color ?? null,
    fontFamily: props.fontFamily && props.fontFamily !== DEFAULT_FONT ? normalizeFontFamily(props.fontFamily).normalized : null,
  };
  if (marks.textStyle && Object.values(attrs).some(Boolean)) stored.push(marks.textStyle.create(attrs));
  return stored;
}

// ---------------------------------------------------------------- Uygulama

export type ApplyResult = "done" | "select-text" | "select-table";

/** Stili türüne göre seçime uygular. */
export function applyStyle(editor: Editor, sheet: StyleSheet, id: string): ApplyResult {
  const style = styleOfId(sheet, id);
  if (!style) return "done";
  if (style.type === "table") return applyTableStyle(editor, sheet, style);
  if (style.type === "list") return applyListStyle(editor, sheet, style);
  if (style.type === "character") return applyCharacter(editor, sheet, style);
  if (style.type === "linked") {
    const parts = selectedParts(editor.state);
    const [part] = parts;
    // Paragrafın yalnız bir bölümü seçiliyse bağlı stil karakter stili gibi davranır.
    if (parts.length === 1 && part && part.to > part.from && part.to - part.from < part.node.content.size) return applyCharacter(editor, sheet, style);
  }
  const { state, view } = editor;
  const tr = untracked(state.tr);
  const blocks = selectedBlocks(state);
  for (const block of blocks) applyToBlock(tr, block, sheet, style);
  stamp(tr, sheet, style);
  const empty = blocks.find((block) => !block.node.content.size);
  if (state.selection.empty && empty) tr.setStoredMarks(storedMarks(state, sheet, style, empty.inList));
  view.dispatch(tr.scrollIntoView());
  const list = style.props.list;
  if (list && !levelOf(sheet, style)) makeList(editor, list, null);
  view.focus();
  return "done";
}

/** Paragraf bölündükten sonra yeni paragrafa sıradaki stili verir. */
export function applyNextStyle(tr: Transaction, state: EditorState, sheet: StyleSheet, id: string) {
  const style = styleOfId(sheet, id);
  const { $from } = state.selection;
  if (!style || !$from.parent.isTextblock || $from.parent.content.size) return;
  applyToBlock(tr, { node: $from.parent, pos: $from.before(), inList: false }, sheet, style);
  stamp(tr, sheet, style);
  tr.setStoredMarks(storedMarks(state, sheet, style, false));
}

/** Seçili parçalar, her biri tek biçimli yazı parçasına bölünmüş. */
function selectedRuns(parts: ReturnType<typeof wordParts>) {
  return parts.flatMap((part) =>
    runsOf(part.node).flatMap((run) => {
      const start = part.pos + 1 + run.offset;
      const from = Math.max(part.from, start);
      const to = Math.min(part.to, start + run.node.nodeSize);
      return to > from ? [{ ...run, from, to, part }] : [];
    }),
  );
}

/** Seçili yazıya, seçim yoksa imleçteki sözcüğe uygular; hepsi zaten bu stildeyse stili kaldırır. */
function applyCharacter(editor: Editor, sheet: StyleSheet, style: StyleDef): ApplyResult {
  const { state, view } = editor;
  const runs = selectedRuns(wordParts(state));
  if (!runs.length) return "select-text";
  const on = runs.every((run) => characterIdOf(run.node.marks) === style.id);
  const next = on ? {} : characterProps(sheet, style);
  const tr = untracked(state.tr);
  for (const run of runs) {
    const base = resolveProps(sheet, styleOf(run.part.node, sheet));
    const old = characterProps(sheet, characterStyleOf(run.node.marks, sheet));
    const value: Record<string, unknown> = { ...run.value };
    for (const key of RUN_KEYS) {
      if (next[key] !== undefined) value[key] = next[key];
      else if (old[key] !== undefined && same(run.value[key], old[key])) value[key] = base[key] ?? fallback(key);
    }
    writeRun(tr, run.from, run.to, run.node.marks, run.value, value as unknown as FullRun, implicitOf(headingLevel(run.part.node), run.part.node.attrs.plain === true), on ? null : style.id);
  }
  if (!on) stamp(tr, sheet, style);
  view.dispatch(tr);
  view.focus();
  return "done";
}

function ancestor(state: EditorState, names: readonly string[]) {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth -= 1) if (names.includes($from.node(depth).type.name)) return { node: $from.node(depth), pos: $from.before(depth) };
  return null;
}

function applyTableStyle(editor: Editor, sheet: StyleSheet, style: StyleDef): ApplyResult {
  const { state, view } = editor;
  const table = ancestor(state, ["table"]);
  if (!table) return "select-table";
  const tr = untracked(state.tr);
  tr.setNodeAttribute(table.pos, "styleName", style.id);
  writeDesign(tr, table.pos, resolveProps(sheet, style).table ?? "grid");
  stamp(tr, sheet, style);
  view.dispatch(tr);
  view.focus();
  return "done";
}

const LISTS = ["orderedList", "bulletList"];

function listMarkup(state: { schema: EditorState["schema"] }, kind: ListKind) {
  const { orderedList, bulletList } = state.schema.nodes;
  return kind === "bullet" ? { type: bulletList!, attrs: {} } : { type: orderedList!, attrs: { listStyleType: kind === "multilevel" ? "decimal" : kind, legalHierarchy: kind === "multilevel" } };
}

function writeList(tr: Transaction, pos: number, kind: ListKind, name: string | null) {
  const list = tr.doc.nodeAt(pos);
  if (!list) return;
  const { type, attrs } = listMarkup({ schema: tr.doc.type.schema }, kind);
  const { listStyleType: _style, legalHierarchy: _legal, udfList: _udf, ...rest } = list.attrs;
  tr.setNodeMarkup(pos, type, { ...rest, ...attrs, styleName: name });
  // Çok düzeyli numarada alt listeler de "1.1." diye sürer.
  if (kind === "multilevel" || list.attrs.legalHierarchy) {
    list.descendants((node, offset) => {
      if (node.type.name === "orderedList") tr.setNodeAttribute(pos + 1 + offset, "legalHierarchy", kind === "multilevel");
    });
  }
}

function makeList(editor: Editor, kind: ListKind, name: string | null) {
  if (!ancestor(editor.state, LISTS)) {
    const chain = editor.chain().focus();
    if (kind === "bullet") chain.toggleBulletList().run();
    else chain.toggleOrderedList().run();
  }
  const list = ancestor(editor.state, LISTS);
  if (!list) return;
  const tr = untracked(editor.state.tr);
  writeList(tr, list.pos, kind, name);
  editor.view.dispatch(tr);
}

function applyListStyle(editor: Editor, sheet: StyleSheet, style: StyleDef): ApplyResult {
  makeList(editor, resolveProps(sheet, style).list ?? "bullet", style.id);
  const tr = untracked(editor.state.tr);
  stamp(tr, sheet, style);
  if (tr.docChanged) editor.view.dispatch(tr);
  editor.view.focus();
  return "done";
}

// ---------------------------------------------------------------- Tanım değişince belge

const eachBlock = (doc: ProseMirrorNode, visit: (block: TextBlock) => void) =>
  doc.descendants((node, pos, parent) => {
    if (!node.isTextblock) return true;
    visit({ node, pos, inList: parent?.type.name === "listItem" || parent?.type.name === "taskItem" });
    return false;
  });

/** Stil silindiyse yerine geçecek olan. */
const successor = (from: StyleSheet, to: StyleSheet, style: StyleDef) => chainOf(from, style).map((item) => styleOfId(to, item.id)).find((item) => item && isTextStyle(item)) ?? to[0]!;

/**
 * Belgeyi yeni tanımlara geçirir. Eski stille aynı olan her özellik yenisini alır, elle değiştirilmiş olan yerinde kalır.
 */
export function restyle(tr: Transaction, before: StyleSheet, after: StyleSheet) {
  const signature = (sheet: StyleSheet, style: StyleDef | undefined) => (style ? JSON.stringify([resolveProps(sheet, style), levelOf(sheet, style), style.type]) : "");
  const changed = new Set(before.filter((style) => signature(before, style) !== signature(after, styleOfId(after, style.id))).map((style) => style.id));
  if (!changed.size) return;
  eachBlock(tr.doc, (block) => {
    const style = styleOf(block.node, before);
    const touched = changed.has(style.id) || runsOf(block.node).some((run) => changed.has(characterIdOf(run.node.marks) ?? ""));
    if (!touched) return;
    const next = successor(before, after, style);
    const was = resolveProps(before, style);
    const will = resolveProps(after, next);
    const moved = (key: PropKey, current: unknown, old: unknown, wanted: unknown) => {
      if (!matches(key, current, old)) return undefined;
      return wanted === undefined ? (old === undefined ? undefined : fallback(key)) : wanted;
    };
    rewrite(tr, block, after, {
      style: next,
      block: (key, current) => moved(key, current[key], was[key], will[key]),
      run: (key, run) => {
        const old = characterProps(before, characterStyleOf(run.node.marks, before))[key] ?? was[key];
        const wanted = characterProps(after, characterStyleOf(run.node.marks, after))[key] ?? will[key];
        return moved(key, run.value[key], old, wanted);
      },
      character: (run) => (characterIdOf(run.node.marks) && !characterStyleOf(run.node.marks, after) ? null : undefined),
    });
  });
  tr.doc.descendants((node, pos) => {
    const id = node.attrs.styleName as string | null | undefined;
    if (!id || !changed.has(id)) return;
    const next = styleOfId(after, id);
    if (!next) tr.setNodeAttribute(pos, "styleName", null);
    else if (node.type.name === "table") writeDesign(tr, pos, resolveProps(after, next).table as TableDesign);
    else if (LISTS.includes(node.type.name)) writeList(tr, pos, resolveProps(after, next).list ?? "bullet", id);
  });
}

/** Belgenin stil tanımlarını değiştirir, metni onlara uydurur. Tek geri alma adımıdır. */
export function changeStyles(editor: Editor, template: StyleSheet, change: (current: DocumentStyles) => DocumentStyles | null): void {
  const { state, view } = editor;
  const tr = changeStylesTr(state, template, change);
  if (tr.docChanged) view.dispatch(tr);
}

export function changeStylesTr(state: EditorState, template: StyleSheet, change: (current: DocumentStyles) => DocumentStyles | null, nextTemplate = template): Transaction {
  const tr = untracked(state.tr);
  const before = sheetOf(state.doc, template);
  const next = change(documentStyles(state.doc) ?? { list: [] });
  restyle(tr, before, mergeSheet(nextTemplate, next));
  writeDocumentStyles(tr, next);
  return tr;
}

export const withStyles = (current: DocumentStyles, ...styles: StyleDef[]): DocumentStyles => ({
  ...current,
  list: [...current.list.filter((item) => !styles.some((style) => style.id === item.id)), ...styles],
});

/** Belgede kullanılan stiller, saklanacak tam tanımlarıyla. */
export const usedStyles = (doc: ProseMirrorNode, sheet: StyleSheet) => {
  const counts = countStyles(doc, sheet);
  return sheet.filter((style) => counts.has(style.id));
};

// ---------------------------------------------------------------- Kullanım

interface Instance {
  from: number;
  to: number;
}
function instances(doc: ProseMirrorNode, sheet: StyleSheet): Map<string, Instance[]> {
  const found = new Map<string, Instance[]>();
  const add = (id: string, from: number, to: number, join = false) => {
    const list = found.get(id) ?? [];
    const last = list[list.length - 1];
    if (join && last?.to === from) last.to = to;
    else list.push({ from, to });
    found.set(id, list);
  };
  doc.descendants((node, pos) => {
    const name = node.attrs.styleName as string | null | undefined;
    if (name && styleOfId(sheet, name)) add(name, pos, pos + node.nodeSize);
    if (!node.isTextblock) return true;
    add(styleOf(node, sheet).id, pos + 1, pos + 1 + node.content.size);
    node.forEach((child, offset) => {
      const id = characterIdOf(child.marks);
      if (id && styleOfId(sheet, id)) add(id, pos + 1 + offset, pos + 1 + offset + child.nodeSize, true);
    });
    return false;
  });
  return found;
}

const countCache = new WeakMap<ProseMirrorNode, { sheet: StyleSheet; counts: Map<string, number> }>();
/** Her stilin belgede kaç yerde kullanıldığı. */
export function countStyles(doc: ProseMirrorNode, sheet: StyleSheet): Map<string, number> {
  const cached = countCache.get(doc);
  if (cached?.sheet === sheet) return cached.counts;
  const counts = new Map([...instances(doc, sheet)].map(([id, list]) => [id, list.length]));
  countCache.set(doc, { sheet, counts });
  return counts;
}

/** Stilin kullanıldığı yerlerin metin aralıkları; tablo ve listede içlerindeki paragraflar. */
export function styleRanges(doc: ProseMirrorNode, sheet: StyleSheet, id: string): Instance[] {
  const type = styleOfId(sheet, id)?.type;
  const list = instances(doc, sheet).get(id) ?? [];
  const ranges = type === "table" || type === "list" ? list.flatMap(({ from, to }) => {
    const inner: Instance[] = [];
    doc.nodesBetween(from, to, (node, pos) => {
      if (node.isTextblock && pos >= from) inner.push({ from: pos + 1, to: pos + 1 + node.content.size });
      return !node.isTextblock;
    });
    return inner;
  }) : list;
  // İç içe listelerde aynı paragraf iki kez gelir.
  return ranges.filter((range, index) => ranges.findIndex((other) => other.from === range.from) === index).sort((a, b) => a.from - b.from);
}

/** Menüde görünecek stiller. Başlık 4, 5 ve 6 bir üst düzey kullanılınca kendiliğinden çıkar. */
export function galleryStyles(sheet: StyleSheet, counts: ReadonlyMap<string, number>): StyleDef[] {
  return sheet.filter((style) => {
    if (!isTextStyle(style) && style.type !== "character") return false;
    if (!style.galleryVisible) return false;
    if (counts.has(style.id)) return true;
    if (style.hideUntilUsed) return false;
    return isReady(style.id) && style.level && style.level > 3 ? counts.has(`heading${style.level - 1}`) : true;
  });
}

// ---------------------------------------------------------------- Elle biçimlendirme

export interface Override {
  key: PropKey;
  /** Bulunan değer; seçimde birden çok değer varsa `mixed`. */
  value: unknown;
  mixed: boolean;
  /** Stilin söylediği. */
  base: unknown;
}
export interface Inspection {
  style: StyleDef;
  character: StyleDef | null;
  block: Override[];
  run: Override[];
}

/** İmleçteki paragrafın stili ve üzerine elle uygulananlar. Yazıda seçim, seçim yoksa paragrafın bütünü okunur. */
export function inspect(state: EditorState, sheet: StyleSheet): Inspection | null {
  const { $from, empty } = state.selection;
  const current = currentBlock(state);
  if (!current) return null;
  const { node, inList } = current;
  const style = styleOf(node, sheet);
  const base = resolveProps(sheet, style);
  const values = readBlock(node);
  const block = BLOCK_KEYS.filter((key) => !(inList && LIST_OWNED.includes(key)) && !matches(key, values[key], base[key])).map((key) => ({ key, value: values[key], mixed: false, base: base[key] ?? fallback(key) }));
  const all = selectedParts(state).find((part) => part.node === node);
  const runs = !empty && all && all.to > all.from ? selectedRuns([all]) : runsOf(node);
  const run: Override[] = [];
  for (const key of RUN_KEYS) {
    const off = runs.filter(({ node: child, value }) => {
      if (!child.text?.trim()) return false;
      return !matches(key, value[key], characterProps(sheet, characterStyleOf(child.marks, sheet))[key] ?? base[key]);
    });
    if (off.length) run.push({ key, value: off[0]!.value[key], mixed: off.some((item) => !same(item.value[key], off[0]!.value[key])), base: base[key] ?? fallback(key) });
  }
  const marks = state.storedMarks ?? (empty ? $from.marks() : (runs[0]?.node.marks ?? []));
  return { style, character: characterStyleOf(marks, sheet) ?? null, block, run };
}

/** Elle verilmiş biçimi stile döndürür; anahtar verilmezse hepsini. Seçim yoksa paragrafın bütününe uygulanır. */
export function resetOverrides(editor: Editor, sheet: StyleSheet, only?: PropKey): void {
  const { state, view } = editor;
  const tr = untracked(state.tr);
  const { empty } = state.selection;
  const parts = new Map(selectedParts(state).map((part) => [part.pos, part]));
  for (const block of selectedBlocks(state)) {
    const style = styleOf(block.node, sheet);
    const base = resolveProps(sheet, style);
    const back = (key: PropKey, current: unknown, wanted: unknown) => (only && only !== key) || matches(key, current, wanted) ? undefined : (wanted ?? (wanted === null ? null : fallback(key)));
    rewrite(tr, block, sheet, {
      style,
      block: (key, current) => back(key, current[key], base[key]),
      run: () => undefined,
    });
    const part = parts.get(block.pos);
    if (!part) continue;
    const now = tr.doc.nodeAt(block.pos)!;
    for (const run of selectedRuns([{ ...part, node: now, ...(empty ? { from: block.pos + 1, to: block.pos + 1 + now.content.size } : {}) }])) {
      const character = characterProps(sheet, characterStyleOf(run.node.marks, sheet));
      const value: Record<string, unknown> = { ...run.value };
      for (const key of RUN_KEYS) {
        const next = back(key, run.value[key], character[key] ?? base[key]);
        if (next !== undefined) value[key] = next;
      }
      writeRun(tr, run.from, run.to, run.node.marks, run.value, value as unknown as FullRun, implicitOf(headingLevel(now), now.attrs.plain === true), undefined);
    }
  }
  view.dispatch(tr.setStoredMarks(null));
  view.focus();
}

/** Karakter stilini seçili yazıdan, seçim yoksa imleçteki parçadan kaldırır. */
export function clearCharacterStyle(editor: Editor, sheet: StyleSheet): void {
  const { state } = editor;
  const style = characterStyleOf(selectedRuns(wordParts(state))[0]?.node.marks ?? [], sheet);
  if (style) applyCharacter(editor, sheet, style);
}

/** İmleçteki paragrafın görünüşü, verilen stilin yeni tanımı olarak. */
export function captureProps(state: EditorState, sheet: StyleSheet, style: StyleDef): StyleProps {
  const current = currentBlock(state);
  if (!current) return style.props;
  const { node, inList } = current;
  const old = resolveProps(sheet, style);
  const parts = selectedParts(state).filter((part) => part.to > part.from);
  const runs = wordy(parts.length ? selectedRuns(parts) : runsOf(node));
  const uniform = Object.fromEntries(
    RUN_KEYS.filter((key) => runs.length && runs.every((run) => same(run.value[key], runs[0]!.value[key]))).map((key) => [key, runs[0]!.value[key]]),
  ) as RunProps;
  // Yazı tipi hiç söylenmediyse ve varsayılansa stil onu yine söylemez.
  if (old.fontFamily === undefined && uniform.fontFamily === DEFAULT_FONT) delete uniform.fontFamily;
  if (style.type === "character") {
    const base = resolveProps(sheet, styleOf(node, sheet));
    return Object.fromEntries(RUN_KEYS.filter((key) => uniform[key] !== undefined && (old[key] !== undefined || !same(uniform[key], base[key]))).map((key) => [key, uniform[key]]));
  }
  const block = readBlock(node);
  const wanted: TextProps = { ...old, ...uniform };
  for (const key of BLOCK_KEYS) if (!(inList && LIST_OWNED.includes(key))) (wanted as Record<string, unknown>)[key] = block[key];
  return ownProps(sheet, style, { ...wanted, list: style.props.list });
}

// ---------------------------------------------------------------- Kalın

const boldByNature = (node: ProseMirrorNode) => headingLevel(node) !== null && "plain" in node.attrs && node.attrs.plain !== true;

/** Başlık işaretsiz de kalındır; düğme bunu da gösterir. */
export function isBold(editor: Editor): boolean {
  if (editor.isActive("bold")) return true;
  const blocks = selectedBlocks(editor.state);
  return blocks.length > 0 && blocks.every((block) => boldByNature(block.node));
}

/** Kalını açar, kapatır. Başlıkta kalın yazı tipinden değil başlıktan gelir; önce işarete çevrilir ki kapatılabilsin. */
export function toggleBold(editor: Editor): void {
  const blocks = selectedBlocks(editor.state).filter((block) => boldByNature(block.node));
  if (!blocks.length) {
    editor.chain().focus().toggleBold().run();
    return;
  }
  editor
    .chain()
    .focus()
    .command(({ tr, state }) => {
      const mark = state.schema.marks.bold!.create();
      for (const { node, pos } of blocks) {
        tr.setNodeAttribute(pos, "plain", true);
        tr.addMark(pos + 1, pos + 1 + node.content.size, mark);
      }
      if (tr.selection.empty) tr.setStoredMarks(mark.addToSet(tr.selection.$from.marks()));
      return true;
    })
    .toggleBold()
    .run();
}
