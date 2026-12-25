import type { JSONContent } from "@tiptap/react";

export type DocAlignment = "left" | "center" | "right" | "justify";

export interface InlineStyle {
  fontFamily?: string;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  subscript?: boolean;
  superscript?: boolean;
  /** #rrggbb */
  color?: string;
  /** #rrggbb */
  background?: string;
  /** Bağlantı adresi; PDF ve Word'e yazılır, UDF'de karşılığı yoktur. */
  link?: string;
}

export interface ImageData {
  mime: "image/png" | "image/jpeg" | "image/gif";
  base64: string;
  /** UDF dosyasındaki boyut. */
  widthPt?: number;
  heightPt?: number;
  /** Editörde seçilen, sayfa genişliğine oranlı boyut. Varsa diğerinin yerine geçer. */
  widthPercent?: number;
}

export interface TextInline {
  kind: "text";
  text: string;
  style: InlineStyle;
  /** Dipnot numarasıysa notun metni. */
  footnote?: string;
}

export interface TabInline {
  kind: "tab";
  style: InlineStyle;
}

export interface LineBreakInline {
  kind: "lineBreak";
}

/** Yazıyla aynı satırda veya tablo hücresinde duran görsel. */
export interface ImageInline extends ImageData {
  kind: "image";
}

export type InlineNode = TextInline | TabInline | LineBreakInline | ImageInline;

/** Otomatik numaralı veya madde işaretli paragraf. */
export interface UdfListItem {
  kind: "number" | "bullet";
  value: number;
  /** İç içe listede düzey; yoksa 1. */
  level?: number;
  /** UYAP'ın liste öznitelikleri (NumberType, LeftIndent gibi). */
  attrs: Record<string, string>;
}

export interface ParagraphNode {
  kind: "paragraph";
  alignment: DocAlignment;
  inlines: InlineNode[];
  preserveEmpty: boolean;
  sourceNodeType: string;
  /** Ölçüler piksel cinsindendir. */
  indentLeft?: number;
  indentRight?: number;
  /** Eksi değer asılı girintidir: ilk satır diğerlerinden solda başlar. */
  firstLineIndent?: number;
  /** UDF'deki sekme durakları, "konum:hizalama:dolgu" listesi (pt). */
  tabStops?: string;
  spaceBefore?: number;
  spaceAfter?: number;
  /** Satır aralığı çarpanı; 1 tek aralıktır. */
  lineHeight?: number;
  /** Yalnız PDF ve Word'e geçen sayfa kuralları; UDF'de karşılıkları görülmedi. */
  keepNext?: boolean;
  keepLines?: boolean;
  singleLines?: boolean;
  /** Anahat düzeyi, 1-6; Word'ün gezinti bölmesini ve PDF yer imlerini besler. */
  outline?: number;
  /** Paragraf kenarlığı ve zemin rengi; UDF'de karşılıkları görülmedi. */
  border?: "box" | "top" | "bottom" | "left";
  shading?: string;
  /** Varsa `inlines` dizisinin ilk öğesi madde iminin düz metin karşılığıdır. */
  list?: UdfListItem;
}

export interface TableCellNode {
  kind: "tableCell";
  colSpan: number;
  rowSpan: number;
  paragraphs: ParagraphNode[];
  /** Hücrenin dolgu rengi, #rrggbb. */
  background?: string;
  /** Yazının hücredeki dikey yeri; yoksa üstte. */
  verticalAlign?: "middle" | "bottom";
  /** Görünen kenarlar ("t", "r", "b", "l" harfleri). Yoksa tablonun kenarlığı geçerlidir. */
  edges?: string;
}

export interface TableRowNode {
  kind: "tableRow";
  cells: TableCellNode[];
  /** Satırın en az yüksekliği (px). */
  height?: number;
}

export interface TableNode {
  kind: "table";
  border: "single" | "none";
  rows: TableRowNode[];
  /** Sütunların birbirine göre genişlikleri. */
  columnWidths?: number[];
}

export interface ImageNode extends ImageData {
  kind: "image";
  alignment: DocAlignment;
}

export interface PageBreakNode {
  kind: "pageBreak";
}

export type BlockNode = ParagraphNode | TableNode | ImageNode | PageBreakNode;

export interface PageMarginsPt {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface DocPage {
  orientation: "portrait" | "landscape";
  marginPreset: "normal" | "narrow" | "wide";
  /** Elle verilen kenar boşlukları; varsa hazır ayarın yerine geçer. */
  margins?: PageMarginsPt;
  headerText: string;
  footerText: string;
  showPageNumbers: boolean;
}

export interface DocWarning {
  code:
    | "UNSUPPORTED_BLOCK"
    | "UNSUPPORTED_INLINE"
    | "UNSUPPORTED_TABLE_NESTING"
    | "TABLE_SPAN_DEGRADED"
    | "FONT_FALLBACK"
    | "EMPTY_DOCUMENT"
    | "PAGE_ORIENTATION"
    | "SIGNATURE_REMOVED"
    | "LIST_AS_TEXT"
    | "SUGGESTIONS_ACCEPTED";
  message: string;
  path: string;
}

export interface UdfPagePart {
  attrs: Record<string, string>;
  blocks: BlockNode[];
}

/**
 * Editörün gösteremediği ama UDF'ye geri yazılması gereken bölümler: antetin
 * biçimi, tam kenar boşlukları ve sayfa numarası ayarları.
 */
export interface UdfSource {
  pageFormat: Record<string, string>;
  header?: UdfPagePart;
  footer?: UdfPagePart;
  /** Dosya açıldığında editöre verilen sadeleştirilmiş ayarlar. */
  page: DocPage;
}

export interface DocModel {
  schemaVersion: 1;
  blocks: BlockNode[];
  warnings: DocWarning[];
  page?: DocPage;
  source?: UdfSource;
}

export interface SelectionSnapshot {
  tiptapNodes: JSONContent[];
  selectionText: string;
}
