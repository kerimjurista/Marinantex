import type { TableDesign } from "../table/commands";

export type StyleType = "paragraph" | "character" | "linked" | "table" | "list";
export type ListKind = "bullet" | "decimal" | "lower-alpha" | "upper-roman" | "multilevel";
export type StyleBorder = "box" | "top" | "bottom" | "left";
export type StyleAlign = "left" | "center" | "right" | "justify";

/** Yazıya ait özellikler. */
export interface RunProps {
  /** Verilmezse paragrafın kendi yazı tipi korunur. */
  fontFamily?: string;
  /** Punto. */
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  /** `null` otomatik renktir. */
  color?: string | null;
}

/** Paragrafa ait özellikler; boşluklar punto, girintiler santimetredir. */
export interface BlockProps {
  /** Verilmezse paragrafın kendi hizası korunur. */
  textAlign?: StyleAlign;
  lineHeight?: number;
  spaceBefore?: number;
  spaceAfter?: number;
  indentLeft?: number;
  indentRight?: number;
  /** Eksi değer asılı girintidir. */
  firstLine?: number;
  tabStops?: string | null;
  border?: StyleBorder | null;
  shading?: string | null;
}

export type TextProps = RunProps & BlockProps;
export interface StyleProps extends TextProps {
  /** Liste stilinde ve maddeli paragraf stilinde kullanılır. */
  list?: ListKind | null;
  table?: TableDesign;
}

export interface StyleDef {
  id: string;
  name: string;
  type: StyleType;
  /** Yazılmayan özellikler bu stilden gelir; `null` "Stil yok" demektir. */
  parentStyleId: string | null;
  /** Paragrafın sonunda Enter'a basınca geçilecek stil; `null` aynı stille sürer. */
  nextStyleId: string | null;
  /** "Mod-Alt-1" biçiminde; Mod, Mac'te Command, diğerlerinde Ctrl'dir. */
  shortcuts: string[];
  /** "template" olan stil kişinin yeni belgelerine de gelir. */
  scope: "document" | "template";
  galleryVisible: boolean;
  /** Menüde yalnız belgede kullanılınca görünür. */
  hideUntilUsed: boolean;
  autoUpdate: boolean;
  /** Anahat düzeyi, 1-6. */
  level?: number;
  /** Yalnız bu stilin kendi yazdıkları; gerisi üst stilden gelir. */
  props: StyleProps;
}

/** Belgeyle birlikte saklanan stiller. */
export interface DocumentStyles {
  /** Şablona bakılmaz, hazır stiller geçerlidir. */
  ignoreTemplate?: boolean;
  list: StyleDef[];
}

export type StyleSheet = readonly StyleDef[];

export const RUN_KEYS = ["fontFamily", "fontSize", "bold", "italic", "underline", "color"] as const;
export const BLOCK_KEYS = ["textAlign", "lineHeight", "spaceBefore", "spaceAfter", "indentLeft", "indentRight", "firstLine", "tabStops", "border", "shading"] as const;
export type RunKey = (typeof RUN_KEYS)[number];
export type BlockKey = (typeof BLOCK_KEYS)[number];
export type PropKey = RunKey | BlockKey;

export const DEFAULT_FONT = "Times New Roman";
export const DEFAULT_SIZE_PT = 12;
export const HEADING_SIZE_PT: Record<number, number> = { 1: 16, 2: 14, 3: 13, 4: 12, 5: 12, 6: 12 };

/** "Normal metin" ve üst stili olmayan paragraf stillerinin tabanı. Yazı tipi ve hiza bilerek boştur. */
const PLAIN: TextProps = {
  fontSize: DEFAULT_SIZE_PT,
  bold: false,
  italic: false,
  underline: false,
  color: null,
  lineHeight: 1,
  spaceBefore: 0,
  spaceAfter: 0,
  indentLeft: 0,
  indentRight: 0,
  firstLine: 0,
  tabStops: null,
  border: null,
  shading: null,
};

const GRAY = "#595959";

function ready(id: string, name: string, props: StyleProps, rest: Partial<StyleDef> = {}): StyleDef {
  return {
    id,
    name,
    type: "paragraph",
    parentStyleId: id === "normal" ? null : "normal",
    nextStyleId: null,
    shortcuts: [],
    scope: "document",
    galleryVisible: true,
    hideUntilUsed: false,
    autoUpdate: false,
    props,
    ...rest,
  };
}
const heading = (level: number, props: StyleProps = {}) =>
  ready(`heading${level}`, `Başlık ${level}`, { bold: true, fontSize: HEADING_SIZE_PT[level], ...props }, { type: "linked", level, nextStyleId: "normal", shortcuts: level <= 4 ? [`Mod-Alt-${level}`] : [] });
const used = { hideUntilUsed: true };
const character = (id: string, name: string, props: RunProps) => ready(id, name, props, { type: "character", parentStyleId: null, ...used });

export const READY_STYLES: StyleSheet = [
  ready("normal", "Normal metin", {}, { shortcuts: ["Mod-Alt-0"] }),
  ready("noSpacing", "Aralık Yok", { lineHeight: 1, spaceBefore: 0, spaceAfter: 0 }),
  ready("title", "Başlık", { fontSize: 28, spaceAfter: 4 }, { type: "linked", nextStyleId: "normal" }),
  ready("subtitle", "Alt başlık", { fontSize: 14, color: GRAY, spaceAfter: 8 }, { type: "linked", nextStyleId: "normal" }),
  heading(1),
  heading(2),
  heading(3),
  heading(4, { italic: true }),
  heading(5, { color: GRAY }),
  heading(6, { color: GRAY, italic: true }),
  ready("quote", "Alıntı", { italic: true, textAlign: "justify", indentLeft: 1.25, indentRight: 1.25, spaceBefore: 6, spaceAfter: 6 }, { type: "linked", ...used }),
  ready("listParagraph", "Liste paragrafı", { indentLeft: 1.27 }, used),
  ready("court", "Mahkeme başlığı", { bold: true, textAlign: "center", spaceAfter: 12 }, used),
  ready("section", "Bölüm başlığı", { bold: true, textAlign: "left", spaceBefore: 12, spaceAfter: 6 }, used),
  ready("party", "Taraf satırı", { textAlign: "left", indentLeft: 4, firstLine: -4, tabStops: "113.4:0:0", spaceAfter: 6 }, used),
  ready("body", "Açıklama", { textAlign: "justify", firstLine: 1.25, lineHeight: 1.5, spaceAfter: 6 }, used),
  ready("signature", "İmza bölümü", { textAlign: "center", indentLeft: 9 }, used),
  ready("tocTitle", "İçindekiler başlığı", { bold: true, textAlign: "center", spaceAfter: 6 }, { ...used, galleryVisible: false }),
  ready("toc1", "İçindekiler 1", { textAlign: "left", spaceAfter: 2 }, { ...used, galleryVisible: false }),
  ready("toc2", "İçindekiler 2", { textAlign: "left", indentLeft: 0.75, spaceAfter: 2 }, { ...used, galleryVisible: false }),
  ready("toc3", "İçindekiler 3", { textAlign: "left", indentLeft: 1.5, spaceAfter: 2 }, { ...used, galleryVisible: false }),
  character("emphasis", "Vurgu", { italic: true }),
  character("strong", "Güçlü", { bold: true }),
  character("subtleReference", "Hafif Başvuru", { color: GRAY }),
  character("intenseReference", "Güçlü Başvuru", { bold: true, color: "#0f4761" }),
  character("bookTitle", "Kitap Başlığı", { bold: true, italic: true }),
  ready("tableGrid", "Tablo Kılavuzu", { table: "grid" }, { type: "table", parentStyleId: null, ...used }),
  ready("tableHeader", "Başlıklı Tablo", { table: "header" }, { type: "table", parentStyleId: null, ...used }),
  ready("tableBanded", "Şeritli Tablo", { table: "banded" }, { type: "table", parentStyleId: null, ...used }),
  ready("tableLines", "Çizgili Tablo", { table: "lines" }, { type: "table", parentStyleId: null, ...used }),
  ready("listBullet", "Madde İşaretli Liste", { list: "bullet" }, { type: "list", parentStyleId: null, ...used }),
  ready("listNumber", "Numaralı Liste", { list: "decimal" }, { type: "list", parentStyleId: null, ...used }),
  ready("listMultilevel", "Çok Düzeyli Liste", { list: "multilevel" }, { type: "list", parentStyleId: null, ...used }),
];

/** Belgede adı yazmayan paragrafta görünüşe bakılarak tanınmayan stiller. */
const NAMED_ONLY = new Set(["normal", "noSpacing", "tocTitle", "toc1", "toc2", "toc3"]);
/** Stil, hazır hâlinden farklı değil; kapsam sayılmaz. */
export function isUntouched(style: StyleDef): boolean {
  const original = READY_STYLES.find((item) => item.id === style.id);
  return Boolean(original) && JSON.stringify({ ...style, scope: "" }) === JSON.stringify({ ...original, scope: "" });
}
export const isReady = (id: string) => READY_STYLES.some((style) => style.id === id);

export const styleOfId = (sheet: StyleSheet, id: string | null | undefined): StyleDef | undefined => (id ? sheet.find((style) => style.id === id) : undefined);
export const isTextStyle = (style: StyleDef) => style.type === "paragraph" || style.type === "linked";

/** Stilden köke doğru üst stiller; kendine dönen zincir kesilir. */
export function chainOf(sheet: StyleSheet, style: StyleDef): StyleDef[] {
  const chain = [style];
  for (let parent = styleOfId(sheet, style.parentStyleId); parent && !chain.includes(parent) && chain.length < 12; parent = styleOfId(sheet, parent.parentStyleId)) chain.push(parent);
  return chain;
}

const resolvedCache = new WeakMap<StyleSheet, Map<string, StyleProps>>();

/** Stilin üst stillerle birlikte tam görünümü. Karakter stilinde yalnız yazdığı özellikler bulunur. */
export function resolveProps(sheet: StyleSheet, style: StyleDef): StyleProps {
  let known = resolvedCache.get(sheet);
  if (!known) resolvedCache.set(sheet, (known = new Map()));
  const own = styleOfId(sheet, style.id) === style;
  const cached = own ? known.get(style.id) : undefined;
  if (cached) return cached;
  const props: StyleProps = Object.assign({}, isTextStyle(style) ? PLAIN : {}, ...chainOf(sheet, style).reverse().map((item) => item.props));
  // Madde imi üst stilden gelmez; her stil kendisi ister.
  if (isTextStyle(style)) props.list = style.props.list ?? null;
  if (own) known.set(style.id, props);
  return props;
}

export const levelOf = (sheet: StyleSheet, style: StyleDef): number | null => (isTextStyle(style) ? (chainOf(sheet, style).find((item) => item.level)?.level ?? null) : null);

/** Hazır stillerin üstüne şablon, onun üstüne belgenin kendi stilleri konur. */
export function mergeSheet(template: readonly StyleDef[], document: DocumentStyles | null | undefined): StyleSheet {
  const layers = [...(document?.ignoreTemplate ? [] : template), ...(document?.list ?? [])];
  if (!layers.length) return READY_STYLES;
  const changed = new Map(layers.map((style) => [style.id, style]));
  return [...READY_STYLES.map((style) => ({ ...(changed.get(style.id) ?? style), ...(style.level ? { level: style.level } : {}) })), ...[...changed.values()].filter((style) => !isReady(style.id))];
}

/** Üst stille aynı olan özellikleri yazmaz; böylece üst stil değişince bunlar da değişir. */
export function ownProps(sheet: StyleSheet, style: StyleDef, wanted: StyleProps): StyleProps {
  const parent = styleOfId(sheet, style.parentStyleId);
  const base: StyleProps = parent ? resolveProps(sheet, parent) : isTextStyle(style) ? PLAIN : {};
  return Object.fromEntries(
    Object.entries(wanted).filter(([key, value]) => value !== undefined && (key === "list" ? value !== null : value !== base[key as keyof StyleProps])),
  );
}

/** Başka paragraflarda görünüşten tanınabilecek stiller; Normal'le aynı görünen stil her paragrafı üstüne almasın. */
const recognised = new WeakMap<StyleSheet, StyleDef[]>();
export function recognisableStyles(sheet: StyleSheet): StyleDef[] {
  let list = recognised.get(sheet);
  if (!list) {
    const normal = resolveProps(sheet, sheet[0]!);
    list = sheet.filter((style) => {
      if (!isTextStyle(style) || NAMED_ONLY.has(style.id) || levelOf(sheet, style)) return false;
      const props = resolveProps(sheet, style);
      return ([...RUN_KEYS, ...BLOCK_KEYS] as const).some((key) => props[key] !== undefined && props[key] !== normal[key]);
    });
    recognised.set(sheet, list);
  }
  return list;
}

// ---------------------------------------------------------------- Hazır stil setleri

export interface StyleSet {
  id: string;
  name: string;
  hint?: string;
  /** Setin değiştirdiği stiller; diğerleri olduğu gibi kalır. */
  styles: Array<Pick<StyleDef, "id" | "props">>;
}

/** Setlerin yönettiği stiller. */
export const SET_STYLE_IDS = ["normal", "title", "subtitle", "heading1", "heading2", "heading3", "heading4", "heading5", "heading6", "quote"] as const;
const headings = (props: StyleProps, sizes: number[] = [16, 14, 13, 12, 12, 12]) => sizes.map((fontSize, index) => ({ id: `heading${index + 1}`, props: { bold: true, ...props, fontSize } }));

export const READY_SETS: StyleSet[] = [
  { id: "default", name: "Sade", hint: "Editörün ilk hâli", styles: SET_STYLE_IDS.map((id) => ({ id, props: styleOfId(READY_STYLES, id)!.props })) },
  {
    id: "official",
    name: "Resmî",
    hint: "1,5 aralık, koyu ve ortalı ana başlık",
    styles: [
      { id: "normal", props: { fontFamily: "Times New Roman", lineHeight: 1.5, spaceAfter: 6, textAlign: "justify" } },
      { id: "title", props: { fontSize: 16, bold: true, textAlign: "center", spaceAfter: 12 } },
      { id: "subtitle", props: { fontSize: 13, textAlign: "center", spaceAfter: 12 } },
      ...headings({ textAlign: "left", spaceBefore: 12 }, [14, 13, 12, 12, 12, 12]).map((item, index) => (index ? item : { ...item, props: { ...item.props, textAlign: "center" as const } })),
    ],
  },
  {
    id: "modern",
    name: "Modern",
    hint: "Arial, lacivert başlıklar",
    styles: [
      { id: "normal", props: { fontFamily: "Arial", fontSize: 11, lineHeight: 1.15, spaceAfter: 8 } },
      { id: "title", props: { fontSize: 26, bold: true, color: "#1f3864", spaceAfter: 6 } },
      { id: "subtitle", props: { fontSize: 13, color: GRAY, spaceAfter: 12 } },
      ...headings({ color: "#1f3864", spaceBefore: 12, spaceAfter: 4 }),
    ],
  },
  {
    id: "compact",
    name: "Sıkışık",
    hint: "Daha az sayfa: 11 punto, tek aralık",
    styles: [
      { id: "normal", props: { fontSize: 11, lineHeight: 1, spaceAfter: 2 } },
      { id: "title", props: { fontSize: 18, bold: true, spaceAfter: 2 } },
      { id: "subtitle", props: { fontSize: 12, color: GRAY, spaceAfter: 4 } },
      ...headings({ spaceBefore: 6 }, [13, 12, 11, 11, 11, 11]),
    ],
  },
  {
    id: "report",
    name: "Rapor",
    hint: "Altı çizgili bölüm başlıkları",
    styles: [
      { id: "normal", props: { lineHeight: 1.15, spaceAfter: 8 } },
      { id: "title", props: { fontSize: 24, bold: true, border: "bottom", spaceAfter: 12 } },
      { id: "subtitle", props: { fontSize: 13, italic: true, color: GRAY, spaceAfter: 12 } },
      ...headings({ spaceBefore: 14, spaceAfter: 6 }).map((item, index) => (index ? item : { ...item, props: { ...item.props, border: "bottom" as const } })),
    ],
  },
];

/** Setteki stilleri belgenin stillerine işler. */
export function applySet(sheet: StyleSheet, set: StyleSet): StyleDef[] {
  return set.styles.flatMap(({ id, props }) => {
    const style = styleOfId(sheet, id);
    return style ? [{ ...style, props }] : [];
  });
}

// ---------------------------------------------------------------- Denetim

const TYPES: readonly StyleType[] = ["paragraph", "character", "linked", "table", "list"];
const LISTS: readonly ListKind[] = ["bullet", "decimal", "lower-alpha", "upper-roman", "multilevel"];
const DESIGNS: readonly TableDesign[] = ["grid", "header", "banded", "lines", "outline", "none"];
const between = (min: number, max: number) => (value: unknown) => typeof value === "number" && value >= min && value <= max;
const flag = (value: unknown) => typeof value === "boolean";
const color = (value: unknown) => value === null || (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value));
const PROP_CHECKS: Record<keyof StyleProps, (value: unknown) => boolean> = {
  fontFamily: (value) => typeof value === "string" && /^[\p{L}\d ,"'-]{1,120}$/u.test(value),
  fontSize: between(1, 200),
  bold: flag,
  italic: flag,
  underline: flag,
  color,
  textAlign: (value) => ["left", "center", "right", "justify"].includes(value as string),
  lineHeight: between(0.5, 10),
  spaceBefore: between(0, 400),
  spaceAfter: between(0, 400),
  indentLeft: between(-5, 20),
  indentRight: between(-5, 20),
  firstLine: between(-20, 20),
  tabStops: (value) => value === null || (typeof value === "string" && /^[\d.:,]{1,200}$/.test(value)),
  border: (value) => value === null || ["box", "top", "bottom", "left"].includes(value as string),
  shading: color,
  list: (value) => value === null || LISTS.includes(value as ListKind),
  table: (value) => DESIGNS.includes(value as TableDesign),
};
const ID = /^[\w-]{1,40}$/;
const SHORTCUT = /^Mod-Alt-(?:Shift-)?[A-Z0-9]$/;
const record = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);
export const MAX_STYLE_NAME = 40;
const isName = (value: unknown) => typeof value === "string" && value.trim() === value && value.length > 0 && value.length <= MAX_STYLE_NAME && !/\p{Cc}/u.test(value);

export const isStyleProps = (value: unknown): value is StyleProps =>
  record(value) && Object.entries(value).every(([key, item]) => Object.hasOwn(PROP_CHECKS, key) && PROP_CHECKS[key as keyof StyleProps](item));

const DEF_KEYS = ["id", "name", "type", "parentStyleId", "nextStyleId", "shortcuts", "scope", "galleryVisible", "hideUntilUsed", "autoUpdate", "level", "props"];
const link = (value: unknown) => value === null || (typeof value === "string" && ID.test(value));

/** Belgeden, hesaptan veya başka bir dosyadan gelen stil yazıldığı gibi kullanılmaz; önce buradan geçer. */
export function isStyleDef(value: unknown): value is StyleDef {
  return (
    record(value) &&
    Object.keys(value).every((key) => DEF_KEYS.includes(key)) &&
    typeof value.id === "string" && ID.test(value.id) &&
    isName(value.name) &&
    TYPES.includes(value.type as StyleType) &&
    link(value.parentStyleId) &&
    link(value.nextStyleId) &&
    Array.isArray(value.shortcuts) && value.shortcuts.length <= 2 && value.shortcuts.every((item) => typeof item === "string" && SHORTCUT.test(item)) &&
    (value.scope === "document" || value.scope === "template") &&
    flag(value.galleryVisible) && flag(value.hideUntilUsed) && flag(value.autoUpdate) &&
    (value.level === undefined || (Number.isInteger(value.level) && between(1, 6)(value.level))) &&
    isStyleProps(value.props)
  );
}

export const isStyleSet = (value: unknown): value is StyleSet =>
  record(value) && Object.keys(value).every((key) => ["id", "name", "styles"].includes(key)) &&
  typeof value.id === "string" && ID.test(value.id) && isName(value.name) &&
  Array.isArray(value.styles) && value.styles.length <= SET_STYLE_IDS.length &&
  value.styles.every((item) => record(item) && Object.keys(item).length === 2 && (SET_STYLE_IDS as readonly unknown[]).includes(item.id) && isStyleProps(item.props));

export function readDocumentStyles(value: unknown): DocumentStyles | null {
  if (!record(value) || !Array.isArray(value.list)) return null;
  const list = value.list.filter(isStyleDef);
  return list.length || value.ignoreTemplate === true ? { ...(value.ignoreTemplate === true ? { ignoreTemplate: true } : {}), list } : null;
}
