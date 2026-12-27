"use client";

import CharacterCount from "@tiptap/extension-character-count";
import Color from "@tiptap/extension-color";
import FontFamily from "@tiptap/extension-font-family";
import Highlight from "@tiptap/extension-highlight";
import Image from "@tiptap/extension-image";
import LinkExtension from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import Table from "@tiptap/extension-table";
import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";
import TableRow from "@tiptap/extension-table-row";
import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import TextAlign from "@tiptap/extension-text-align";
import TextStyle from "@tiptap/extension-text-style";
import Typography from "@tiptap/extension-typography";
import Underline from "@tiptap/extension-underline";
import { Extension, Node, mergeAttributes } from "@tiptap/core";
import { Slice, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import {
  BubbleMenu,
  EditorContent,
  FloatingMenu,
  type Editor,
  type JSONContent,
  useEditor,
} from "@tiptap/react";
import { ArrowRight as RightIcon, ArrowLeft as LeftIcon, Heading1, Heading2, Bold, Italic, Underline as UnderlineIcon, Strikethrough, Loader2, Redo2, RemoveFormatting, Sparkles, Undo2, WandSparkles } from "lucide-react";
import StarterKit from "@tiptap/starter-kit";
import { type ComponentProps, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { createPortal, flushSync } from "react-dom";
import { LAW_DATA } from "@/lib/laws";
import { InlineImage } from "./extensions/inline-image-extension";
import { ImageFileError, needsRedraw, prepareImage, reducedMessage } from "../../lib/editor/image-file";
import { imageDropPosition, insertImage } from "../../lib/editor/insert-image";
import { insertPageBreak as insertPageBreakAt } from "../../lib/editor/page-break";
import { parsePlainText } from "../../lib/editor/clipboard/parsePlainText";
import { DocumentCanvas, ZOOM_STEPS, type Zoom } from "./document-canvas";
import { SimpleToolbar, type ToolbarActions } from "./simple-toolbar";
import { StyledTableView, TableLook } from "../../lib/editor/table/extension";
import { Footnote, FootnoteList } from "../../lib/editor/footnotes";
import { isBold, toggleBold } from "../../lib/editor/styles/apply";
import { DocumentStylesExtension } from "../../lib/editor/styles/extension";
import { Pagination } from "../../lib/editor/pagination";
import { changeSelectedCase, clearFormatting, formatBlocks, insertPlainText } from "../../lib/editor/word-tools";
import {
  cleanPastedHtml,
  copyInternalUdfFragment,
  copyUyapCompatible,
  pasteInternalUdfFragment,
  slicePlainText,
} from "../../lib/editor/clipboard";
import {
  buildTableOfContentsContent,
  buildLegalBlockContent,
  findTableOfContentsRange,
  listLegalBlockDefinitions,
} from "../../lib/editor/legal-blocks";
import { CommentMark } from "../../lib/editor/comment-mark";
import { Proofing } from "../../lib/editor/proofing";
import { SuggestDelete, SuggestInsert, Suggesting } from "../../lib/editor/suggestions";
import { findInDocument, highlightMatches, replaceMatches, revealMatch, type FindMatch } from "../../lib/editor/find-in-document";
import {
  filterDocumentComments,
  normalizeDocumentComments,
  type DocumentCommentFilter,
  type DocumentComment,
} from "../../lib/editor/comments";
import {
  collectTopNoteTags,
  filterDocumentNotes,
  normalizeDocumentNotes,
  type DocumentNote,
  type DocumentNoteScope,
} from "../../lib/editor/document-notes";
import {
  filterDocumentRevisions,
  normalizeDocumentRevisions,
  type DocumentRevision,
  type DocumentRevisionFilter,
} from "../../lib/editor/revisions";
import {
  normalizeDocumentBookmarkReferences,
  normalizeDocumentBookmarks,
  type DocumentBookmark,
  type DocumentBookmarkReference,
} from "../../lib/editor/bookmarks";
import {
  getLegalStylePresetById,
  listLegalStylePresets,
  type LegalStylePresetId,
} from "../../lib/editor/style-presets";
import {
  downloadUdfFromEditorJson,
  firstTabStopPt,
  hasParenthesis,
  numberTypeStyle,
  parseListAttrs,
  isUdfFileName,
  importUdfFile,
  mapEditorJsonToDocModel,
  ptToPx,
  uniqueWarningMessages,
  pageMarginsPt,
  readPageMargins,
  type DocPage,
  type PageMarginsPt,
  type UdfSource,
} from "../../lib/editor/udf";

type Layout = "embedded" | "full";
type DocStatus = "DRAFT" | "REVIEW" | "FINAL" | "ARCHIVED";
type ExportStatus = "QUEUED" | "PROCESSING" | "COMPLETED" | "FAILED" | "EXPIRED";
type SharePermission = "VIEW" | "COMMENT";
type SaveState = "idle" | "saving" | "saved" | "error" | "offline";
type OrderedListStyleValue =
  | "decimal"
  | "lower-alpha"
  | "upper-alpha"
  | "lower-roman"
  | "upper-roman";
type TextDirectionValue = "ltr" | "rtl";
type TableStylePresetValue = "grid" | "compact" | "airy" | "borderless";
type ImageAlignValue = "left" | "center" | "right";
type PageOrientationValue = "portrait" | "landscape";
type PageMarginPresetValue = "normal" | "narrow" | "wide";
type ToolbarMenu =
  | "typography"
  | "color"
  | "table"
  | "insert"
  | "layout"
  | "view"
  | "references"
  | "outline"
  | null;

interface MentionItem {
  id: string;
  label: string;
  text: string;
}

interface MentionPreview {
  id: string;
  label: string;
  text: string;
  pos: number;
  top: number;
  left: number;
}

interface MentionUi {
  query: string;
  from: number;
  to: number;
  top: number;
  left: number;
  selected: number;
  items: MentionItem[];
}

type SlashCommandId =
  | "heading_1"
  | "heading_2"
  | "paragraph"
  | "text_dir_ltr"
  | "text_dir_rtl"
  | "text_dir_auto"
  | "bullet_list"
  | "ordered_list"
  | "task_list"
  | "table"
  | "image_upload"
  | "footnote"
  | "toc"
  | "page_break"
  | "comment_add"
  | "note_add"
  | "bookmark_add"
  | "cross_reference_add"
  | "find_replace_open";

interface SlashCommandItem {
  id: SlashCommandId;
  label: string;
  description: string;
  keywords: string;
}

interface SlashMenuUi {
  query: string;
  from: number;
  to: number;
  top: number;
  left: number;
  selected: number;
  items: SlashCommandItem[];
}

interface OutlineItem {
  id: string;
  level: number;
  text: string;
  pos: number;
}

interface FindSelectionWindow {
  from: number;
  to: number;
}

export interface DocumentPageMeta {
  headerText: string;
  footerText: string;
  showPageNumbers: boolean;
  pageOrientation: PageOrientationValue;
  pageMarginPreset: PageMarginPresetValue;
  /** Elle verilen kenar boşlukları (pt); yalnız sade görünümde ayarlanır. */
  pageMargins?: PageMarginsPt;
}

interface HorizontalScrollHint {
  canScrollLeft: boolean;
  canScrollRight: boolean;
}
interface TemplateItem {
  id: string;
  name: string;
  documentType: string;
  schemaVersion: number;
  canonicalJson: {
    content?: JSONContent;
    [key: string]: unknown;
  };
}

interface ClauseItem {
  id: string;
  title: string;
  category: string;
  bodyJson: JSONContent;
}

interface ExportItem {
  id: string;
  format: "PDF" | "DOCX";
  status: ExportStatus;
  createdAt?: string;
  completedAt?: string | null;
  expiresAt?: string | null;
  fileSizeBytes?: number | null;
  failureReason?: string | null;
}

interface ShareLinkItem {
  id: string;
  permission: SharePermission;
  expiresAt: string;
  createdAt?: string;
  maxViews?: number | null;
  viewCount?: number;
  lastAccessedAt?: string | null;
  revokedAt?: string | null;
  publicUrl?: string;
}

interface DocumentVersionItem {
  id: string;
  versionNumber: number;
  schemaVersion: number;
  snapshotHash: string;
  isFinalSnapshot: boolean;
  createdById: string;
  createdAt: string;
}

interface LockSnapshot {
  id: string;
  userId: string;
  acquiredAt: string;
  expiresAt: string;
}

interface CollaborationPeer {
  id: string;
  updatedAt: number;
  mode: "edit" | "preview";
}

type AiRewriteAction = "enhance" | "summarize" | "tone_serious" | "tone_polite" | "tone_angry";

interface EditorContextMenuState {
  x: number;
  y: number;
  from: number;
  to: number;
  selectedText: string;
}

interface AiRewriteResult {
  id: string;
  action: AiRewriteAction;
  actionLabel: string;
  selectedText: string;
  outputText: string;
  from: number;
  to: number;
  createdAt: string;
}

interface ImageResizeHandleState {
  top: number;
  left: number;
}

interface DocumentListItem {
  id: string;
  title: string;
  status: DocStatus;
  updatedAt: string;
  source: "local" | "remote";
}

interface LocalDocumentRecord {
  id: string;
  title: string;
  status?: DocStatus;
  updatedAt?: string;
}

export interface EditorUnifiedProps {
  documentId?: string;
  layout?: Layout;
  initialContent?: JSONContent;
  lawItems?: MentionItem[];
  readOnly?: boolean;
  parentManaged?: boolean;
  onParentSave?: () => void;
  enableLegacyEvents?: boolean;
  onReady?: (editor: Editor) => void;
  /** Her harfte çağrılır; belge büyükse pahalı olan JSON'a çevirme işi alıcıya bırakılır. */
  onChange?: (doc: ProseMirrorNode) => void;
  /** Üst bilgi, yön ve kenar boşluğu gibi belge gövdesinde olmayan ayarlar. */
  onPageMetaChange?: (pageMeta: DocumentPageMeta | null) => void;
  /** Yalnız yazı araçlarını gösterir; paylaşım, sürüm ve iş akışı panelleri ile "/" ve "@" menüleri kapanır. */
  simple?: boolean;
  /** Sade görünümde açılan dosyanın biçimli anteti, altbilgisi ve tam kenar boşlukları. */
  pageSource?: UdfSource;
  /** Sade görünümde araç çubuğunun üstü: belge adı, menüler ve düğmeler. */
  renderSimpleHeader?: (tools: SimpleEditorTools) => ReactNode;
  /** Sade görünümde araç çubuğundaki "Paragraf ayarları" seçilince çağrılır. */
  onParagraphSettings?: () => void;
  /** Sade araç çubuğuna eklenen belge araçları. */
  toolbarActions?: ToolbarActions;
  /** Metin seçilince çıkan küçük kutunun başındaki ek düğmeler. */
  selectionActions?: ReactNode;
  /** Sade görünümde durum çubuğundaki ek düğmeler. */
  statusActions?: ReactNode;
  /** Sayfanın sağında açılan bölme. */
  sidePanel?: ReactNode;
  /** Sade görünümde araç çubuğu ile sayfa arasındaki uyarılar. */
  notices?: ReactNode;
}

/** Sade görünümün menülerinden çağrılan editör işlemleri ve sayfa ayarları. */
export interface SimpleEditorTools {
  editor: Editor | null;
  readOnly: boolean;
  insertTable: () => void;
  insertImage: () => void;
  /** Görselleri verilen ekran noktasına, nokta yoksa imlecin yanına ekler. */
  insertImageFiles: (files: File[], point?: { left: number; top: number }) => Promise<void>;
  insertPageBreak: () => void;
  find: () => void;
  orientation: PageOrientationValue;
  setOrientation: (value: PageOrientationValue) => void;
  margin: PageMarginPresetValue;
  /** Hazır ayar; elle verilen boşlukları kaldırır. */
  setMargin: (value: PageMarginPresetValue) => void;
  /** Sayfada geçerli kenar boşlukları (pt). */
  margins: PageMarginsPt;
  customMargins: boolean;
  setMargins: (value: PageMarginsPt) => void;
  /** Editörü yeniden kurmadan antet ayarını değiştirir; geri alma geçmişi korunur. */
  setLetterhead: (value: Pick<DocumentPageMeta, "headerText" | "footerText" | "showPageNumbers">) => void;
  zoom: Zoom;
  setZoom: (value: Zoom) => void;
  showRuler: boolean;
  setShowRuler: (value: boolean) => void;
  showOutline: boolean;
  setShowOutline: (value: boolean) => void;
}

/** Sayfa kâğıdı taşanı keser; kutu kaydırılan alana eklenir ki sol kenarda yarım görünmesin. */
const bubbleObservers = new WeakMap<object, ResizeObserver>();
const SIMPLE_BUBBLE_OPTIONS: ComponentProps<typeof BubbleMenu>["tippyOptions"] = {
  duration: 120,
  maxWidth: "none",
  appendTo: () => document.querySelector("[data-document-scroll]") ?? document.body,
  // Kenar boşluğu, yön veya üstteki şeritler değişince seçim yer değiştirir; kutu da onunla gider.
  onShow: (box) => {
    const scroller = document.querySelector("[data-document-scroll]");
    const text = scroller?.querySelector(".ProseMirror");
    if (!scroller || !text || bubbleObservers.has(box)) return;
    const observer = new ResizeObserver(() => void box.popperInstance?.update());
    observer.observe(scroller);
    observer.observe(text);
    // Cetvel gizlenince yalnız içeriğin toplam boyu değişir.
    for (const part of scroller.children) if (!part.contains(box.popper)) observer.observe(part);
    bubbleObservers.set(box, observer);
  },
  onHidden: (box) => {
    bubbleObservers.get(box)?.disconnect();
    bubbleObservers.delete(box);
  },
};
const DEFAULT_DOC_ID = "local-draft-document";
const INITIAL_CONTENT: JSONContent = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Belge metnini yazın..." }] }],
};
const LOCAL_MENTIONS: MentionItem[] = LAW_DATA;
const LOCAL_TEMPLATES: TemplateItem[] = [
  {
    id: "t1",
    name: "Dilekce",
    documentType: "PETITION",
    schemaVersion: 1,
    canonicalJson: {
      content: {
        type: "doc",
        content: [
          { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "ASLIYE HUKUK MAHKEMESINE" }] },
          { type: "paragraph", content: [{ type: "text", text: "Konu: Dava dilekcesidir." }] },
        ],
      },
    },
  },
];
const LOCAL_CLAUSES: ClauseItem[] = [
  {
    id: "c1",
    title: "Yetkili Mahkeme",
    category: "DISPUTE",
    bodyJson: { type: "paragraph", content: [{ type: "text", text: "Yetkili mahkeme Istanbul Mahkemeleridir." }] },
  },
];
const LOCAL_DYNAMIC_FIELDS = [
  { fieldKey: "client_name", label: "Müvekkil Adi", defaultValue: "" },
  { fieldKey: "case_no", label: "Dosya No", defaultValue: "" },
  { fieldKey: "court_name", label: "Mahkeme", defaultValue: "" },
  { fieldKey: "hearing_date", label: "Durusma Tarihi", defaultValue: "" },
] as const;
const LEGAL_BLOCKS = listLegalBlockDefinitions();
const LEGAL_STYLE_PRESETS = listLegalStylePresets();
const QUICK_COLORS = [
  "#000000", "#434343", "#666666", "#999999", "#CCCCCC",
  "#C00000", "#E67E22", "#F1C40F", "#2E7D32", "#1ABC9C",
  "#1976D2", "#283593", "#6A1B9A", "#AD1457", "#FFFFFF",
];
/** Hukuk metnini değiştiren dönüşümler kapalıdır: "(c) bendi" ©, "1/2 hisse" ½ olmamalı. */
const LEGAL_TYPOGRAPHY = {
  emDash: false,
  copyright: false,
  trademark: false,
  servicemark: false,
  registeredTrademark: false,
  oneHalf: false,
  oneQuarter: false,
  threeQuarters: false,
  multiplication: false,
  superscriptTwo: false,
  superscriptThree: false,
  leftArrow: false,
  rightArrow: false,
  plusMinus: false,
  notEqual: false,
} as const;
const LOCAL_DOCUMENT_INDEX_KEY = "editor-unified:document-index";
const SAFE_LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);
const statusText: Record<DocStatus,string> = { DRAFT: "Taslak", REVIEW: "İnceleme", FINAL: "Kesinleşti", ARCHIVED: "Arşiv" };
const DOC_STATUS_TRANSITIONS: Record<DocStatus, DocStatus[]> = {
  DRAFT: ["REVIEW", "ARCHIVED"],
  REVIEW: ["DRAFT", "ARCHIVED", "FINAL"],
  FINAL: ["ARCHIVED"],
  ARCHIVED: ["DRAFT"],
};
const ORDERED_LIST_STYLE_VALUES = [
  "decimal",
  "lower-alpha",
  "upper-alpha",
  "lower-roman",
  "upper-roman",
] as const;
const TABLE_STYLE_PRESET_VALUES = ["grid", "compact", "airy", "borderless"] as const;
const IMAGE_ALIGN_VALUES = ["left", "center", "right"] as const;
const PAGE_ORIENTATION_VALUES = ["portrait", "landscape"] as const;
const PAGE_MARGIN_PRESET_VALUES = ["normal", "narrow", "wide"] as const;

function toSafeDate(input?: string): number {
  if (!input) return 0;
  const parsed = Date.parse(input);
  return Number.isFinite(parsed) ? parsed : 0;
}

function formatDate(input?: string | null): string {
  if (!input) return "-";
  const value = new Date(input);
  if (!Number.isFinite(value.getTime())) return "-";
  return new Intl.DateTimeFormat("tr-TR", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(value);
}

function extractTemplateContent(template: TemplateItem): JSONContent | null {
  const raw = template.canonicalJson?.content;
  if (raw && typeof raw === "object") {
    return raw;
  }
  return null;
}

function fallbackDocumentTitle(docId: string): string {
  if (!docId || docId === DEFAULT_DOC_ID || docId === "new") return "Yeni Belge";
  if (docId.startsWith("local-")) return `Yerel Belge ${docId.slice(6, 10)}`;
  return `Belge ${docId.slice(0, 8)}`;
}

function deriveDocumentTitle(text: string, docId: string): string {
  const firstLine = text
    .split(/\n+/)
    .map((line) => line.trim())
    .find(Boolean);
  if (!firstLine || firstLine === "Belge metnini yazın...") return fallbackDocumentTitle(docId);
  return firstLine.slice(0, 80);
}

function normalizePickerColor(color: string, fallback: string): string {
  return /^#(?:[0-9a-fA-F]{3}){1,2}$/.test(color) ? color : fallback;
}

function parseCssPixel(input: unknown, fallback = 0): number {
  if (typeof input !== "string" || !input.trim()) return fallback;
  const parsed = Number.parseFloat(input.replace("px", "").trim());
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function normalizePageMeta(input: {
  headerText?: unknown;
  footerText?: unknown;
  showPageNumbers?: unknown;
  pageOrientation?: unknown;
  pageMarginPreset?: unknown;
  pageMargins?: unknown;
}): DocumentPageMeta | null {
  const headerText = typeof input.headerText === "string" ? input.headerText.trim() : "";
  const footerText = typeof input.footerText === "string" ? input.footerText.trim() : "";
  const showPageNumbers = input.showPageNumbers === true;
  const pageOrientation = normalizePageOrientation(input.pageOrientation);
  const pageMarginPreset = normalizePageMarginPreset(input.pageMarginPreset);
  const pageMargins = readPageMargins(input.pageMargins);
  const hasCustomLayout =
    pageOrientation !== "portrait" || pageMarginPreset !== "normal" || Boolean(pageMargins);
  if (!headerText && !footerText && !showPageNumbers && !hasCustomLayout) return null;
  return {
    headerText,
    footerText,
    showPageNumbers,
    pageOrientation,
    pageMarginPreset,
    ...(pageMargins ? { pageMargins } : {}),
  };
}

function extractPageMetaFromContent(content: unknown): DocumentPageMeta | null {
  if (!content || typeof content !== "object" || Array.isArray(content)) return null;
  const root = content as Record<string, unknown>;
  if (!root.pageMeta || typeof root.pageMeta !== "object" || Array.isArray(root.pageMeta)) {
    return null;
  }
  return normalizePageMeta(root.pageMeta as Record<string, unknown>);
}

function extractDocumentCommentsFromContent(content: unknown): DocumentComment[] {
  if (!content || typeof content !== "object" || Array.isArray(content)) return [];
  const root = content as Record<string, unknown>;
  return normalizeDocumentComments(root.comments);
}

function extractDocumentNotesFromContent(content: unknown): DocumentNote[] {
  if (!content || typeof content !== "object" || Array.isArray(content)) return [];
  const root = content as Record<string, unknown>;
  return normalizeDocumentNotes(root.notes);
}

function extractDocumentRevisionsFromContent(content: unknown): DocumentRevision[] {
  if (!content || typeof content !== "object" || Array.isArray(content)) return [];
  const root = content as Record<string, unknown>;
  return normalizeDocumentRevisions(root.revisions);
}

function extractDocumentBookmarksFromContent(content: unknown): DocumentBookmark[] {
  if (!content || typeof content !== "object" || Array.isArray(content)) return [];
  const root = content as Record<string, unknown>;
  return normalizeDocumentBookmarks(root.bookmarks);
}

function extractDocumentBookmarkReferencesFromContent(
  content: unknown,
): DocumentBookmarkReference[] {
  if (!content || typeof content !== "object" || Array.isArray(content)) return [];
  const root = content as Record<string, unknown>;
  return normalizeDocumentBookmarkReferences(root.bookmarkReferences);
}

function stripEditorMetaFromContent(content: unknown): JSONContent | null {
  if (!content || typeof content !== "object" || Array.isArray(content)) return null;
  const withoutMeta = { ...(content as Record<string, unknown>) };
  delete withoutMeta.pageMeta;
  delete withoutMeta.comments;
  delete withoutMeta.notes;
  delete withoutMeta.revisions;
  delete withoutMeta.bookmarks;
  delete withoutMeta.bookmarkReferences;
  return withoutMeta as JSONContent;
}

function withEditorMeta(
  content: JSONContent,
  pageMeta: DocumentPageMeta | null,
  comments: DocumentComment[],
  notes: DocumentNote[],
  revisions: DocumentRevision[],
  bookmarks: DocumentBookmark[],
  bookmarkReferences: DocumentBookmarkReference[],
): Record<string, unknown> {
  const root =
    content && typeof content === "object" && !Array.isArray(content)
      ? { ...(content as Record<string, unknown>) }
      : ({ type: "doc", content: [] } as Record<string, unknown>);
  if (pageMeta) {
    root.pageMeta = pageMeta;
  } else {
    delete root.pageMeta;
  }
  if (comments.length > 0) {
    root.comments = comments;
  } else {
    delete root.comments;
  }
  if (notes.length > 0) {
    root.notes = notes;
  } else {
    delete root.notes;
  }
  if (revisions.length > 0) {
    root.revisions = revisions;
  } else {
    delete root.revisions;
  }
  if (bookmarks.length > 0) {
    root.bookmarks = bookmarks;
  } else {
    delete root.bookmarks;
  }
  if (bookmarkReferences.length > 0) {
    root.bookmarkReferences = bookmarkReferences;
  } else {
    delete root.bookmarkReferences;
  }
  return root;
}

function resolveCanonicalContent(payload: unknown): unknown {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  const root = payload as Record<string, unknown>;
  const nested = root.content;
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    return nested;
  }
  return root;
}

function normalizeEditorLinkHref(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const withProtocol = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    if (!SAFE_LINK_PROTOCOLS.has(parsed.protocol)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function normalizeOrderedListStyle(value: unknown): OrderedListStyleValue {
  if (
    typeof value === "string" &&
    (ORDERED_LIST_STYLE_VALUES as readonly string[]).includes(value)
  ) {
    return value as OrderedListStyleValue;
  }
  return "decimal";
}

function normalizeOrderedListLegalHierarchy(value: unknown): boolean {
  if (value === true) return true;
  if (typeof value !== "string") return false;
  const normalized = value.trim().toLowerCase();
  return normalized === "true" || normalized === "1" || normalized === "yes" || normalized === "on";
}

function normalizeTextDirection(value: unknown): TextDirectionValue | null {
  if (value === "ltr" || value === "rtl") {
    return value;
  }
  return null;
}

function normalizeTableStylePreset(value: unknown): TableStylePresetValue {
  if (
    typeof value === "string" &&
    (TABLE_STYLE_PRESET_VALUES as readonly string[]).includes(value)
  ) {
    return value as TableStylePresetValue;
  }
  return "grid";
}

function tableStylePresetCss(value: TableStylePresetValue): string {
  if (value === "compact") {
    return "width:100%;table-layout:fixed;border-collapse:collapse;font-size:0.875rem;";
  }
  if (value === "airy") {
    return "width:100%;table-layout:auto;border-collapse:separate;border-spacing:0 6px;";
  }
  return "width:100%;table-layout:auto;border-collapse:collapse;";
}

function normalizeImageAlign(value: unknown): ImageAlignValue {
  if (
    typeof value === "string" &&
    (IMAGE_ALIGN_VALUES as readonly string[]).includes(value)
  ) {
    return value as ImageAlignValue;
  }
  return "left";
}

function normalizeImageWidthPercent(value: unknown): number {
  if (typeof value === "number") {
    return clampNumber(Math.round(value), 20, 100);
  }
  if (typeof value === "string" && value.trim()) {
    const cleaned = value.replace("%", "").trim();
    const parsed = Number.parseFloat(cleaned);
    if (Number.isFinite(parsed)) {
      return clampNumber(Math.round(parsed), 20, 100);
    }
  }
  return 100;
}

function normalizePageOrientation(value: unknown): PageOrientationValue {
  if (
    typeof value === "string" &&
    (PAGE_ORIENTATION_VALUES as readonly string[]).includes(value)
  ) {
    return value as PageOrientationValue;
  }
  return "portrait";
}

function normalizePageMarginPreset(value: unknown): PageMarginPresetValue {
  if (
    typeof value === "string" &&
    (PAGE_MARGIN_PRESET_VALUES as readonly string[]).includes(value)
  ) {
    return value as PageMarginPresetValue;
  }
  return "normal";
}

function imageAlignCss(value: ImageAlignValue): string {
  if (value === "center") {
    return "display:block;margin-left:auto;margin-right:auto;";
  }
  if (value === "right") {
    return "display:block;margin-left:auto;margin-right:0;";
  }
  return "display:block;margin-left:0;margin-right:auto;";
}

function imageLayoutCss(align: ImageAlignValue, widthPercent: number): string {
  const safeWidth = normalizeImageWidthPercent(widthPercent);
  return `${imageAlignCss(align)}max-width:${safeWidth}%;height:auto;`;
}

function parseNoteTagsInput(raw: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  raw.split(",").forEach((piece) => {
    const normalized = piece.trim().toLocaleLowerCase("tr");
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    tags.push(normalized);
  });
  return tags.slice(0, 8);
}

function readLocalDocumentIndex(): LocalDocumentRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_DOCUMENT_INDEX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LocalDocumentRecord[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => ({
        id: String(item.id || ""),
        title: String(item.title || "").trim(),
        status: item.status,
        updatedAt: item.updatedAt,
      }))
      .filter((item) => item.id)
      .map((item) => ({
        id: item.id,
        title: item.title || fallbackDocumentTitle(item.id),
        status: item.status && ["DRAFT", "REVIEW", "FINAL", "ARCHIVED"].includes(item.status) ? item.status : "DRAFT",
        updatedAt: item.updatedAt || new Date(0).toISOString(),
      }))
      .sort((a, b) => toSafeDate(b.updatedAt) - toSafeDate(a.updatedAt));
  } catch {
    return [];
  }
}

function readApiCtx() {
  if (typeof window === "undefined") return null;
  const token = window.localStorage.getItem("mx_access_token");
  const tenantId = window.localStorage.getItem("mx_tenant_id");
  return {
    apiBaseUrl: process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || "http://localhost:4000",
    token,
    tenantId,
  };
}

function buildApiAuthHeaders(ctx: {
  token: string | null;
  tenantId: string | null;
}): Record<string, string> {
  const headers: Record<string, string> = {};
  if (ctx.token) {
    headers.Authorization = `Bearer ${ctx.token}`;
  }
  if (ctx.tenantId) {
    headers["x-tenant-id"] = ctx.tenantId;
  }
  return headers;
}

async function probeApiAvailability(
  ctx: ReturnType<typeof readApiCtx>,
): Promise<boolean> {
  if (!ctx) return false;
  try {
    const response = await fetch(`${ctx.apiBaseUrl}/auth/me`, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      headers: buildApiAuthHeaders(ctx),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function apiRequest<T>(path: string, init?: RequestInit): Promise<T | null> {
  const ctx = readApiCtx();
  if (!ctx) return null;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(init?.headers as Record<string, string> | undefined),
    ...buildApiAuthHeaders(ctx),
  };
  const response = await fetch(`${ctx.apiBaseUrl}${path}`, {
    ...init,
    credentials: "include",
    headers,
  });
  if (!response.ok) throw new Error(String(response.status));
  const body = await response.text();
  return body ? (JSON.parse(body) as T) : null;
}

function esc(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll("\"", "&quot;")
    .replaceAll("'", "&#39;");
}

function snippetHtml(title: string, content: string): string {
  return `<blockquote><strong>${esc(title || "Alıntı")}</strong><br/>${esc(content).replaceAll("\n", "<br/>")}</blockquote><p></p>`;
}

function findUdfFile(data: DataTransfer | null): File | null {
  return Array.from(data?.files ?? []).find((file) => isUdfFileName(file.name)) ?? null;
}

function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 250);
}

function mentionUi(editor: Editor, source: MentionItem[]): MentionUi | null {
  const { from, empty } = editor.state.selection;
  if (!empty) return null;
  const text = editor.state.doc.textBetween(Math.max(0, from - 120), from, "\n", "\0");
  const match = /(?:^|\s)@([\p{L}0-9_-]*)$/u.exec(text);
  if (!match) return null;
  const rawQuery = match[1] ?? "";
  const query = rawQuery.toLocaleLowerCase("tr");
  const items = source.filter((x) => `${x.label} ${x.text}`.toLocaleLowerCase("tr").includes(query)).slice(0, 6);
  if (!items.length) return null;
  const coords = editor.view.coordsAtPos(from);
  return {
    query: rawQuery,
    from: from - (rawQuery.length + 1),
    to: from,
    top: coords.bottom + 6,
    left: coords.left,
    selected: 0,
    items,
  };
}

const SLASH_COMMANDS: SlashCommandItem[] = [
  { id: "heading_1", label: "Başlık 1", description: "Büyük başlık bloğu", keywords: "h1 baslik title" },
  { id: "heading_2", label: "Başlık 2", description: "Alt başlık bloğu", keywords: "h2 baslik subtitle" },
  { id: "paragraph", label: "Paragraf", description: "Normal metin paragrafı", keywords: "p duz metin paragraph" },
  { id: "text_dir_ltr", label: "Yön LTR", description: "Soldan sağa metin yönü", keywords: "ltr yon soldan saga direction" },
  { id: "text_dir_rtl", label: "Yön RTL", description: "Sağdan sola metin yönü", keywords: "rtl yon sagdan sola direction" },
  { id: "text_dir_auto", label: "Yön Oto", description: "Metin yönünü varsayılana döndürür", keywords: "yon oto auto direction varsayilan" },
  { id: "bullet_list", label: "Madde İmli Liste", description: "• madde listesi", keywords: "liste bullet ul madde" },
  { id: "ordered_list", label: "Numaralı Liste", description: "1. 2. 3. listesi", keywords: "liste ordered ol numarali" },
  { id: "task_list", label: "Görev Listesi", description: "Onay kutulu liste", keywords: "task checklist gorev yapilacaklar" },
  { id: "table", label: "Tablo Ekle", description: "3x3 tablo ekler", keywords: "table tablo hucre satir sutun" },
  { id: "image_upload", label: "Görsel Yükle", description: "Dosyadan görsel ekler", keywords: "image gorsel resim yukle" },
  { id: "footnote", label: "Dipnot Ekle", description: "Seçime dipnot ekler", keywords: "dipnot footnote kaynak basvuru" },
  { id: "toc", label: "İçindekiler Ekle", description: "Başlıklardan TOC üretir", keywords: "icindekiler toc outline" },
  { id: "page_break", label: "Sayfa Sonu", description: "Sayfa kırımı ekler", keywords: "sayfa sonu page break" },
  { id: "comment_add", label: "Yorum Ekle", description: "Seçili metne yorum ekler", keywords: "yorum comment aciklama secim" },
  { id: "note_add", label: "Not Ekle", description: "Belge notu ekler", keywords: "not belge private team" },
  { id: "bookmark_add", label: "Yer İşareti Ekle", description: "Seçime bookmark ekler", keywords: "bookmark yer isareti referans secim" },
  { id: "cross_reference_add", label: "Çapraz Referans", description: "Bookmark için Bkz bağlantısı ekler", keywords: "xref capraz referans bkz link" },
  { id: "find_replace_open", label: "Bul/Değiştir Aç", description: "Bul ve değiştir panelini açar", keywords: "bul degistir find replace search" },
];

function slashMenuUi(editor: Editor, source: SlashCommandItem[]): SlashMenuUi | null {
  const { from, empty } = editor.state.selection;
  if (!empty) return null;
  const text = editor.state.doc.textBetween(Math.max(0, from - 120), from, "\n", "\0");
  const match = /(?:^|\s)\/([\p{L}0-9_-]*)$/u.exec(text);
  if (!match) return null;
  const rawQuery = match[1] ?? "";
  const query = rawQuery.toLocaleLowerCase("tr");
  const items = source
    .filter((item) =>
      `${item.label} ${item.description} ${item.keywords}`.toLocaleLowerCase("tr").includes(query),
    )
    .slice(0, 8);
  if (!items.length) return null;
  const coords = editor.view.coordsAtPos(from);
  return {
    query: rawQuery,
    from: from - (rawQuery.length + 1),
    to: from,
    top: coords.bottom + 6,
    left: coords.left,
    selected: 0,
    items,
  };
}

function executeSlashCommand(input: {
  editor: Editor | null;
  commandId: SlashCommandId;
  range?: { from: number; to: number } | null;
  openImagePicker: () => void;
  openFindReplace: () => void;
  addCommentFromSelection: () => void;
  addNoteFromPrompt: () => void;
  addBookmarkFromSelection: () => void;
  addCrossReference: () => void;
  setMessage: (value: string) => void;
}): boolean {
  const {
    editor,
    commandId,
    range,
    openImagePicker,
    openFindReplace,
    addCommentFromSelection,
    addNoteFromPrompt,
    addBookmarkFromSelection,
    addCrossReference,
    setMessage,
  } = input;
  if (!editor || !editor.isEditable) return false;

  if (range && Number.isFinite(range.from) && Number.isFinite(range.to)) {
    const from = Math.max(1, Math.floor(range.from));
    const to = Math.max(from, Math.floor(range.to));
    editor.chain().focus().deleteRange({ from, to }).run();
  }

  const updateActiveBlockDirection = (direction: TextDirectionValue | null) => {
    if (editor.isActive("heading")) {
      editor.chain().focus().updateAttributes("heading", { dir: direction }).run();
      return;
    }
    editor.chain().focus().updateAttributes("paragraph", { dir: direction }).run();
  };

  switch (commandId) {
    case "heading_1":
      editor.chain().focus().setHeading({ level: 1 }).run();
      setMessage("Başlık 1 uygulandı.");
      return true;
    case "heading_2":
      editor.chain().focus().setHeading({ level: 2 }).run();
      setMessage("Başlık 2 uygulandı.");
      return true;
    case "paragraph":
      editor.chain().focus().setParagraph().run();
      setMessage("Paragraf uygulandı.");
      return true;
    case "text_dir_ltr":
      updateActiveBlockDirection("ltr");
      setMessage("Metin yönü: Soldan sağa.");
      return true;
    case "text_dir_rtl":
      updateActiveBlockDirection("rtl");
      setMessage("Metin yönü: Sağdan sola.");
      return true;
    case "text_dir_auto":
      updateActiveBlockDirection(null);
      setMessage("Metin yönü otomatik.");
      return true;
    case "bullet_list":
      editor.chain().focus().toggleBulletList().run();
      setMessage("Madde imli liste güncellendi.");
      return true;
    case "ordered_list":
      editor.chain().focus().toggleOrderedList().run();
      setMessage("Numaralı liste güncellendi.");
      return true;
    case "task_list":
      editor.chain().focus().toggleTaskList().run();
      setMessage("Görev listesi güncellendi.");
      return true;
    case "table":
      editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
      setMessage("Tablo eklendi.");
      return true;
    case "image_upload":
      openImagePicker();
      setMessage("Görsel seçici açıldı.");
      return true;
    case "footnote": {
      const note = window.prompt("Dipnot metni", "");
      if (note === null || !note.trim()) {
        setMessage("Dipnot ekleme iptal edildi.");
        return true;
      }
      editor.chain().focus().insertFootnote(note.trim()).run();
      setMessage("Dipnot eklendi.");
      return true;
    }
    case "toc": {
      const headings: Array<{ level: number; text: string }> = [];
      editor.state.doc.descendants((node) => {
        if (node.type.name !== "heading") return;
        const text = node.textContent.trim();
        if (!text) return;
        headings.push({
          level: Number(node.attrs.level) || 1,
          text,
        });
      });
      const toc = buildTableOfContentsContent(headings);
      editor.chain().focus().insertContent(toc).run();
      setMessage("İçindekiler eklendi.");
      return true;
    }
    case "page_break":
      insertPageBreakAt(editor);
      setMessage("Sayfa sonu eklendi.");
      return true;
    case "comment_add":
      addCommentFromSelection();
      return true;
    case "note_add":
      addNoteFromPrompt();
      return true;
    case "bookmark_add":
      addBookmarkFromSelection();
      return true;
    case "cross_reference_add":
      addCrossReference();
      return true;
    case "find_replace_open":
      openFindReplace();
      setMessage("Bul/değiştir paneli açıldı.");
      return true;
    default:
      return false;
  }
}

function getSelectedImageElement(editor: Editor | null): HTMLImageElement | null {
  if (!editor) return null;
  if (!editor.isActive("image")) return null;

  const nodeAtSelection = editor.view.nodeDOM(editor.state.selection.from);
  if (nodeAtSelection instanceof HTMLImageElement) {
    return nodeAtSelection;
  }
  if (nodeAtSelection instanceof HTMLElement) {
    const nestedImage = nodeAtSelection.querySelector("img");
    if (nestedImage instanceof HTMLImageElement) {
      return nestedImage;
    }
  }

  const selected = editor.view.dom.querySelector("img.ProseMirror-selectednode");
  if (selected instanceof HTMLImageElement) {
    return selected;
  }

  return null;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    lawMention: { insertLawMention: (attrs: { id: string; label: string; text: string }) => ReturnType };
    dynamicField: { insertDynamicField: (attrs: { fieldKey: string; label: string; value: string }) => ReturnType };
  }
}

const FontSize = Extension.create({
  name: "fontSize",
  addGlobalAttributes() {
    return [{
      types: ["textStyle"],
      attributes: {
        fontSize: {
          default: null,
          parseHTML: (el: HTMLElement) => el.style.fontSize || null,
          renderHTML: (attrs: { fontSize?: string | null }) => (attrs.fontSize ? { style: `font-size:${attrs.fontSize}` } : {}),
        },
      },
    }];
  },
});

const flagAttribute = (name: string, html: string) => ({
  default: null,
  parseHTML: (el: HTMLElement) => (el.hasAttribute(html) ? true : null),
  renderHTML: (attrs: Record<string, unknown>) => (attrs[name] ? { [html]: "" } : {}),
});

const BlockLayout = Extension.create({
  name: "blockLayout",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          textType: {
            default: null,
            parseHTML: (el: HTMLElement) => el.getAttribute("data-text-type"),
            renderHTML: (attrs: { textType?: string | null }) => (attrs.textType ? { "data-text-type": attrs.textType } : {}),
          },
          keepNext: flagAttribute("keepNext", "data-keep-next"),
          keepLines: flagAttribute("keepLines", "data-keep-lines"),
          singleLines: flagAttribute("singleLines", "data-single-lines"),
          lineHeight: {
            default: null,
            parseHTML: (el: HTMLElement) => el.style.lineHeight || null,
            renderHTML: (attrs: { lineHeight?: string | null }) =>
              attrs.lineHeight ? { style: `line-height:${attrs.lineHeight}` } : {},
          },
          marginTop: {
            default: null,
            parseHTML: (el: HTMLElement) => el.style.marginTop || null,
            renderHTML: (attrs: { marginTop?: string | null }) =>
              attrs.marginTop ? { style: `margin-top:${attrs.marginTop}` } : {},
          },
          marginRight: {
            default: null,
            parseHTML: (el: HTMLElement) => el.style.marginRight || null,
            renderHTML: (attrs: { marginRight?: string | null }) =>
              attrs.marginRight ? { style: `margin-right:${attrs.marginRight}` } : {},
          },
          marginBottom: {
            default: null,
            parseHTML: (el: HTMLElement) => el.style.marginBottom || null,
            renderHTML: (attrs: { marginBottom?: string | null }) =>
              attrs.marginBottom ? { style: `margin-bottom:${attrs.marginBottom}` } : {},
          },
          marginLeft: {
            default: null,
            parseHTML: (el: HTMLElement) => el.style.marginLeft || null,
            renderHTML: (attrs: { marginLeft?: string | null }) =>
              attrs.marginLeft ? { style: `margin-left:${attrs.marginLeft}` } : {},
          },
          textIndent: {
            default: null,
            parseHTML: (el: HTMLElement) => el.style.textIndent || null,
            renderHTML: (attrs: { textIndent?: string | null }) =>
              attrs.textIndent ? { style: `text-indent:${attrs.textIndent}` } : {},
          },
          tabStops: {
            default: null,
            parseHTML: (el: HTMLElement) => el.getAttribute("data-tab-stops"),
            renderHTML: (attrs: { tabStops?: string | null }) => {
              const firstStop = firstTabStopPt(attrs.tabStops ?? undefined);
              return firstStop
                ? { "data-tab-stops": attrs.tabStops, style: `tab-size:${firstStop}pt` }
                : {};
            },
          },
        },
      },
    ];
  },
});

const TextDirection = Extension.create({
  name: "textDirection",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          dir: {
            default: null,
            parseHTML: (el: HTMLElement) =>
              normalizeTextDirection(el.getAttribute("dir")),
            renderHTML: (attrs: { dir?: string | null }) => {
              const dir = normalizeTextDirection(attrs.dir);
              if (!dir) return {};
              return { dir };
            },
          },
        },
      },
    ];
  },
});

const OrderedListStyle = Extension.create({
  name: "orderedListStyle",
  addGlobalAttributes() {
    return [
      {
        // Açılan UDF'nin liste biçimi; belge yeniden yazılırken korunur.
        types: ["orderedList", "bulletList"],
        attributes: {
          udfList: {
            default: null,
            parseHTML: (el: HTMLElement) => el.getAttribute("data-udf-list"),
            renderHTML: (attrs: { udfList?: string | null; listStyleType?: string | null }) => {
              if (!attrs.udfList) return {};
              const { NumberType } = parseListAttrs(attrs.udfList);
              const parenthesis =
                hasParenthesis(NumberType) && numberTypeStyle(NumberType) === (attrs.listStyleType ?? "decimal");
              return {
                "data-udf-list": attrs.udfList,
                ...(parenthesis ? { "data-list-parenthesis": numberTypeStyle(NumberType) } : {}),
              };
            },
          },
        },
      },
      {
        types: ["orderedList"],
        attributes: {
          listStyleType: {
            default: "decimal",
            parseHTML: (el: HTMLElement) => {
              const styleRaw = el.style.listStyleType?.trim().toLowerCase();
              return normalizeOrderedListStyle(styleRaw);
            },
            renderHTML: (attrs: { listStyleType?: string | null; legalHierarchy?: unknown }) => {
              const listStyleType = normalizeOrderedListStyle(attrs.listStyleType);
              const legalHierarchy = normalizeOrderedListLegalHierarchy(attrs.legalHierarchy);
              if (legalHierarchy || listStyleType === "decimal") return {};
              return { style: `list-style-type:${listStyleType}` };
            },
          },
          legalHierarchy: {
            default: false,
            parseHTML: (el: HTMLElement) =>
              normalizeOrderedListLegalHierarchy(
                el.getAttribute("data-legal-hierarchy"),
              ),
            renderHTML: (attrs: { legalHierarchy?: unknown }) =>
              normalizeOrderedListLegalHierarchy(attrs.legalHierarchy)
                ? { "data-legal-hierarchy": "true" }
                : {},
          },
        },
      },
    ];
  },
});

const TableStyle = Extension.create({
  name: "tableStyle",
  addGlobalAttributes() {
    return [
      {
        types: ["table"],
        attributes: {
          tableStyle: {
            default: "grid",
            parseHTML: (el: HTMLElement) =>
              normalizeTableStylePreset(el.getAttribute("data-table-style")),
            renderHTML: (attrs: { tableStyle?: string | null }) => {
              const tableStyle = normalizeTableStylePreset(attrs.tableStyle);
              return {
                "data-table-style": tableStyle,
                style: tableStylePresetCss(tableStyle),
              };
            },
          },
        },
      },
    ];
  },
});

const ImageLayout = Extension.create({
  name: "imageLayout",
  addGlobalAttributes() {
    return [
      {
        types: ["image"],
        attributes: {
          align: {
            default: "left",
            parseHTML: (el: HTMLElement) =>
              normalizeImageAlign(el.getAttribute("data-align")),
            renderHTML: (attrs: {
              align?: string | null;
              widthPercent?: string | number | null;
              widthPt?: number | null;
            }) => {
              const align = normalizeImageAlign(attrs.align);
              const widthPercent = normalizeImageWidthPercent(attrs.widthPercent);
              return {
                "data-align": align,
                "data-width-percent": String(widthPercent),
                style: `${attrs.widthPt && widthPercent === 100 ? `width:${ptToPx(attrs.widthPt)}px;` : ""}${imageLayoutCss(align, widthPercent)}`,
              };
            },
          },
          widthPercent: {
            default: 100,
            parseHTML: (el: HTMLElement) =>
              normalizeImageWidthPercent(
                el.getAttribute("data-width-percent") ||
                el.style.maxWidth ||
                el.style.width,
              ),
            renderHTML: () => ({}),
          },
          // Açılan UDF dosyasındaki görsel boyutu (punto).
          widthPt: { default: null, rendered: false },
          heightPt: { default: null, rendered: false },
          caption: {
            default: null,
            parseHTML: (el: HTMLElement) => el.getAttribute("data-caption"),
            renderHTML: (attrs: { caption?: string | null }) => {
              if (!attrs.caption) return {};
              return { "data-caption": attrs.caption };
            },
          },
        },
      },
    ];
  },
});

const LawMention = Node.create({
  name: "lawMention",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes() { return { id: { default: "" }, label: { default: "" }, text: { default: "" } }; },
  parseHTML() { return [{ tag: "span[data-law-mention]" }]; },
  renderHTML({ HTMLAttributes }) {
    const attrs = HTMLAttributes as { id: string; label: string; text: string };
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-law-mention": "true",
        "data-law-id": attrs.id,
        "data-law-label": attrs.label,
        "data-law-text": attrs.text,
        class: "law-mention-node",
        title: attrs.text,
        contenteditable: "false",
      }),
      `@${attrs.label}`,
    ];
  },
  addCommands() { return { insertLawMention: (attrs) => ({ commands }) => commands.insertContent({ type: "lawMention", attrs }) }; },
});

const DynamicField = Node.create({
  name: "dynamicField",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      fieldKey: { default: "" },
      label: { default: "Field" },
      value: { default: "" },
    };
  },
  parseHTML() { return [{ tag: "span[data-dynamic-field]" }]; },
  renderHTML({ HTMLAttributes }) {
    const attrs = HTMLAttributes as { label: string; value: string };
    const value = attrs.value ? `: ${attrs.value}` : "";
    return [
      "span",
      mergeAttributes(HTMLAttributes, {
        "data-dynamic-field": "true",
        class: "dynamic-field-node",
        contenteditable: "false",
      }),
      `{{${attrs.label}${value}}}`,
    ];
  },
  addCommands() {
    return {
      insertDynamicField: (attrs) => ({ commands }) => commands.insertContent({ type: "dynamicField", attrs }),
    };
  },
});

function getHorizontalScrollHint(node: HTMLDivElement | null): HorizontalScrollHint {
  if (!node) {
    return { canScrollLeft: false, canScrollRight: false };
  }
  const maxScrollLeft = Math.max(0, node.scrollWidth - node.clientWidth);
  if (maxScrollLeft <= 1) {
    return { canScrollLeft: false, canScrollRight: false };
  }
  return {
    canScrollLeft: node.scrollLeft > 2,
    canScrollRight: node.scrollLeft < maxScrollLeft - 2,
  };
}

function cn(...classes: Array<string | false | null | undefined>) {
  return classes.filter(Boolean).join(" ");
}

const TURKISH_UI_TEXT_RULES: ReadonlyArray<readonly [RegExp, string]> = [
  [/Paylaşılıyor/g, "Paylaşılıyor"],
  [/Paylaşılan/g, "Paylaşılan"],
  [/Paylaşım/g, "Paylaşım"],
  [/\bPaylas\b/g, "Paylaş"],
  [/Gönderiliyor/g, "Gönderiliyor"],
  [/Gönderimi/g, "Gönderimi"],
  [/\bGonder\b/g, "Gönder"],
  [/Yükleniyor/g, "Yükleniyor"],
  [/Yüklenen/g, "Yüklenen"],
  [/Yükleme/g, "Yükleme"],
  [/\bYukle\b/g, "Yükle"],
  [/Görünüm/g, "Görünüm"],
  [/Görünümü/g, "Görünümü"],
  [/Görsel/g, "Görsel"],
  [/Düzenleme/g, "Düzenleme"],
  [/Düzenlemeyi/g, "Düzenlemeyi"],
  [/\bDuzenle\b/g, "Düzenle"],
  [/\bDuzen\b/g, "Düzen"],
  [/İçindekiler/g, "İçindekiler"],
  [/Başvurular/g, "Başvurular"],
  [/Açıklama/g, "Açıklama"],
  [/Önizleme/g, "Önizleme"],
  [/\bOnizle\b/g, "Önizle"],
  [/Öneriler/g, "Öneriler"],
  [/\bOneri\b/g, "Öneri"],
  [/Yakınlaştırma/g, "Yakınlaştırma"],
  [/\bYakinlastir\b/g, "Yakınlaştır"],
  [/\bUzaklastir\b/g, "Uzaklaştır"],
  [/\bKucult\b/g, "Küçült"],
  [/\bBuyut\b/g, "Büyüt"],
  [/Sözcük/g, "Sözcük"],
  [/Seçili/g, "Seçili"],
  [/Seçim/g, "Seçim"],
  [/\bSec\b/g, "Seç"],
  [/\bDegistir\b/g, "Değiştir"],
  [/Numaralı/g, "Numaralı"],
  [/\bAlinti\b/g, "Alıntı"],
];

function normalizeTurkishUiText(input: string): string {
  return TURKISH_UI_TEXT_RULES.reduce(
    (value, [pattern, replacement]) => value.replace(pattern, replacement),
    input,
  );
}

const AI_REWRITE_ACTION_META: Record<
  AiRewriteAction,
  { label: string; instruction: string }
> = {
  enhance: {
    label: "Metni Güçlendir",
    instruction:
      "Metni hukuki yazım kalitesini artırarak güçlendir. Anlamı değiştirme. Sonucu yalnızca düzenlenmiş metin olarak döndür.",
  },
  summarize: {
    label: "Metni Özetle",
    instruction:
      "Metni kısa, açık ve hukuki bağlamı koruyacak şekilde özetle. Sonucu yalnızca özet metin olarak döndür.",
  },
  tone_serious: {
    label: "Üslup: Ciddi",
    instruction:
      "Metni ciddi ve resmi bir hukuk diliyle yeniden yaz. İçeriği koru. Sonucu yalnızca düzenlenmiş metin olarak döndür.",
  },
  tone_polite: {
    label: "Üslup: Nazik",
    instruction:
      "Metni nazik ve profesyonel bir hukuk diliyle yeniden yaz. İçeriği koru. Sonucu yalnızca düzenlenmiş metin olarak döndür.",
  },
  tone_angry: {
    label: "Üslup: Öfkeli",
    instruction:
      "Metni sert ve vurucu bir üslupla yeniden yaz fakat hukuki gerçekleri değiştirme. Sonucu yalnızca düzenlenmiş metin olarak döndür.",
  },
};

function Button({
  label,
  onClick,
  active,
  disabled,
  variant = "ghost",
  className,
  title,
  ariaLabel,
}: {
  label: ReactNode;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  variant?: "ghost" | "secondary" | "primary";
  className?: string;
  title?: string;
  ariaLabel?: string;
}) {
  const variantClass =
    variant === "primary"
      ? "border-transparent bg-blue-600 text-white hover:bg-blue-700 focus-visible:ring-blue-500"
      : variant === "secondary"
        ? "border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50 focus-visible:ring-blue-500"
        : active
          ? "border-slate-300 bg-slate-100 text-slate-900 focus-visible:ring-blue-500"
          : "border-transparent bg-transparent text-slate-600 hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900 focus-visible:ring-blue-500";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={typeof title === "string" ? normalizeTurkishUiText(title) : title}
      aria-label={
        typeof ariaLabel === "string"
          ? normalizeTurkishUiText(ariaLabel)
          : typeof label === "string"
            ? normalizeTurkishUiText(label)
            : undefined
      }
      className={cn(
        "inline-flex h-9 shrink-0 items-center justify-center rounded-lg border px-3 text-xs font-medium leading-none whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2",
        variantClass,
        disabled ? "cursor-not-allowed opacity-45" : "",
        className,
      )}
    >
      {typeof label === "string" ? normalizeTurkishUiText(label) : label}
    </button>
  );
}

export default function EditorUnified({
  documentId,
  layout = "embedded",
  initialContent,
  lawItems,
  readOnly = false,
  parentManaged = false,
  onParentSave,
  enableLegacyEvents = true,
  onReady,
  onChange,
  onPageMetaChange,
  simple = false,
  pageSource,
  renderSimpleHeader,
  onParagraphSettings,
  toolbarActions,
  selectionActions,
  statusActions,
  sidePanel,
  notices,
}: EditorUnifiedProps) {
  const initialPageMeta = extractPageMetaFromContent(initialContent);
  const docId = documentId?.trim() || DEFAULT_DOC_ID;
  const draftKey = `editor-unified:draft:${docId}`;
  const [mode, setMode] = useState<"edit" | "preview">("edit");
  const [status, setStatus] = useState<DocStatus>("DRAFT");
  const [wordCount, setWordCount] = useState(0);
  const [message, setMessage] = useState("");
  const startNewPage = useCallback((target: Editor) => {
    if (!insertPageBreakAt(target)) setMessage("Tablonun içinden yeni sayfaya geçilemez. İmleci tablonun dışına alın.");
  }, []);
  const [remoteMentionItems, setRemoteMentionItems] = useState<MentionItem[]>([]);
  const [templates, setTemplates] = useState<TemplateItem[]>(LOCAL_TEMPLATES);
  const [clauses, setClauses] = useState<ClauseItem[]>(LOCAL_CLAUSES);
  const [exports, setExports] = useState<ExportItem[]>([]);
  const [links, setLinks] = useState<ShareLinkItem[]>([]);
  const [versions, setVersions] = useState<DocumentVersionItem[]>([]);
  const [localDocuments, setLocalDocuments] = useState<DocumentListItem[]>([]);
  const [remoteDocuments, setRemoteDocuments] = useState<DocumentListItem[]>([]);
  const [newLink, setNewLink] = useState("");
  const [permission, setPermission] = useState<SharePermission>("VIEW");
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [mention, setMention] = useState<MentionUi | null>(null);
  const [slashMenu, setSlashMenu] = useState<SlashMenuUi | null>(null);
  const [mentionPreview, setMentionPreview] = useState<MentionPreview | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [simpleZoom, setSimpleZoom] = useState<Zoom>(null);
  const [showRuler, setShowRuler] = useState(true);
  const [showOutline, setShowOutline] = useState(false);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const [isFindBarOpen, setIsFindBarOpen] = useState(false);
  const [openToolbarMenu, setOpenToolbarMenu] = useState<ToolbarMenu>(null);
  const [desktopToolbarScrollHint, setDesktopToolbarScrollHint] = useState<HorizontalScrollHint>({
    canScrollLeft: false,
    canScrollRight: false,
  });
  const [mobileToolbarScrollHint, setMobileToolbarScrollHint] = useState<HorizontalScrollHint>({
    canScrollLeft: false,
    canScrollRight: false,
  });
  const [inspectorTabsScrollHint, setInspectorTabsScrollHint] = useState<HorizontalScrollHint>({
    canScrollLeft: false,
    canScrollRight: false,
  });
  const [hasWriteLease, setHasWriteLease] = useState(true);
  const [apiAvailable, setApiAvailable] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [wordGoal, setWordGoal] = useState(900);
  const [zoomLevel, setZoomLevel] = useState(100);
  const [headerText, setHeaderText] = useState(initialPageMeta?.headerText ?? "");
  const [footerText, setFooterText] = useState(initialPageMeta?.footerText ?? "");
  const [showPageNumbers, setShowPageNumbers] = useState(initialPageMeta?.showPageNumbers ?? false);
  const [pageOrientation, setPageOrientation] = useState<PageOrientationValue>(initialPageMeta?.pageOrientation ?? "portrait");
  const [pageMarginPreset, setPageMarginPreset] = useState<PageMarginPresetValue>(initialPageMeta?.pageMarginPreset ?? "normal");
  const [pageMargins, setPageMargins] = useState<PageMarginsPt | undefined>(initialPageMeta?.pageMargins);
  const [outlineItems, setOutlineItems] = useState<OutlineItem[]>([]);
  const [findQuery, setFindQuery] = useState("");
  const [replaceQuery, setReplaceQuery] = useState("");
  const [findCaseSensitive, setFindCaseSensitive] = useState(false);
  const [findWholeWord, setFindWholeWord] = useState(false);
  const [findInSelection, setFindInSelection] = useState(false);
  const [findIncludeNotes, setFindIncludeNotes] = useState(false);
  const [findSelectionWindow, setFindSelectionWindow] = useState<FindSelectionWindow | null>(null);
  const [findMatches, setFindMatches] = useState<FindMatch[]>([]);
  const [activeFindMatch, setActiveFindMatch] = useState(-1);
  const [documentComments, setDocumentComments] = useState<DocumentComment[]>([]);
  const [commentFilter, setCommentFilter] = useState<DocumentCommentFilter>("ALL");
  const [documentBookmarks, setDocumentBookmarks] = useState<DocumentBookmark[]>([]);
  const [bookmarkReferences, setBookmarkReferences] = useState<DocumentBookmarkReference[]>([]);
  const [bookmarkSearchQuery, setBookmarkSearchQuery] = useState("");
  const [documentNotes, setDocumentNotes] = useState<DocumentNote[]>([]);
  const [noteDraft, setNoteDraft] = useState("");
  const [noteTagsDraft, setNoteTagsDraft] = useState("");
  const [noteScope, setNoteScope] = useState<DocumentNoteScope>("PRIVATE");
  const [noteAttachSelection, setNoteAttachSelection] = useState(true);
  const [noteSearchQuery, setNoteSearchQuery] = useState("");
  const [noteSearchScope, setNoteSearchScope] = useState<"ALL" | DocumentNoteScope>("ALL");
  const [noteSearchPinnedOnly, setNoteSearchPinnedOnly] = useState(false);
  const [activeInspectorTab, setActiveInspectorTab] = useState<
    "workflow" | "versions" | "exports" | "shares" | "library" | "collab" | "suggestions" | "comments" | "bookmarks" | "notes"
  >("workflow");
  const [restoringVersionId, setRestoringVersionId] = useState<string | null>(null);
  const [downloadingExportId, setDownloadingExportId] = useState<string | null>(null);
  const [revokingShareId, setRevokingShareId] = useState<string | null>(null);
  const [requestingExportFormat, setRequestingExportFormat] = useState<"pdf" | "docx" | null>(null);
  const [creatingShareLink, setCreatingShareLink] = useState(false);
  const [suggestionMode, setSuggestionMode] = useState(false);
  const [suggestions, setSuggestions] = useState<DocumentRevision[]>([]);
  const [suggestionFilter, setSuggestionFilter] = useState<DocumentRevisionFilter>("ALL");
  const [contextMenuState, setContextMenuState] = useState<EditorContextMenuState | null>(null);
  const [aiRewriteLoading, setAiRewriteLoading] = useState(false);
  const [aiRewriteResult, setAiRewriteResult] = useState<AiRewriteResult | null>(null);
  const [imageResizeHandle, setImageResizeHandle] = useState<ImageResizeHandleState | null>(null);
  const [imageResizeActive, setImageResizeActive] = useState(false);
  const [peerSessions, setPeerSessions] = useState<CollaborationPeer[]>([]);
  const [currentLock, setCurrentLock] = useState<LockSnapshot | null>(null);
  const mentionRef = useRef<MentionUi | null>(null);
  const slashMenuRef = useRef<SlashMenuUi | null>(null);
  const imageResizeDragRef = useRef<{
    startX: number;
    startWidthPercent: number;
    containerWidthPx: number;
  } | null>(null);
  const autosaveRef = useRef<number | null>(null);
  const lockRefreshRef = useRef<number | null>(null);
  const presenceChannelRef = useRef<BroadcastChannel | null>(null);
  const sessionIdRef = useRef(`session-${Math.random().toString(36).slice(2, 12)}`);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const udfInputRef = useRef<HTMLInputElement | null>(null);
  const docxInputRef = useRef<HTMLInputElement | null>(null);
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const desktopToolbarScrollRef = useRef<HTMLDivElement | null>(null);
  const mobileToolbarScrollRef = useRef<HTMLDivElement | null>(null);
  const inspectorTabsScrollRef = useRef<HTMLDivElement | null>(null);
  const findQueryRef = useRef("");
  const findCaseSensitiveRef = useRef(false);
  const findWholeWordRef = useRef(false);
  const findInSelectionRef = useRef(false);
  const findSelectionWindowRef = useRef<FindSelectionWindow | null>(null);
  const hydratedDraftRef = useRef(false);
  const commentsHydratedRef = useRef(false);
  const lastToastRef = useRef<{ text: string; at: number } | null>(null);
  const mentionSource = useMemo(
    () => [
      ...(lawItems && lawItems.length ? lawItems : LOCAL_MENTIONS),
      ...remoteMentionItems,
    ],
    [lawItems, remoteMentionItems],
  );
  const canonicalPageMeta = useMemo(
    () =>
      normalizePageMeta({
        headerText,
        footerText,
        showPageNumbers,
        pageOrientation,
        pageMarginPreset,
        pageMargins,
      }),
    [footerText, headerText, pageMarginPreset, pageMargins, pageOrientation, showPageNumbers],
  );
  const simplePage = useMemo<DocPage>(
    () => ({ headerText, footerText, showPageNumbers, orientation: pageOrientation, marginPreset: pageMarginPreset, ...(pageMargins ? { margins: pageMargins } : {}) }),
    [footerText, headerText, pageMarginPreset, pageMargins, pageOrientation, showPageNumbers],
  );
  useEffect(() => {
    onPageMetaChange?.(canonicalPageMeta);
  }, [canonicalPageMeta, onPageMetaChange]);
  const canonicalComments = useMemo(
    () => normalizeDocumentComments(documentComments),
    [documentComments],
  );
  const canonicalBookmarks = useMemo(
    () => normalizeDocumentBookmarks(documentBookmarks),
    [documentBookmarks],
  );
  const canonicalBookmarkReferences = useMemo(
    () => normalizeDocumentBookmarkReferences(bookmarkReferences),
    [bookmarkReferences],
  );
  const filteredDocumentBookmarks = useMemo(() => {
    const query = bookmarkSearchQuery.trim().toLocaleLowerCase("tr");
    if (!query) return canonicalBookmarks;
    return canonicalBookmarks.filter((item) => {
      const haystack = `${item.name} ${item.selectedText}`.toLocaleLowerCase("tr");
      return haystack.includes(query);
    });
  }, [bookmarkSearchQuery, canonicalBookmarks]);
  const filteredDocumentComments = useMemo(
    () => filterDocumentComments(documentComments, commentFilter),
    [commentFilter, documentComments],
  );
  const canonicalNotes = useMemo(
    () => normalizeDocumentNotes(documentNotes),
    [documentNotes],
  );
  const canonicalSuggestions = useMemo(
    () => normalizeDocumentRevisions(suggestions),
    [suggestions],
  );
  const filteredSuggestions = useMemo(
    () => filterDocumentRevisions(suggestions, suggestionFilter),
    [suggestionFilter, suggestions],
  );
  const noteQuickTags = useMemo(
    () => collectTopNoteTags(documentNotes, 6),
    [documentNotes],
  );
  const filteredDocumentNotes = useMemo(
    () =>
      filterDocumentNotes(documentNotes, {
        query: noteSearchQuery,
        scope: noteSearchScope,
        pinnedOnly: noteSearchPinnedOnly,
      }),
    [documentNotes, noteSearchPinnedOnly, noteSearchQuery, noteSearchScope],
  );
  const findMatchedNotes = useMemo(
    () => {
      if (!findIncludeNotes) return [];
      const query = findQuery.trim();
      if (!query) return [];
      return filterDocumentNotes(documentNotes, {
        query,
        scope: "ALL",
        pinnedOnly: false,
      }).slice(0, 12);
    },
    [documentNotes, findIncludeNotes, findQuery],
  );

  const updateMention = useCallback((value: MentionUi | null) => { mentionRef.current = value; setMention(value); }, []);
  const updateSlashMenu = useCallback((value: SlashMenuUi | null) => {
    slashMenuRef.current = value;
    setSlashMenu(value);
  }, []);

  const syncLocalDocument = useCallback((next: {
    id: string;
    title?: string;
    status?: DocStatus;
    updatedAt?: string;
  }) => {
    if (typeof window === "undefined") return;
    setLocalDocuments((prev) => {
      const now = next.updatedAt || new Date().toISOString();
      const index = prev.findIndex((item) => item.id === next.id);
      const existing = index >= 0 ? prev[index] : null;
      const merged: DocumentListItem = {
        id: next.id,
        title: (next.title || existing?.title || fallbackDocumentTitle(next.id)).trim(),
        status: next.status || existing?.status || "DRAFT",
        updatedAt: now,
        source: "local",
      };
      const updated = index >= 0
        ? prev.map((item, idx) => (idx === index ? merged : item))
        : [...prev, merged];
      updated.sort((a, b) => toSafeDate(b.updatedAt) - toSafeDate(a.updatedAt));
      const trimmed = updated.slice(0, 60);
      window.localStorage.setItem(
        LOCAL_DOCUMENT_INDEX_KEY,
        JSON.stringify(trimmed.map((item) => ({
          id: item.id,
          title: item.title,
          status: item.status,
          updatedAt: item.updatedAt,
        }))),
      );
      return trimmed;
    });
  }, []);

  const collectOutlineItems = useCallback((instance: Editor): OutlineItem[] => {
    const next: OutlineItem[] = [];
    instance.state.doc.descendants((node, pos) => {
      if (node.type.name !== "heading") return;
      const text = node.textContent.trim();
      if (!text) return;
      const level = Number(node.attrs.level) || 1;
      next.push({
        id: `h-${pos}-${text.slice(0, 12)}`,
        level,
        text,
        pos: pos + 1,
      });
    });
    return next;
  }, []);

  useEffect(() => {
    if (layout !== "full" || typeof window === "undefined") return;
    const goalKey = `editor:word-goal:${docId}`;
    const focusKey = `editor:focus-mode:${docId}`;
    const pageMetaKey = `editor:page-meta:${docId}`;
    const rawGoal = window.localStorage.getItem(goalKey);
    const rawFocus = window.sessionStorage.getItem(focusKey);
    const rawPageMeta = window.localStorage.getItem(pageMetaKey);
    if (rawGoal) {
      const parsed = Number.parseInt(rawGoal, 10);
      if (Number.isFinite(parsed) && parsed >= 0) setWordGoal(parsed);
    }
    if (rawFocus === "1") setIsFocusMode(true);
    if (rawPageMeta) {
      try {
        const parsed = JSON.parse(rawPageMeta) as {
          zoomLevel?: number;
          headerText?: string;
          footerText?: string;
          showPageNumbers?: boolean;
          pageOrientation?: string;
          pageMarginPreset?: string;
        };
        if (typeof parsed.zoomLevel === "number") {
          setZoomLevel(clampNumber(parsed.zoomLevel, 60, 180));
        }
        if (typeof parsed.headerText === "string") {
          setHeaderText(parsed.headerText);
        }
        if (typeof parsed.footerText === "string") {
          setFooterText(parsed.footerText);
        }
        if (typeof parsed.showPageNumbers === "boolean") {
          setShowPageNumbers(parsed.showPageNumbers);
        }
        if (typeof parsed.pageOrientation === "string") {
          setPageOrientation(normalizePageOrientation(parsed.pageOrientation));
        }
        if (typeof parsed.pageMarginPreset === "string") {
          setPageMarginPreset(normalizePageMarginPreset(parsed.pageMarginPreset));
        }
      } catch {
        // Ignore malformed stored data.
      }
    }
  }, [docId, layout]);

  useEffect(() => {
    if (layout !== "full" || typeof window === "undefined") return;
    window.localStorage.setItem(`editor:word-goal:${docId}`, String(wordGoal));
    window.sessionStorage.setItem(`editor:focus-mode:${docId}`, isFocusMode ? "1" : "0");
    window.localStorage.setItem(
      `editor:page-meta:${docId}`,
      JSON.stringify({
        zoomLevel,
        headerText,
        footerText,
        showPageNumbers,
        pageOrientation,
        pageMarginPreset,
      }),
    );
  }, [
    docId,
    footerText,
    headerText,
    isFocusMode,
    layout,
    pageMarginPreset,
    pageOrientation,
    showPageNumbers,
    wordGoal,
    zoomLevel,
  ]);

  useEffect(() => {
    findQueryRef.current = findQuery;
    findCaseSensitiveRef.current = findCaseSensitive;
    findWholeWordRef.current = findWholeWord;
    findInSelectionRef.current = findInSelection;
    findSelectionWindowRef.current = findSelectionWindow;
  }, [findCaseSensitive, findInSelection, findQuery, findSelectionWindow, findWholeWord]);

  useEffect(() => {
    if (!isFocusMode) return;
    setIsExportMenuOpen(false);
    setOpenToolbarMenu(null);
  }, [isFocusMode]);

  useEffect(() => {
    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (!target.closest("[data-export-menu]") && !target.closest("[data-export-floating]")) setIsExportMenuOpen(false);
      if (!target.closest("[data-toolbar-menu]") && !target.closest("[data-toolbar-floating]")) setOpenToolbarMenu(null);
      if (!target.closest("[data-editor-context-menu]")) setContextMenuState(null);
      if (!target.closest("[data-slash-menu]")) updateSlashMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setIsExportMenuOpen(false);
      setOpenToolbarMenu(null);
      setContextMenuState(null);
      updateSlashMenu(null);
    };
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [updateSlashMenu]);

  useEffect(() => {
    const node = desktopToolbarScrollRef.current;
    if (!node) return;
    const update = () => {
      setDesktopToolbarScrollHint(getHorizontalScrollHint(node));
    };
    update();
    node.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      node.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [isFindBarOpen, openToolbarMenu]);

  useEffect(() => {
    const node = mobileToolbarScrollRef.current;
    if (!node) return;
    const update = () => {
      setMobileToolbarScrollHint(getHorizontalScrollHint(node));
    };
    update();
    node.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      node.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [isFindBarOpen, openToolbarMenu]);

  useEffect(() => {
    const node = inspectorTabsScrollRef.current;
    if (!node) return;
    const update = () => {
      setInspectorTabsScrollHint(getHorizontalScrollHint(node));
    };
    update();
    node.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      node.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [activeInspectorTab]);

  useEffect(() => {
    if (!message) return;
    const now = Date.now();
    const last = lastToastRef.current;
    if (last && last.text === message && now - last.at < 10_000) return;
    lastToastRef.current = { text: message, at: now };
    const timer = window.setTimeout(() => {
      setMessage((current) => (current === message ? "" : current));
    }, 4_500);
    return () => {
      window.clearTimeout(timer);
    };
  }, [message]);

  useEffect(() => {
    if (typeof window === "undefined" || parentManaged) return;
    let active = true;

    const syncApiAvailability = async () => {
      const ctx = readApiCtx();
      const available = await probeApiAvailability(ctx);
      if (active) setApiAvailable(available);
    };

    void syncApiAvailability();
    const onFocus = () => {
      void syncApiAvailability();
    };
    const onStorage = () => {
      void syncApiAvailability();
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener("storage", onStorage);

    return () => {
      active = false;
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("storage", onStorage);
    };
  }, [parentManaged]);

  const refreshDocumentList = useCallback(async () => {
    const local = readLocalDocumentIndex().map((item) => ({
      id: item.id,
      title: item.title,
      status: item.status || "DRAFT",
      updatedAt: item.updatedAt || new Date(0).toISOString(),
      source: "local" as const,
    }));
    setLocalDocuments(local);

    if (!apiAvailable) {
      setRemoteDocuments([]);
      return;
    }

    const list = await apiRequest<Array<{
      id: string;
      title: string;
      status: DocStatus;
      updatedAt: string;
    }>>("/documents?limit=40").catch(() => null);

    if (!list) {
      setRemoteDocuments([]);
      return;
    }

    setRemoteDocuments(
      list.map((item) => ({
        id: item.id,
        title: item.title || fallbackDocumentTitle(item.id),
        status: item.status || "DRAFT",
        updatedAt: item.updatedAt || new Date(0).toISOString(),
        source: "remote" as const,
      })),
    );
  }, [apiAvailable]);

  useEffect(() => {
    void refreshDocumentList();
  }, [docId, refreshDocumentList]);

  useEffect(() => {
    const remoteMatch = remoteDocuments.find((item) => item.id === docId);
    const localMatch = localDocuments.find((item) => item.id === docId);
    const nextStatus = remoteMatch?.status || localMatch?.status || "DRAFT";
    setStatus(nextStatus);
  }, [docId, localDocuments, remoteDocuments]);

  useEffect(() => {
    if (parentManaged || localDocuments.some((item) => item.id === docId)) return;
    syncLocalDocument({
      id: docId,
      title: fallbackDocumentTitle(docId),
      status,
      updatedAt: new Date().toISOString(),
    });
  }, [docId, localDocuments, status, syncLocalDocument, parentManaged]);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit, TextStyle, FontSize, BlockLayout, TextDirection, OrderedListStyle, TableStyle, FontFamily.configure({ types: ["textStyle"] }), Color, Highlight.configure({ multicolor: true }),
      Underline, Subscript, Superscript, TaskList, TaskItem.configure({ nested: true, a11y: { checkboxLabel: (node) => `Onay kutusu: ${node.textContent || "boş madde"}` } }), TableLook, Table.configure({ resizable: true, handleWidth: -1, View: StyledTableView }), TableRow, TableHeader, TableCell, Image.configure({ allowBase64: true }), ImageLayout, InlineImage,
      // Dilekçeye yazılan e-posta adresi kendiliğinden mavi bağlantıya dönmesin.
      LinkExtension.configure({ openOnClick: false, autolink: !simple, linkOnPaste: !simple, defaultProtocol: "https" }), TextAlign.configure({ types: ["heading", "paragraph"] }), CharacterCount,
      Typography.configure(LEGAL_TYPOGRAPHY), Placeholder.configure({ placeholder: simple ? "Metni buraya yazın, bir şablon seçin veya dosya açın." : "Belge metnini yazın veya @ ile kanun maddesi ekleyin..." }), Footnote, LawMention, DynamicField,
      ...(simple ? [DocumentStylesExtension, Pagination, FootnoteList, CommentMark, SuggestInsert, SuggestDelete, Suggesting, Proofing] : []),
    ],
    content: stripEditorMetaFromContent(initialContent) ?? INITIAL_CONTENT,
    // Sade görünümde yalnızca liste ve tırnak kısaltmaları çalışır: "---" yeni sayfa, "# " başlık, "*a*" italik olmasın.
    enableInputRules: simple ? ["bulletList", "orderedList", "typography"] : true,
    editorProps: {
      attributes: {
        class: "focus:outline-none max-w-none text-slate-900",
        style: "font-family:'Times New Roman',serif;",
        // Editörün kendi yazım denetimi vardır; tarayıcınınki de açık kalırsa aynı söz iki kez çizilir.
        ...(simple ? { lang: "tr", spellcheck: "false" } : {}),
      },
      handleKeyDown: (_view, event) => {
        // Kod ve alıntı biçiminin sade görünümde düğmesi yoktur; kısayolu metni fark ettirmeden değiştirmesin.
        if (simple && (event.ctrlKey || event.metaKey)) {
          const key = event.key.toLowerCase();
          if (key === "enter" && !event.altKey && editor?.isEditable) {
            event.preventDefault();
            startNewPage(editor);
            return true;
          }
          // Word'deki bölünmez boşluk: "m. 5" veya "10 TL" satır sonunda ayrılmaz.
          if (key === " " && event.shiftKey && !event.altKey && editor?.isEditable) {
            event.preventDefault();
            insertPlainText(editor, "\u00a0");
            return true;
          }
          if ((key === " " || key === "\\") && !event.altKey && !event.shiftKey && editor?.isEditable) {
            event.preventDefault();
            clearFormatting(editor);
            return true;
          }
          if ((key === "e" && !event.altKey && !event.shiftKey) || (key === "c" && event.altKey) || (key === "b" && event.shiftKey)) {
            event.preventDefault();
            return true;
          }
        }
        if (simple && event.shiftKey && event.key === "F3" && editor?.isEditable) {
          event.preventDefault();
          changeSelectedCase(editor);
          return true;
        }
        const current = mentionRef.current;
        if (current) {
          if (event.key === "ArrowDown") { event.preventDefault(); updateMention({ ...current, selected: (current.selected + 1) % current.items.length }); return true; }
          if (event.key === "ArrowUp") { event.preventDefault(); updateMention({ ...current, selected: (current.selected + current.items.length - 1) % current.items.length }); return true; }
          if (event.key === "Escape") { event.preventDefault(); updateMention(null); return true; }
          if (event.key === "Enter" || event.key === "Tab") {
            event.preventDefault();
            const item = current.items[current.selected];
            editor?.chain().focus().insertContentAt({ from: current.from, to: current.to }, { type: "lawMention", attrs: item }).insertContent(" ").run();
            updateMention(null);
            return true;
          }
        }

        const slashCurrent = slashMenuRef.current;
        if (slashCurrent) {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            updateSlashMenu({
              ...slashCurrent,
              selected: (slashCurrent.selected + 1) % slashCurrent.items.length,
            });
            return true;
          }
          if (event.key === "ArrowUp") {
            event.preventDefault();
            updateSlashMenu({
              ...slashCurrent,
              selected: (slashCurrent.selected + slashCurrent.items.length - 1) % slashCurrent.items.length,
            });
            return true;
          }
          if (event.key === "Escape") {
            event.preventDefault();
            updateSlashMenu(null);
            return true;
          }
          if (event.key === "Enter" || event.key === "Tab") {
            event.preventDefault();
            const item = slashCurrent.items[slashCurrent.selected];
            if (item) {
              executeSlashCommand({
                editor,
                commandId: item.id,
                range: { from: slashCurrent.from, to: slashCurrent.to },
                openImagePicker: () => imageInputRef.current?.click(),
                openFindReplace: () => {
                  setIsFindBarOpen(true);
                  window.setTimeout(() => findInputRef.current?.focus(), 0);
                },
                addCommentFromSelection: createCommentFromSelection,
                addNoteFromPrompt: createDocumentNoteFromPrompt,
                addBookmarkFromSelection: createDocumentBookmarkFromSelection,
                addCrossReference: insertCrossReferenceFromPrompt,
                setMessage,
              });
            }
            updateSlashMenu(null);
            return true;
          }
        }

        if (event.key === "Tab") {
          const handled = event.shiftKey
            ? (editor?.chain().focus().liftListItem("listItem").run() || editor?.chain().focus().liftListItem("taskItem").run())
            : (editor?.chain().focus().sinkListItem("listItem").run() || editor?.chain().focus().sinkListItem("taskItem").run());
          if (handled) {
            event.preventDefault();
            return true;
          }
          // Tabloda sekme tuşu sonraki hücreye geçer.
          if (simple && !event.shiftKey && !editor?.isActive("table")) {
            event.preventDefault();
            _view.dispatch(_view.state.tr.insertText("\t").scrollIntoView());
            return true;
          }
        }
        return false;
      },
      transformPastedHTML: cleanPastedHtml,
      transformPastedText: (text) => text.normalize("NFC"),
      clipboardTextParser: parsePlainText,
      clipboardTextSerializer: slicePlainText,
      // Boş satıra yapıştırınca ilk paragrafın ortalaması ve girintisi kaybolmasın.
      transformPasted: (slice, view, plain) => {
        const { $from, empty } = view.state.selection;
        const first = slice.content.firstChild;
        const keepsFirstBlock =
          !plain && empty && slice.openStart === 1 && first?.isTextblock &&
          $from.parent.type.name === "paragraph" && $from.parent.content.size === 0;
        return keepsFirstBlock ? new Slice(slice.content, 0, slice.openEnd) : slice;
      },
      handlePaste: (_view, event) => {
        const clipboardData = event.clipboardData;
        const udfFile = findUdfFile(clipboardData);
        if (udfFile) {
          window.dispatchEvent(new CustomEvent("editor:insert-udf-file", { detail: { file: udfFile } }));
          event.preventDefault();
          return true;
        }
        if (clipboardData && editor) {
          const internalPaste = pasteInternalUdfFragment(editor, clipboardData);
          if (internalPaste.handled) {
            if (internalPaste.warnings[0]) setMessage(internalPaste.warnings[0]);
            event.preventDefault();
            return true;
          }
        }

        const items = Array.from(clipboardData?.items ?? []);
        const files = items.flatMap((item) => (item.type.startsWith("image/") ? (item.getAsFile() ?? []) : []));
        if (!files.length) return false;
        window.dispatchEvent(new CustomEvent("editor:insert-image-file", { detail: { files } }));
        event.preventDefault();
        return true;
      },
      handleClick: (view, _pos, event) => {
        const target = event.target as HTMLElement | null;
        const mentionElement = target?.closest("span[data-law-mention]") as HTMLElement | null;
        if (!mentionElement) {
          setMentionPreview(null);
          return false;
        }
        const id = mentionElement.getAttribute("data-law-id") || "";
        const label = mentionElement.getAttribute("data-law-label") || mentionElement.textContent?.replace(/^@/, "") || id;
        const text = mentionElement.getAttribute("data-law-text") || "";
        const rect = mentionElement.getBoundingClientRect();
        const coords = view.posAtCoords({ left: rect.left + 4, top: rect.top + 4 });
        setMentionPreview({
          id,
          label,
          text,
          pos: coords?.pos ?? view.state.selection.from,
          top: rect.bottom + 8,
          left: rect.left,
        });
        return false;
      },
      handleDOMEvents: {
        mouseover: (view, event) => {
          const target = event.target as HTMLElement | null;
          const mentionElement = target?.closest("span[data-law-mention]") as HTMLElement | null;
          if (!mentionElement) return false;
          const id = mentionElement.getAttribute("data-law-id") || "";
          const label = mentionElement.getAttribute("data-law-label") || mentionElement.textContent?.replace(/^@/, "") || id;
          const text = mentionElement.getAttribute("data-law-text") || "";
          const rect = mentionElement.getBoundingClientRect();
          const coords = view.posAtCoords({ left: rect.left + 4, top: rect.top + 4 });
          setMentionPreview({
            id,
            label,
            text,
            pos: coords?.pos ?? view.state.selection.from,
            top: rect.bottom + 8,
            left: rect.left,
          });
          return false;
        },
        mouseout: (_view, event) => {
          const target = event.target as HTMLElement | null;
          const next = (event.relatedTarget as HTMLElement | null) ?? null;
          const leavingMention = target?.closest("span[data-law-mention]");
          const enteringMention = next?.closest("span[data-law-mention]");
          const enteringPreview = next?.closest("[data-mention-preview]");
          if (leavingMention && !enteringMention && !enteringPreview) {
            setMentionPreview(null);
          }
          return false;
        },
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved) return false;
        const dt = event.dataTransfer;
        if (!dt) return false;
        const udfFile = findUdfFile(dt);
        if (udfFile) {
          window.dispatchEvent(new CustomEvent("editor:insert-udf-file", { detail: { file: udfFile } }));
          event.preventDefault();
          return true;
        }
        const files = Array.from(dt.files ?? []).filter((file) => file.type.startsWith("image/"));
        if (files.length) {
          window.dispatchEvent(new CustomEvent("editor:insert-image-file", { detail: { files, point: { left: event.clientX, top: event.clientY } } }));
          event.preventDefault();
          return true;
        }
        if (!enableLegacyEvents) return false;
        const raw = dt.getData("application/x-jurix-snippet") || dt.getData("text/plain");
        if (!raw) return false;
        let title = "Alıntı"; let content = raw;
        try {
          if (raw.startsWith("{")) { const parsed = JSON.parse(raw) as { title?: string; content?: string }; title = parsed.title || title; content = parsed.content || ""; }
          else if (raw.includes("\n")) { const [h, ...rest] = raw.split("\n"); title = h || title; content = rest.join("\n"); }
        } catch { /* noop */ }
        const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
        window.dispatchEvent(new CustomEvent("jurix:drop-text", { detail: { title, content, pos } }));
        event.preventDefault();
        return true;
      },
    },
  });

  const buildCanonicalTree = useCallback(() => {
    if (!editor) return null;
    return {
      type: "tiptap_doc",
      schemaVersion: 1,
      content: withEditorMeta(
        editor.getJSON() as JSONContent,
        canonicalPageMeta,
        canonicalComments,
        canonicalNotes,
        canonicalSuggestions,
        canonicalBookmarks,
        canonicalBookmarkReferences,
      ),
    };
  }, [
    canonicalBookmarkReferences,
    canonicalBookmarks,
    canonicalComments,
    canonicalNotes,
    canonicalPageMeta,
    canonicalSuggestions,
    editor,
  ]);

  const applyEditorContent = useCallback((contentCandidate: unknown): boolean => {
    if (!editor) return false;
    const content = stripEditorMetaFromContent(contentCandidate);
    if (!content) return false;
    const pageMeta = extractPageMetaFromContent(contentCandidate);
    if (pageMeta) {
      setHeaderText(pageMeta.headerText);
      setFooterText(pageMeta.footerText);
      setShowPageNumbers(pageMeta.showPageNumbers);
      setPageOrientation(pageMeta.pageOrientation);
      setPageMarginPreset(pageMeta.pageMarginPreset);
      setPageMargins(pageMeta.pageMargins);
    } else {
      setHeaderText("");
      setFooterText("");
      setShowPageNumbers(false);
      setPageOrientation("portrait");
      setPageMarginPreset("normal");
    }
    setDocumentComments(extractDocumentCommentsFromContent(contentCandidate));
    setDocumentBookmarks(extractDocumentBookmarksFromContent(contentCandidate));
    setBookmarkReferences(
      extractDocumentBookmarkReferencesFromContent(contentCandidate),
    );
    setDocumentNotes(extractDocumentNotesFromContent(contentCandidate));
    setSuggestions(extractDocumentRevisionsFromContent(contentCandidate));
    editor.commands.setContent(content);
    return true;
  }, [editor]);

  const insertImageFiles = useCallback(async (files: File[], point?: { left: number; top: number }) => {
    if (!editor || !editor.isEditable) return;
    let at = point ? imageDropPosition(editor.view, point) : null;
    // Büyük görsel hazırlanırken yazmaya devam edilebilir; bırakılan yer metinle birlikte kayar.
    const follow = ({ transaction }: { transaction: Transaction }) => {
      if (at !== null) at = transaction.mapping.map(at);
    };
    editor.on("transaction", follow);
    try {
      for (const file of files) {
        if (needsRedraw(file)) setMessage("Görsel hazırlanıyor...");
        const { src, before, after } = await prepareImage(file);
        if (editor.isDestroyed) return;
        const end = insertImage(editor, src, at, simple);
        if (at !== null) at = end;
        setMessage(after < before ? reducedMessage(before, after) : point && simple ? "Görsel belgeye eklendi. Yazısını metne çevirmek için Dosya > Dosya aç’ı kullanın." : "");
      }
    } catch (cause) {
      setMessage(cause instanceof ImageFileError ? cause.message : "Görsel eklenemedi.");
    } finally {
      editor.off("transaction", follow);
    }
  }, [editor, simple]);

  useEffect(() => {
    if (!editor) return;
    onReady?.(editor);
  }, [editor, onReady]);

  useEffect(() => {
    if (!editor) return;

    const syncImageResizeHandle = () => {
      if (!editor.isEditable || !editor.isActive("image")) {
        setImageResizeHandle(null);
        return;
      }
      const imageElement = getSelectedImageElement(editor);
      if (!imageElement) {
        setImageResizeHandle(null);
        return;
      }
      const rect = imageElement.getBoundingClientRect();
      setImageResizeHandle({
        top: rect.bottom - 7,
        left: rect.right - 7,
      });
    };

    const refreshComputedState = () => {
      // Sade görünümün sözcük sayısı durum çubuğunda ayrıca hesaplanır.
      if (!simple) {
        const count =
          (editor.storage.characterCount as { words?: () => number })?.words?.() ??
          editor.getText().trim().split(/\s+/).filter(Boolean).length;
        setWordCount(count);
      }
      syncImageResizeHandle();
      const nextMention = simple ? null : mentionUi(editor, mentionSource);
      updateMention(nextMention);
      updateSlashMenu(simple || nextMention ? null : slashMenuUi(editor, SLASH_COMMANDS));
      const outline = collectOutlineItems(editor);
      setOutlineItems((prev) =>
        prev.length === outline.length && outline.every(({ id, text, level }, index) => prev[index]?.id === id && prev[index]?.text === text && prev[index]?.level === level)
          ? prev
          : outline,
      );
      const liveFindQuery = findQueryRef.current;
      if (liveFindQuery.trim()) {
        const nextMatches = findInDocument(editor.state.doc, liveFindQuery, {
          caseSensitive: findCaseSensitiveRef.current,
          wholeWord: findWholeWordRef.current,
          selectionWindow: findInSelectionRef.current ? findSelectionWindowRef.current : null,
        });
        setFindMatches(nextMatches);
        setActiveFindMatch((prev) => {
          if (!nextMatches.length) return -1;
          if (prev < 0) return 0;
          return Math.min(prev, nextMatches.length - 1);
        });
      } else {
        setFindMatches((prev) => (prev.length ? [] : prev));
        setActiveFindMatch(-1);
      }
    };

    const handleUpdate = () => {
      refreshComputedState();
      if (!parentManaged && !readOnly && mode === "edit" && status !== "FINAL" && status !== "ARCHIVED") {
        if (autosaveRef.current) window.clearTimeout(autosaveRef.current);
        autosaveRef.current = window.setTimeout(async () => {
          setSaveState("saving");
          const nowIso = new Date().toISOString();
          const canonical = buildCanonicalTree();
          if (!canonical) return;
          const currentTitle = deriveDocumentTitle(editor.getText(), docId);
          const saved = await apiRequest(`/documents/${docId}/autosave`, {
            method: "POST",
            body: JSON.stringify({
              schemaVersion: 1,
              canonicalJson: canonical,
              recoveredFromCrash: false,
            }),
          }).catch(() => null);
          if (saved) {
            window.localStorage.removeItem(draftKey);
            setSaveState("saved");
            syncLocalDocument({
              id: docId,
              title: currentTitle,
              status,
              updatedAt: nowIso,
            });
          } else {
            window.localStorage.setItem(
              draftKey,
              JSON.stringify({ canonical, updatedAt: nowIso }),
            );
            setSaveState(apiAvailable ? "error" : "offline");
            syncLocalDocument({
              id: docId,
              title: currentTitle,
              status,
              updatedAt: nowIso,
            });
          }
        }, 1200);
      }
      onChange?.(editor.state.doc);
    };

    const handleSelectionUpdate = () => {
      syncImageResizeHandle();
      if (simple) return;
      const nextMention = mentionUi(editor, mentionSource);
      updateMention(nextMention);
      if (nextMention) {
        updateSlashMenu(null);
      } else {
        updateSlashMenu(slashMenuUi(editor, SLASH_COMMANDS));
      }
    };

    refreshComputedState();
    if (!parentManaged) onChange?.(editor.state.doc);
    editor.on("update", handleUpdate);
    editor.on("selectionUpdate", handleSelectionUpdate);
    return () => {
      if (autosaveRef.current) {
        window.clearTimeout(autosaveRef.current);
        autosaveRef.current = null;
      }
      editor.off("update", handleUpdate);
      editor.off("selectionUpdate", handleSelectionUpdate);
    };
  }, [apiAvailable, buildCanonicalTree, collectOutlineItems, docId, draftKey, editor, mentionSource, mode, onChange, parentManaged, readOnly, simple, status, syncLocalDocument, updateMention, updateSlashMenu]);

  useEffect(() => {
    if (!editor) return;
    if (!findQuery.trim()) {
      setFindMatches([]);
      setActiveFindMatch(-1);
      return;
    }
    const nextMatches = findInDocument(editor.state.doc, findQuery, {
      caseSensitive: findCaseSensitive,
      wholeWord: findWholeWord,
      selectionWindow: findInSelection ? findSelectionWindow : null,
    });
    setFindMatches(nextMatches);
    setActiveFindMatch((prev) => {
      if (!nextMatches.length) return -1;
      if (prev < 0) return 0;
      return Math.min(prev, nextMatches.length - 1);
    });
    const [first] = nextMatches;
    if (first && isFindBarOpen && !findSelectionWindow) revealMatch(editor, first);
  }, [editor, findCaseSensitive, findInSelection, findQuery, findSelectionWindow, findWholeWord, isFindBarOpen]);

  useEffect(() => {
    if (editor) highlightMatches(editor, isFindBarOpen ? findMatches : [], activeFindMatch);
  }, [activeFindMatch, editor, findMatches, isFindBarOpen]);

  useEffect(() => {
    return () => {
      if (autosaveRef.current) {
        window.clearTimeout(autosaveRef.current);
        autosaveRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (parentManaged || !editor || hydratedDraftRef.current) return;
    hydratedDraftRef.current = true;
    try {
      const raw = window.localStorage.getItem(draftKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { canonical?: { content?: JSONContent } };
      if (!parsed.canonical?.content) return;
      const hasRealContent = editor.getText().trim() && editor.getText().trim() !== "Belge metnini yazın...";
      if (hasRealContent) return;
      if (!applyEditorContent(parsed.canonical.content)) return;
      setMessage("Yerel draft geri yüklendi.");
    } catch {
      // ignore malformed draft payload
    }
  }, [applyEditorContent, draftKey, editor, parentManaged]);

  const insertSnippet = useCallback((title: string, content: string, pos?: number) => {
    if (!editor) return;
    let chain = editor.chain().focus();
    if (typeof pos === "number") chain = chain.setTextSelection(pos);
    chain.insertContent(snippetHtml(title, content)).run();
  }, [editor]);

  const setLinkFromPrompt = useCallback(() => {
    if (!editor) return;
    const rawHref = window.prompt("URL", "https://");
    if (rawHref === null) return;
    const href = normalizeEditorLinkHref(rawHref);
    if (!href) {
      setMessage("Geçersiz veya güvensiz bağlantı adresi.");
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
  }, [editor]);

  useEffect(() => {
    if (!editor || !enableLegacyEvents) return;
    const handler = (event: Event) => {
      const e = event as CustomEvent<{ title?: string; content?: string; pos?: number }>;
      insertSnippet(e.detail?.title || "Alıntı", e.detail?.content || "", e.detail?.pos);
    };
    window.addEventListener("jurix:insert-text", handler);
    window.addEventListener("jurix:drop-text", handler);
    return () => { window.removeEventListener("jurix:insert-text", handler); window.removeEventListener("jurix:drop-text", handler); };
  }, [editor, enableLegacyEvents, insertSnippet]);

  useEffect(() => {
    const handler = (event: Event) => {
      const custom = event as CustomEvent<{ files?: File[]; point?: { left: number; top: number } }>;
      const files = custom.detail?.files;
      if (files?.length) void insertImageFiles(files, custom.detail.point);
    };
    window.addEventListener("editor:insert-image-file", handler);
    return () => {
      window.removeEventListener("editor:insert-image-file", handler);
    };
  }, [insertImageFiles]);

  useEffect(() => {
    const currentQuery = mention?.query?.trim();
    if (!currentQuery || currentQuery.length < 2) return;
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/legal-search", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ query: currentQuery }),
        });
        if (!response.ok) return;
        const payload = await response.json() as { results?: Array<{ id?: string; title?: string; content?: string }> };
        const next = (payload.results ?? [])
          .map((item, index) => ({
            id: item.id || `${item.title || "law"}-${index}`,
            label: item.title || `Madde ${index + 1}`,
            text: item.content || "",
          }))
          .filter((item) => item.text);
        if (next.length) setRemoteMentionItems((prev) => [...prev, ...next.filter((item) => !prev.find((x) => x.id === item.id))]);
      } catch {
        // keep fallback mention list
      }
    }, 300);
    return () => {
      window.clearTimeout(timer);
    };
  }, [mention?.query]);

  useEffect(() => {
    if (!mentionPreview) return;
    const onMouseDown = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-mention-preview]")) return;
      if (target?.closest("span[data-law-mention]")) return;
      setMentionPreview(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMentionPreview(null);
    };
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mentionPreview]);

  useEffect(() => {
    if (layout !== "full") return;
    if (!apiAvailable) {
      setTemplates(LOCAL_TEMPLATES);
      setClauses(LOCAL_CLAUSES);
      setExports([]);
      setLinks([]);
      setVersions([]);
      return;
    }
    void Promise.all([
      apiRequest<TemplateItem[]>("/templates").then((v) => v && setTemplates(v)).catch(() => null),
      apiRequest<ClauseItem[]>("/clauses").then((v) => v && setClauses(v)).catch(() => null),
      apiRequest<ExportItem[]>(`/documents/${docId}/exports`).then((v) => v && setExports(v)).catch(() => null),
      apiRequest<ShareLinkItem[]>(`/documents/${docId}/share-links`).then((v) => v && setLinks(v)).catch(() => null),
      apiRequest<DocumentVersionItem[]>(`/documents/${docId}/versions`).then((v) => v && setVersions(v)).catch(() => null),
    ]);
  }, [apiAvailable, docId, layout]);

  useEffect(() => {
    if (layout !== "full") {
      setHasWriteLease(true);
      return;
    }
    if (!apiAvailable) {
      setHasWriteLease(true);
      setSaveState("offline");
      setMessage("Yerel düzenleme modu aktif: kilit, export ve paylaşım API bağlantısı olmadan sınırlı çalışır.");
      return;
    }
    let active = true;
    setHasWriteLease(false);

    const acquire = async () => {
      const lock = await apiRequest<LockSnapshot>(`/documents/${docId}/locks/acquire`, {
        method: "POST",
        body: JSON.stringify({ leaseSeconds: 120 }),
      }).catch(() => null);
      if (!active) return;
      if (!lock) {
        setHasWriteLease(false);
        setCurrentLock(null);
        setMode("preview");
        setMessage("Yazma kilidi alınamadı. Belge önizleme modunda açıldı.");
        return;
      }
      setHasWriteLease(true);
      setCurrentLock(lock);
      setMessage("");
      lockRefreshRef.current = window.setInterval(() => {
        void apiRequest<LockSnapshot>(`/documents/${docId}/locks/refresh`, {
          method: "POST",
          body: JSON.stringify({ leaseSeconds: 120 }),
        }).then((nextLock) => {
          if (nextLock) {
            setCurrentLock(nextLock);
          }
        }).catch(() => {
          if (lockRefreshRef.current) {
            window.clearInterval(lockRefreshRef.current);
            lockRefreshRef.current = null;
          }
          setHasWriteLease(false);
          setCurrentLock(null);
          setMode("preview");
          setMessage("Yazma kilidi yenilenemedi. Önizleme moduna geçildi.");
        });
      }, 90_000);
    };

    void acquire();
    return () => {
      active = false;
      if (lockRefreshRef.current) {
        window.clearInterval(lockRefreshRef.current);
        lockRefreshRef.current = null;
      }
      setCurrentLock(null);
      void apiRequest(`/documents/${docId}/locks/release`, {
        method: "POST",
        body: JSON.stringify({}),
      }).catch(() => null);
    };
  }, [apiAvailable, docId, layout]);

  useEffect(() => {
    if (!apiAvailable || layout !== "full") {
      setCurrentLock(null);
      return;
    }
    let alive = true;
    const poll = async () => {
      const lock = await apiRequest<LockSnapshot | null>(
        `/documents/${docId}/locks/current`,
      ).catch(() => null);
      if (!alive) return;
      setCurrentLock(lock);
    };
    void poll();
    const timer = window.setInterval(() => {
      void poll();
    }, 15_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [apiAvailable, docId, layout]);

  useEffect(() => {
    if (typeof window === "undefined" || layout !== "full") {
      return;
    }
    const channel = new BroadcastChannel(`editor-presence:${docId}`);
    presenceChannelRef.current = channel;
    const emitPresence = () => {
      channel.postMessage({
        type: "presence",
        id: sessionIdRef.current,
        mode,
        at: Date.now(),
      });
    };
    emitPresence();
    const heartbeat = window.setInterval(emitPresence, 10_000);
    const prune = window.setInterval(() => {
      const limit = Date.now() - 30_000;
      setPeerSessions((prev) => prev.filter((item) => item.updatedAt >= limit));
    }, 5_000);

    channel.onmessage = (event) => {
      const payload = event.data as {
        type?: string;
        id?: string;
        at?: number;
        mode?: "edit" | "preview";
      };
      const payloadId = payload.id;
      const payloadAt = payload.at;
      if (payload.type !== "presence" || !payloadId || !payloadAt) {
        return;
      }
      if (payloadId === sessionIdRef.current) {
        return;
      }
      setPeerSessions((prev) => {
        const without = prev.filter((item) => item.id !== payloadId);
        return [
          ...without,
          {
            id: payloadId,
            updatedAt: payloadAt,
            mode: payload.mode === "preview" ? "preview" : "edit",
          },
        ];
      });
    };

    return () => {
      window.clearInterval(heartbeat);
      window.clearInterval(prune);
      channel.close();
      presenceChannelRef.current = null;
      setPeerSessions([]);
    };
  }, [docId, layout, mode]);

  useEffect(() => {
    if (!suggestionMode) return;
    setMessage("Öneri modu açık: değişiklikleri suggestion paneline not etmeyi unutmayın.");
  }, [suggestionMode]);

  const syncCanonicalBeforePreviewOrExport = useCallback(async () => {
    if (parentManaged) return;
    if (!apiAvailable || !editor) return;
    if (status === "FINAL" || status === "ARCHIVED") return;
    const canonical = buildCanonicalTree();
    if (!canonical) return;
    await apiRequest(`/documents/${docId}/autosave`, {
      method: "POST",
      body: JSON.stringify({
        schemaVersion: 1,
        canonicalJson: canonical,
        recoveredFromCrash: false,
      }),
    }).catch(() => null);
  }, [apiAvailable, buildCanonicalTree, docId, editor, status, parentManaged]);

  useEffect(() => {
    if (layout !== "full" || mode !== "preview") return;
    let active = true;
    const loadPreview = async () => {
      setPreviewLoading(true);
      try {
        if (!readOnly) {
          await syncCanonicalBeforePreviewOrExport();
        }
        const response = await apiRequest<{ html: string }>(`/documents/${docId}/print-preview`).catch(() => null);
        if (!active) return;
        setPreviewHtml(response?.html ?? `<!doctype html><html><body>${editor?.getHTML() || ""}</body></html>`);
      } finally {
        if (active) {
          setPreviewLoading(false);
        }
      }
    };
    void loadPreview();
    return () => {
      active = false;
    };
  }, [docId, editor, layout, mode, readOnly, syncCanonicalBeforePreviewOrExport]);

  const refreshExports = useCallback(async () => {
    if (!apiAvailable) {
      setExports([]);
      return;
    }
    const list = await apiRequest<ExportItem[]>(`/documents/${docId}/exports`).catch(() => null);
    if (list) setExports(list);
  }, [apiAvailable, docId]);

  const requestExport = useCallback(async (format: "pdf" | "docx") => {
    if (requestingExportFormat) return;
    setRequestingExportFormat(format);
    try {
      if (!apiAvailable) {
        if (format === "docx") {
          if (!editor) return;
          const html = `<!doctype html><html><head><meta charset=\"utf-8\"/></head><body>${editor.getHTML()}</body></html>`;
          downloadBlob(`belge-${docId}.doc`, new Blob([html], { type: "application/msword;charset=utf-8" }));
          setMessage("Yerel Word (.doc) çıktısı oluşturuldu.");
        } else {
          if (!editor) return;
          try {
            const { createUdfPdf } = await import("../../lib/editor/udf/renderPdf");
            const model = mapEditorJsonToDocModel({ ...editor.getJSON(), pageMeta: canonicalPageMeta } as JSONContent);
            downloadBlob(`belge-${docId}.pdf`, await createUdfPdf(model, deriveDocumentTitle(editor.getText(), docId)));
            const notes = uniqueWarningMessages(model.warnings);
            setMessage(["PDF indirildi.", ...notes].join(" "));
          } catch {
            setMessage("PDF oluşturulamadı. Tarayıcıdan yazdır seçeneğini kullanın.");
          }
        }
        return;
      }
      if (!readOnly) {
        await syncCanonicalBeforePreviewOrExport();
      }
      const endpoint = format === "pdf" ? "pdf" : "docx";
      const requested = await apiRequest(`/documents/${docId}/exports/${endpoint}`, {
        method: "POST",
        body: JSON.stringify({}),
      }).catch(() => {
        setMessage("Dışa aktarma isteği başarısız.");
        return null;
      });
      if (!requested) {
        setMessage("Dışa aktarma API yanıt vermedi.");
        return;
      }
      await refreshExports();
    } finally {
      setRequestingExportFormat(null);
    }
  }, [apiAvailable, canonicalPageMeta, docId, editor, readOnly, refreshExports, requestingExportFormat, syncCanonicalBeforePreviewOrExport]);

  const refreshLinks = useCallback(async () => {
    if (!apiAvailable) {
      setLinks([]);
      return;
    }
    const list = await apiRequest<ShareLinkItem[]>(`/documents/${docId}/share-links`).catch(() => null);
    if (list) setLinks(list);
  }, [apiAvailable, docId]);

  const createShareLink = useCallback(async () => {
    if (creatingShareLink) return;
    setCreatingShareLink(true);
    try {
      if (!apiAvailable) {
        setNewLink(`${window.location.origin}/editor/${docId}`);
        setMessage("Yerel modda genel paylaşım linki üretilmez. Sadece sayfa adresi oluşturuldu.");
        return;
      }
      const created = await apiRequest<{ publicUrl?: string }>(`/documents/${docId}/share-links`, {
        method: "POST",
        body: JSON.stringify({ permission, expiresInHours: 72 }),
      }).catch(() => null);
      if (!created?.publicUrl) {
        setMessage("Paylaşım linki oluşturulamadı.");
        return;
      }
      setNewLink(created.publicUrl);
      await refreshLinks();
    } finally {
      setCreatingShareLink(false);
    }
  }, [apiAvailable, creatingShareLink, docId, permission, refreshLinks]);

  const copyShareLink = useCallback(async () => {
    if (!newLink) return;
    try {
      await navigator.clipboard.writeText(newLink);
      setMessage("Paylaşım linki kopyalandı.");
    } catch {
      setMessage("Paylaşım linki kopyalanamadı; manuel olarak seçip kopyalayın.");
    }
  }, [newLink]);

  const refreshVersions = useCallback(async () => {
    if (!apiAvailable) {
      setVersions([]);
      return;
    }
    const list = await apiRequest<DocumentVersionItem[]>(
      `/documents/${docId}/versions`,
    ).catch(() => null);
    if (list) {
      setVersions(list);
    }
  }, [apiAvailable, docId]);

  const downloadExport = useCallback(
    async (exportId: string) => {
      if (!apiAvailable) {
        setMessage("Yerel modda kuyruk export indirme kullanılamaz.");
        return;
      }
      setDownloadingExportId(exportId);
      try {
        const signed = await apiRequest<{ signedUrl?: string }>(
          `/documents/${docId}/exports/${exportId}/signed-url`,
        ).catch(() => null);
        if (!signed?.signedUrl) {
          setMessage("Dışa aktarma indirme linki oluşturulamadı.");
          return;
        }
        window.open(signed.signedUrl, "_blank", "noopener,noreferrer");
        await apiRequest(`/documents/${docId}/exports/${exportId}/downloaded`, {
          method: "POST",
          body: JSON.stringify({}),
        }).catch(() => null);
        setMessage("Dışa aktarma indirme başlatıldı.");
      } finally {
        setDownloadingExportId(null);
      }
    },
    [apiAvailable, docId],
  );

  const revokeShareLink = useCallback(
    async (shareLinkId: string) => {
      if (!apiAvailable) {
        setLinks((prev) => prev.filter((item) => item.id !== shareLinkId));
        setMessage("Yerel modda paylaşım kaydı sadece listeden kaldırıldı.");
        return;
      }
      setRevokingShareId(shareLinkId);
      try {
        await apiRequest(`/documents/${docId}/share-links/${shareLinkId}/revoke`, {
          method: "POST",
          body: JSON.stringify({}),
        }).catch(() => null);
        await refreshLinks();
      } finally {
        setRevokingShareId(null);
      }
    },
    [apiAvailable, docId, refreshLinks],
  );

  const updateDocumentStatus = useCallback(
    async (nextStatus: DocStatus) => {
      if (nextStatus === status) return;
      const allowed = DOC_STATUS_TRANSITIONS[status] || [];
      if (!allowed.includes(nextStatus)) {
        setMessage(`Durum geçişi geçersiz: ${status} -> ${nextStatus}`);
        return;
      }
      if (!apiAvailable) {
        setStatus(nextStatus);
        syncLocalDocument({
          id: docId,
          status: nextStatus,
          updatedAt: new Date().toISOString(),
        });
        setMessage(`Yerel modda durum ${nextStatus} olarak güncellendi.`);
        return;
      }
      const updated = await apiRequest<{ status?: DocStatus }>(
        `/documents/${docId}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: nextStatus }),
        },
      ).catch(() => null);
      if (!updated?.status) {
        setMessage("Durum güncellenemedi.");
        return;
      }
      setStatus(updated.status);
      syncLocalDocument({
        id: docId,
        status: updated.status,
        updatedAt: new Date().toISOString(),
      });
      setMessage(`Durum ${updated.status} olarak güncellendi.`);
    },
    [apiAvailable, docId, status, syncLocalDocument],
  );

  const finalizeDocument = useCallback(async () => {
    if (status === "FINAL") return;
    if (!apiAvailable) {
      setStatus("FINAL");
      syncLocalDocument({
        id: docId,
        status: "FINAL",
        updatedAt: new Date().toISOString(),
      });
      setMode("preview");
      setMessage("Yerel modda belge final olarak işaretlendi.");
      return;
    }
    const finalized = await apiRequest<{ status?: DocStatus }>(
      `/documents/${docId}/finalize`,
      {
        method: "POST",
        body: JSON.stringify({}),
      },
    ).catch(() => null);
    if (!finalized?.status) {
      setMessage("Belge finalize edilemedi.");
      return;
    }
    setStatus(finalized.status);
    setMode("preview");
    syncLocalDocument({
      id: docId,
      status: finalized.status,
      updatedAt: new Date().toISOString(),
    });
    await refreshVersions();
    setMessage("Belge finalize edildi.");
  }, [apiAvailable, docId, refreshVersions, status, syncLocalDocument]);

  const restoreVersion = useCallback(
    async (version: DocumentVersionItem) => {
      if (status === "FINAL" || status === "ARCHIVED") {
        setMessage("Final/Arşiv belgede geri yükleme için önce Draft kopyası oluşturun.");
        return;
      }
      if (!apiAvailable) {
        setMessage("Versiyon geri yükleme yalnızca sunucu modunda kullanılabilir.");
        return;
      }
      setRestoringVersionId(version.id);
      try {
        const restored = await apiRequest<{
          status?: DocStatus;
          latestVersion?: number;
          updatedAt?: string;
        }>(`/documents/${docId}/versions/${version.id}/restore`, {
          method: "POST",
          body: JSON.stringify({}),
        }).catch(() => null);
        if (!restored) {
          setMessage("Versiyon geri yüklenemedi.");
          return;
        }
        if (editor) {
          const snapshot = await apiRequest<{
            canonicalJson?: Record<string, unknown>;
            schemaVersion?: number;
          }>(`/documents/${docId}/versions/${version.id}`).catch(() => null);
          const contentCandidate = resolveCanonicalContent(snapshot?.canonicalJson);
          if (contentCandidate) {
            applyEditorContent(contentCandidate);
          }
        }
        await refreshVersions();
        await refreshDocumentList();
        setSaveState("saved");
        setMessage(`v${version.versionNumber} sürümü geri yüklendi.`);
      } finally {
        setRestoringVersionId(null);
      }
    },
    [apiAvailable, applyEditorContent, docId, editor, refreshDocumentList, refreshVersions, status],
  );

  const forkDraft = useCallback(async () => {
    if (!apiAvailable) {
      const localId = `local-${Date.now().toString(36)}`;
      const nowIso = new Date().toISOString();
      const canonical = buildCanonicalTree();
      if (canonical && typeof window !== "undefined") {
        window.localStorage.setItem(
          `editor-unified:draft:${localId}`,
          JSON.stringify({
            canonical,
            updatedAt: nowIso,
          }),
        );
      }
      window.location.assign(`/editor/${localId}`);
      return;
    }
    const next = await apiRequest<{ id?: string }>(`/documents/${docId}/fork-draft`, {
      method: "POST",
      body: JSON.stringify({}),
    }).catch(() => null);
    if (!next?.id) {
      setMessage("Yeni draft oluşturulamadı.");
      return;
    }
    window.location.assign(`/editor/${next.id}`);
  }, [apiAvailable, buildCanonicalTree, docId]);

  const applyTemplate = useCallback(
    (template: TemplateItem) => {
      if (!editor) return;
      const content = extractTemplateContent(template);
      if (!content) {
        setMessage("Template içeriği okunamadi.");
        return;
      }
      if (!applyEditorContent(content)) {
        setMessage("Template içeriği geçersiz.");
        return;
      }
      setMessage(`Template uygulandi: ${template.name}`);
    },
    [applyEditorContent, editor],
  );

  const insertClause = useCallback(
    (clause: ClauseItem) => {
      if (!editor) return;
      const candidate = clause.bodyJson;
      if (candidate && typeof candidate === "object") {
        editor.chain().focus().insertContent(candidate as JSONContent).run();
        setMessage(`Clause eklendi: ${clause.title}`);
        return;
      }
      insertSnippet(clause.title, String(candidate || ""));
    },
    [editor, insertSnippet],
  );

  const insertDynamicField = useCallback(
    (field: (typeof LOCAL_DYNAMIC_FIELDS)[number]) => {
      if (!editor) return;
      editor
        .chain()
        .focus()
        .insertDynamicField({
          fieldKey: field.fieldKey,
          label: field.label,
          value: field.defaultValue || "",
        })
        .run();
      setMessage(`Dinamik alan eklendi: ${field.label}`);
    },
    [editor],
  );

  const insertLegalBlock = useCallback(
    (blockId: (typeof LEGAL_BLOCKS)[number]["id"]) => {
      if (!editor) return;
      const nodes = buildLegalBlockContent(blockId);
      editor.chain().focus().insertContent(nodes).run();
      const target = LEGAL_BLOCKS.find((item) => item.id === blockId);
      setMessage(`Hukuki blok eklendi: ${target?.label || blockId}`);
    },
    [editor],
  );

  const indentListItem = useCallback(() => {
    if (!editor) return;
    const handled =
      editor.chain().focus().sinkListItem("listItem").run() ||
      editor.chain().focus().sinkListItem("taskItem").run();
    if (!handled) {
      setMessage("Girinti artırmak için bir liste satırı seçin.");
    }
  }, [editor]);

  const outdentListItem = useCallback(() => {
    if (!editor) return;
    const handled =
      editor.chain().focus().liftListItem("listItem").run() ||
      editor.chain().focus().liftListItem("taskItem").run();
    if (!handled) {
      setMessage("Girinti azaltmak için bir alt liste satırı seçin.");
    }
  }, [editor]);

  const updateActiveBlockAttributes = useCallback(
    (nextAttrs: Record<string, string | null>) => {
      if (!editor) return;
      if (editor.isActive("heading")) {
        editor.chain().focus().updateAttributes("heading", nextAttrs).run();
        return;
      }
      editor.chain().focus().updateAttributes("paragraph", nextAttrs).run();
    },
    [editor],
  );

  const setLineSpacing = useCallback(
    (lineHeight: string) => {
      updateActiveBlockAttributes({ lineHeight });
    },
    [updateActiveBlockAttributes],
  );

  const setTextDirection = useCallback(
    (direction: TextDirectionValue) => {
      updateActiveBlockAttributes({ dir: direction });
      setMessage(direction === "rtl" ? "Metin yönü: Sağdan sola." : "Metin yönü: Soldan sağa.");
    },
    [updateActiveBlockAttributes],
  );

  const clearTextDirection = useCallback(() => {
    updateActiveBlockAttributes({ dir: null });
    setMessage("Metin yönü otomatik.");
  }, [updateActiveBlockAttributes]);

  const adjustParagraphSpacing = useCallback(
    (delta: number) => {
      if (!editor) return;
      const source = editor.isActive("heading")
        ? editor.getAttributes("heading")
        : editor.getAttributes("paragraph");
      const current = parseCssPixel(source.marginBottom, 0);
      const next = clampNumber(current + delta, 0, 96);
      updateActiveBlockAttributes({ marginBottom: next === 0 ? null : `${next}px` });
    },
    [editor, updateActiveBlockAttributes],
  );

  const adjustParagraphIndent = useCallback(
    (delta: number) => {
      if (!editor) return;
      const source = editor.isActive("heading")
        ? editor.getAttributes("heading")
        : editor.getAttributes("paragraph");
      const current = parseCssPixel(source.marginLeft, 0);
      const next = clampNumber(current + delta, 0, 120);
      updateActiveBlockAttributes({ marginLeft: next === 0 ? null : `${next}px` });
    },
    [editor, updateActiveBlockAttributes],
  );

  const applyLegalStylePreset = useCallback(
    (presetId: LegalStylePresetId) => {
      if (!editor) return;
      const preset = getLegalStylePresetById(presetId);
      if (!preset) return;
      const blockAttrs = {
        lineHeight: preset.lineHeight,
        marginBottom: preset.paragraphSpacingPx > 0 ? `${preset.paragraphSpacingPx}px` : null,
        marginLeft: preset.paragraphIndentPx > 0 ? `${preset.paragraphIndentPx}px` : null,
      } as const;

      editor
        .chain()
        .focus()
        .setFontFamily(preset.fontFamily)
        .setMark("textStyle", { fontSize: preset.fontSize })
        .setTextAlign(preset.textAlign)
        .updateAttributes("paragraph", blockAttrs)
        .updateAttributes("heading", blockAttrs)
        .run();
      setMessage(`${preset.label} stili uygulandi.`);
    },
    [editor],
  );

  const insertFootnoteFromPrompt = useCallback(() => {
    if (!editor) return;
    const note = window.prompt("Dipnot");
    if (!note?.trim()) return;
    editor.chain().focus().insertFootnote(note.trim()).run();
    setMessage("Dipnot eklendi.");
  }, [editor]);

  const focusOutlineItem = useCallback(
    (item: OutlineItem) => {
      if (!editor) return;
      editor.chain().focus().setTextSelection(item.pos).scrollIntoView().run();
      setOpenToolbarMenu(null);
    },
    [editor],
  );

  const insertTableOfContents = useCallback(() => {
    if (!editor) return;
    const tocContent = buildTableOfContentsContent(
      outlineItems.map((item) => ({ level: item.level, text: item.text })),
    );
    editor.chain().focus().insertContent(tocContent).run();
    setMessage(
      outlineItems.length
        ? `${outlineItems.length} başlıktan içindekiler eklendi.`
        : "Belgede başlık olmadığı için yönlendirme metni eklendi.",
    );
    setOpenToolbarMenu(null);
  }, [editor, outlineItems]);

  const refreshTableOfContents = useCallback(() => {
    if (!editor) return;

    const rootContent = Array.isArray(editor.getJSON().content)
      ? (editor.getJSON().content as JSONContent[])
      : [];
    const range = findTableOfContentsRange(rootContent);
    if (!range) {
      setMessage("Güncellenecek içindekiler bulunamadı. Önce 'İçindekiler Ekle' kullanın.");
      return;
    }

    const tocContent = buildTableOfContentsContent(
      outlineItems.map((item) => ({ level: item.level, text: item.text })),
    );

    const startIndex = clampNumber(range.startIndex, 0, Math.max(0, editor.state.doc.childCount - 1));
    const endIndex = clampNumber(range.endIndex, startIndex, Math.max(startIndex, editor.state.doc.childCount - 1));

    let from = 1;
    for (let i = 0; i < startIndex; i += 1) {
      from += editor.state.doc.child(i).nodeSize;
    }
    let to = from;
    for (let i = startIndex; i <= endIndex; i += 1) {
      to += editor.state.doc.child(i).nodeSize;
    }

    try {
      const replacement = tocContent.map((node) => editor.state.schema.nodeFromJSON(node as Record<string, unknown>));
      const transaction = editor.state.tr.replaceWith(from, to, replacement);
      editor.view.dispatch(transaction.scrollIntoView());
      setMessage(
        outlineItems.length
          ? `${outlineItems.length} başlıkla içindekiler güncellendi.`
          : "İçindekiler başlık bulunmadığı için yönlendirme metniyle güncellendi.",
      );
      setOpenToolbarMenu(null);
    } catch {
      setMessage("İçindekiler güncellenirken bir hata oluştu.");
    }
  }, [editor, outlineItems]);

  const setZoomSafe = useCallback((nextZoom: number) => {
    setZoomLevel(clampNumber(nextZoom, 60, 180));
  }, []);

  const setOrderedListStyle = useCallback(
    (style: OrderedListStyleValue) => {
      if (!editor) return;
      const normalized = normalizeOrderedListStyle(style);
      const legalHierarchy = normalizeOrderedListLegalHierarchy(
        editor.getAttributes("orderedList").legalHierarchy,
      );
      let chain = editor.chain().focus();
      if (!editor.isActive("orderedList")) {
        chain = chain.toggleOrderedList();
      }
      chain
        .updateAttributes("orderedList", {
          listStyleType: normalized,
          legalHierarchy,
        })
        .run();
      setMessage("Numaralandırma biçimi değiştirildi.");
    },
    [editor],
  );

  const setOrderedListLegalHierarchy = useCallback(
    (enabled: boolean) => {
      if (!editor) return;
      const listStyleType = normalizeOrderedListStyle(
        editor.getAttributes("orderedList").listStyleType,
      );
      let chain = editor.chain().focus();
      if (!editor.isActive("orderedList")) {
        chain = chain.toggleOrderedList();
      }
      chain
        .updateAttributes("orderedList", {
          listStyleType,
          legalHierarchy: enabled,
        })
        .run();
      setMessage(
        enabled
          ? "Hukuki çok seviyeli numaralandırma aktif."
          : "Hukuki çok seviyeli numaralandırma kapatıldı.",
      );
    },
    [editor],
  );

  const setTableStylePreset = useCallback(
    (preset: TableStylePresetValue) => {
      if (!editor) return;
      if (!editor.isActive("table")) {
        setMessage("Tablo stili için önce bir tablo hücresini seçin.");
        return;
      }
      const normalized = normalizeTableStylePreset(preset);
      editor.chain().focus().updateAttributes("table", { tableStyle: normalized }).run();
      const label =
        normalized === "compact"
          ? "Kompakt"
          : normalized === "airy"
            ? "Ferah"
            : normalized === "borderless"
              ? "Kenarlıksız"
              : "Standart";
      setMessage(`Tablo stili: ${label}`);
    },
    [editor],
  );

  const toggleTableHeaderRow = useCallback(() => {
    if (!editor) return;
    const handled = editor.chain().focus().toggleHeaderRow().run();
    if (!handled) {
      setMessage("Başlık satırı için önce bir tablo seçin.");
      return;
    }
    setMessage("Tablo başlık satırı güncellendi.");
  }, [editor]);

  const toggleTableHeaderColumn = useCallback(() => {
    if (!editor) return;
    const handled = editor.chain().focus().toggleHeaderColumn().run();
    if (!handled) {
      setMessage("Başlık sütunu için önce bir tablo seçin.");
      return;
    }
    setMessage("Tablo başlık sütunu güncellendi.");
  }, [editor]);

  const mergeTableCells = useCallback(() => {
    if (!editor) return;
    const handled = editor.chain().focus().mergeCells().run();
    if (!handled) {
      setMessage("Hücre birleştirmek için bitişik hücreleri seçin.");
      return;
    }
    setMessage("Seçili hücreler birleştirildi.");
  }, [editor]);

  const splitTableCell = useCallback(() => {
    if (!editor) return;
    const handled = editor.chain().focus().splitCell().run();
    if (!handled) {
      setMessage("Bölmek için önce bir birleşik hücre seçin.");
      return;
    }
    setMessage("Hücre bölündü.");
  }, [editor]);

  const setImageAlignment = useCallback(
    (align: ImageAlignValue) => {
      if (!editor) return;
      if (!editor.isActive("image")) {
        setMessage("Görsel hizalamak için önce bir görsel seçin.");
        return;
      }
      const normalized = normalizeImageAlign(align);
      editor.chain().focus().updateAttributes("image", { align: normalized }).run();
      const label =
        normalized === "center" ? "Ortala" : normalized === "right" ? "Sağa yasla" : "Sola yasla";
      setMessage(`Görsel hizalama: ${label}`);
    },
    [editor],
  );

  const setImageWidthPercent = useCallback(
    (widthPercent: number) => {
      if (!editor) return;
      if (!editor.isActive("image")) {
        setMessage("Görsel boyutlandırmak için önce bir görsel seçin.");
        return;
      }
      const normalized = normalizeImageWidthPercent(widthPercent);
      editor.chain().focus().updateAttributes("image", { widthPercent: normalized }).run();
      setMessage(`Görsel genişliği: %${normalized}`);
    },
    [editor],
  );

  const adjustImageWidthPercent = useCallback(
    (delta: number) => {
      if (!editor) return;
      if (!editor.isActive("image")) {
        setMessage("Görsel boyutlandırmak için önce bir görsel seçin.");
        return;
      }
      const current = normalizeImageWidthPercent(editor.getAttributes("image").widthPercent);
      const next = normalizeImageWidthPercent(current + delta);
      editor.chain().focus().updateAttributes("image", { widthPercent: next }).run();
      setMessage(`Görsel genişliği: %${next}`);
    },
    [editor],
  );

  const setImageWidthFromPrompt = useCallback(() => {
    if (!editor) return;
    if (!editor.isActive("image")) {
      setMessage("Özel genişlik için önce bir görsel seçin.");
      return;
    }
    const current = normalizeImageWidthPercent(editor.getAttributes("image").widthPercent);
    const raw = window.prompt("Görsel genişliği (%)", String(current));
    if (raw === null) return;
    const parsed = Number.parseFloat(raw.replace("%", "").trim());
    if (!Number.isFinite(parsed)) {
      setMessage("Geçerli bir yüzde değeri girin.");
      return;
    }
    const next = normalizeImageWidthPercent(parsed);
    editor.chain().focus().updateAttributes("image", { widthPercent: next }).run();
    setMessage(`Görsel genişliği: %${next}`);
  }, [editor]);

  const refreshImageResizeHandle = useCallback(() => {
    if (!editor || !editor.isEditable) {
      setImageResizeHandle(null);
      return;
    }
    const imageElement = getSelectedImageElement(editor);
    if (!imageElement) {
      setImageResizeHandle(null);
      return;
    }
    const rect = imageElement.getBoundingClientRect();
    setImageResizeHandle({
      top: rect.bottom - 7,
      left: rect.right - 7,
    });
  }, [editor]);

  const startImageResizeDrag = useCallback(
    (event: ReactMouseEvent<HTMLButtonElement>) => {
      if (!editor || !editor.isEditable) return;
      const imageElement = getSelectedImageElement(editor);
      if (!imageElement) {
        setMessage("Boyutlandırmak için önce bir görsel seçin.");
        return;
      }
      const container =
        imageElement.closest(".ProseMirror") ||
        imageElement.closest("[data-editor-canvas]") ||
        editor.view.dom;
      const containerRect = container instanceof HTMLElement ? container.getBoundingClientRect() : null;
      const containerWidthPx = Math.max(containerRect?.width ?? 0, 160);
      const startWidthPercent = normalizeImageWidthPercent(editor.getAttributes("image").widthPercent);

      event.preventDefault();
      event.stopPropagation();
      setImageResizeActive(true);
      imageResizeDragRef.current = {
        startX: event.clientX,
        startWidthPercent,
        containerWidthPx,
      };

      const onMouseMove = (moveEvent: MouseEvent) => {
        const drag = imageResizeDragRef.current;
        if (!drag || !editor?.isEditable) return;
        const deltaX = moveEvent.clientX - drag.startX;
        const deltaPercent = (deltaX / drag.containerWidthPx) * 100;
        const next = normalizeImageWidthPercent(drag.startWidthPercent + deltaPercent);
        editor.chain().focus().updateAttributes("image", { widthPercent: next }).run();
      };

      const onMouseUp = () => {
        const finalWidth = normalizeImageWidthPercent(editor.getAttributes("image").widthPercent);
        setImageResizeActive(false);
        imageResizeDragRef.current = null;
        window.removeEventListener("mousemove", onMouseMove);
        window.removeEventListener("mouseup", onMouseUp);
        setMessage(`Görsel genişliği: %${finalWidth}`);
      };

      window.addEventListener("mousemove", onMouseMove);
      window.addEventListener("mouseup", onMouseUp);
    },
    [editor],
  );

  useEffect(() => {
    if (!imageResizeHandle) return;
    const reposition = () => {
      refreshImageResizeHandle();
    };
    // Görsel sonradan yüklenince veya üstündeki yazı kayınca tutamaç köşede kalsın.
    const image = getSelectedImageElement(editor);
    const observer = new ResizeObserver(() => {
      const box = image?.getBoundingClientRect();
      if (box && (Math.abs(box.bottom - 7 - imageResizeHandle.top) > 0.5 || Math.abs(box.right - 7 - imageResizeHandle.left) > 0.5)) reposition();
    });
    if (image) observer.observe(image);
    if (editor) observer.observe(editor.view.dom);
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", reposition);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", reposition);
    };
  }, [imageResizeHandle, refreshImageResizeHandle]);

  const insertImageCaptionFromPrompt = useCallback(() => {
    if (!editor) return;
    if (!editor.isActive("image")) {
      setMessage("Açıklama eklemek için önce bir görsel seçin.");
      return;
    }
    const input = window.prompt("Görsel açıklaması", "");
    if (input === null) return;
    const caption = input.trim();
    const selectionTo = editor.state.selection.to;
    const activeAlign = normalizeImageAlign(editor.getAttributes("image").align);
    editor.chain().focus().updateAttributes("image", { caption: caption || null }).run();
    if (!caption) {
      setMessage("Görsel açıklaması temizlendi.");
      return;
    }
    const textAlign = activeAlign === "right" ? "right" : activeAlign === "center" ? "center" : "left";
    editor
      .chain()
      .focus()
      .insertContentAt(selectionTo, {
        type: "paragraph",
        attrs: { textAlign },
        content: [{ type: "text", text: caption }],
      })
      .run();
    setMessage("Görsel açıklaması eklendi.");
  }, [editor]);

  const createSuggestion = useCallback(() => {
    if (!editor) return;
    const { from, to, empty } = editor.state.selection;
    if (empty) {
      setMessage("Öneri için önce bir metin seçin.");
      return;
    }
    const selectedText = editor.state.doc.textBetween(from, to, "\n", "\0").trim();
    if (!selectedText) {
      setMessage("Seçilen metin boş.");
      return;
    }
    const proposedText = window.prompt("Önerilen yeni metin", selectedText);
    if (proposedText === null) return;
    const note = window.prompt("Kısa not (opsiyonel)", "") || "";
    const nowIso = new Date().toISOString();
    setSuggestions((prev) =>
      normalizeDocumentRevisions([
        {
          id: `rv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          selectedText,
          proposedText: proposedText.trim(),
          note: note.trim(),
          createdAt: nowIso,
          status: "OPEN",
          source: "MANUAL",
          from,
          to,
        },
        ...prev,
      ]),
    );
    setMessage("Öneri eklendi.");
  }, [editor]);

  const handleEditorContextMenu = useCallback((event: ReactMouseEvent<HTMLDivElement>) => {
    if (!editor || !editor.isEditable) return;
    const { from, to, empty } = editor.state.selection;
    if (empty) return;
    const selectedText = editor.state.doc.textBetween(from, to, "\n", "\0").trim();
    if (!selectedText) return;
    event.preventDefault();
    setContextMenuState({
      x: event.clientX,
      y: event.clientY,
      from,
      to,
      selectedText,
    });
  }, [editor]);

  const runContextAiRewrite = useCallback(async (action: AiRewriteAction) => {
    const payload = contextMenuState;
    if (!payload) return;
    const meta = AI_REWRITE_ACTION_META[action];
    if (!meta) return;
    setContextMenuState(null);
    setAiRewriteLoading(true);
    try {
      const response = await fetch("/api/editor/rewrite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          text: payload.selectedText,
          instruction: meta.instruction,
          locale: "tr-TR",
        }),
      });
      const data = (await response.json().catch(() => null)) as {
        outputText?: string;
        error?: string;
      } | null;
      if (!response.ok || !data?.outputText) {
        const detail = data?.error ? ` (${data.error})` : "";
        setMessage(`AI dönüşümü tamamlanamadı${detail}.`);
        return;
      }
      setAiRewriteResult({
        id: `ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
        action,
        actionLabel: meta.label,
        selectedText: payload.selectedText,
        outputText: data.outputText.trim(),
        from: payload.from,
        to: payload.to,
        createdAt: new Date().toISOString(),
      });
      setMessage(`${meta.label} sonucu hazır.`);
      setActiveInspectorTab("suggestions");
    } catch {
      setMessage("AI servis bağlantısı başarısız oldu.");
    } finally {
      setAiRewriteLoading(false);
    }
  }, [contextMenuState]);

  const copyAiRewriteResult = useCallback(async () => {
    if (!aiRewriteResult?.outputText) return;
    try {
      await navigator.clipboard.writeText(aiRewriteResult.outputText);
      setMessage("AI sonucu panoya kopyalandı.");
    } catch {
      setMessage("AI sonucu panoya kopyalanamadı.");
    }
  }, [aiRewriteResult?.outputText]);

  const saveAiRewriteAsSuggestion = useCallback(() => {
    if (!aiRewriteResult?.outputText) return;
    setSuggestions((prev) =>
      normalizeDocumentRevisions([
        {
          id: `rv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          selectedText: aiRewriteResult.selectedText,
          proposedText: aiRewriteResult.outputText,
          note: aiRewriteResult.actionLabel,
          createdAt: new Date().toISOString(),
          status: "OPEN",
          source: "AI",
          from: aiRewriteResult.from,
          to: aiRewriteResult.to,
        },
        ...prev,
      ]),
    );
    setActiveInspectorTab("suggestions");
    setMessage("AI önerisi revizyon listesine eklendi.");
  }, [aiRewriteResult]);

  const applyAiRewriteResult = useCallback(() => {
    if (!editor || !aiRewriteResult?.outputText) return;
    const maxPos = Math.max(1, editor.state.doc.content.size);
    const from = clampNumber(aiRewriteResult.from, 1, maxPos);
    const to = clampNumber(aiRewriteResult.to, from, maxPos);
    editor.chain().focus().insertContentAt({ from, to }, aiRewriteResult.outputText).run();
    const nowIso = new Date().toISOString();
    setSuggestions((prev) =>
      normalizeDocumentRevisions([
        {
          id: `rv-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          selectedText: aiRewriteResult.selectedText,
          proposedText: aiRewriteResult.outputText,
          note: aiRewriteResult.actionLabel,
          createdAt: aiRewriteResult.createdAt,
          status: "ACCEPTED",
          source: "AI",
          resolvedAt: nowIso,
          from,
          to,
        },
        ...prev,
      ]),
    );
    setMessage("AI önerisi belgeye uygulandı.");
  }, [aiRewriteResult, editor]);

  const rejectSuggestion = useCallback((suggestionId: string) => {
    const nowIso = new Date().toISOString();
    setSuggestions((prev) =>
      normalizeDocumentRevisions(
        prev.map((item) =>
          item.id === suggestionId
            ? {
                ...item,
                status: "REJECTED",
                resolvedAt: nowIso,
              }
            : item,
        ),
      ),
    );
    setMessage("Revizyon reddedildi.");
  }, []);

  const acceptSuggestion = useCallback(
    (suggestionId: string) => {
      if (!editor || !editor.isEditable) {
        setMessage("Revizyon uygulamak için düzenleme moduna geçin.");
        return;
      }
      const target = suggestions.find((item) => item.id === suggestionId);
      if (!target || target.status !== "OPEN") return;
      if (typeof target.from !== "number" || typeof target.to !== "number") {
        setMessage("Revizyon konumu bulunamadı.");
        return;
      }

      const maxPos = Math.max(1, editor.state.doc.content.size);
      const from = clampNumber(target.from, 1, maxPos);
      const to = clampNumber(target.to, from, maxPos);
      const currentText = editor.state.doc.textBetween(from, to, "\n", "\0").trim();
      if (currentText && currentText !== target.selectedText.trim()) {
        setMessage("Metin değiştiği için revizyon güvenli uygulanamadı.");
        return;
      }

      editor.chain().focus().insertContentAt({ from, to }, target.proposedText).run();
      const nowIso = new Date().toISOString();
      setSuggestions((prev) =>
        normalizeDocumentRevisions(
          prev.map((item) =>
            item.id === suggestionId
              ? {
                  ...item,
                  status: "ACCEPTED",
                  resolvedAt: nowIso,
                }
              : item,
          ),
        ),
      );
      setMessage("Revizyon kabul edilip belgeye uygulandı.");
    },
    [editor, suggestions],
  );

  const createCommentFromSelection = useCallback(() => {
    if (!editor) return;
    if (!editor.isEditable) {
      setMessage("Yorum eklemek için düzenleme moduna geçin.");
      return;
    }
    const { from, to, empty } = editor.state.selection;
    if (empty) {
      setMessage("Yorum için önce bir metin seçin.");
      return;
    }
    const selectedText = editor.state.doc.textBetween(from, to, "\n", "\0").trim();
    if (!selectedText) {
      setMessage("Seçilen metin boş.");
      return;
    }
    const bodyRaw = window.prompt("Yorum", "");
    if (bodyRaw === null || !bodyRaw.trim()) return;
    const nowIso = new Date().toISOString();
    const comment: DocumentComment = {
      id: `cm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      body: bodyRaw.trim(),
      selectedText,
      createdAt: nowIso,
      resolved: false,
      replies: [],
      from,
      to,
    };
    setDocumentComments((prev) => [comment, ...prev]);
    setActiveInspectorTab("comments");
    setMessage("Yorum eklendi.");
  }, [editor]);

  const focusCommentSelection = useCallback(
    (comment: DocumentComment) => {
      if (!editor) return;
      if (typeof comment.from !== "number" || typeof comment.to !== "number") {
        setMessage("Yorum seçim konumu bulunamadı.");
        return;
      }
      const maxPos = Math.max(1, editor.state.doc.content.size);
      const from = clampNumber(comment.from, 1, maxPos);
      const to = clampNumber(comment.to, from, maxPos);
      editor.chain().focus().setTextSelection({ from, to }).scrollIntoView().run();
    },
    [editor],
  );

  const toggleCommentResolved = useCallback((commentId: string) => {
    setDocumentComments((prev) =>
      prev.map((item) =>
        item.id === commentId
          ? {
              ...item,
              resolved: !item.resolved,
            }
          : item,
      ),
    );
  }, []);

  const addCommentReply = useCallback((commentId: string) => {
    const bodyRaw = window.prompt("Yorum yanıtı", "");
    if (bodyRaw === null || !bodyRaw.trim()) return;
    const nowIso = new Date().toISOString();
    const reply = {
      id: `rp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      body: bodyRaw.trim(),
      createdAt: nowIso,
    };
    setDocumentComments((prev) =>
      prev.map((item) => {
        if (item.id !== commentId) return item;
        const replies = [...(item.replies || []), reply];
        return {
          ...item,
          replies,
        };
      }),
    );
    setMessage("Yanıt eklendi.");
  }, []);

  const removeComment = useCallback((commentId: string) => {
    setDocumentComments((prev) => prev.filter((item) => item.id !== commentId));
  }, []);

  const createDocumentBookmarkFromSelection = useCallback(() => {
    if (!editor) return;
    if (!editor.isEditable) {
      setMessage("Yer işareti eklemek için düzenleme moduna geçin.");
      return;
    }
    const { from, to, empty } = editor.state.selection;
    if (empty) {
      setMessage("Yer işareti için önce bir metin seçin.");
      return;
    }
    const selectedText = editor.state.doc.textBetween(from, to, "\n", "\0").trim();
    if (!selectedText) {
      setMessage("Seçilen metin boş.");
      return;
    }
    const defaultName =
      selectedText.length > 48 ? `${selectedText.slice(0, 48).trim()}...` : selectedText;
    const labelRaw = window.prompt("Yer işareti adı", defaultName);
    if (labelRaw === null) return;
    const name = labelRaw.trim() || defaultName;
    const nowIso = new Date().toISOString();
    const bookmark: DocumentBookmark = {
      id: `bm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      selectedText,
      createdAt: nowIso,
      from,
      to,
    };
    setDocumentBookmarks((prev) => normalizeDocumentBookmarks([bookmark, ...prev]));
    setActiveInspectorTab("bookmarks");
    setMessage("Yer işareti eklendi.");
  }, [editor]);

  const focusDocumentBookmark = useCallback(
    (bookmark: DocumentBookmark) => {
      if (!editor) return;
      if (typeof bookmark.from !== "number" || typeof bookmark.to !== "number") {
        setMessage("Yer işareti seçim konumu bulunamadı.");
        return;
      }
      const maxPos = Math.max(1, editor.state.doc.content.size);
      const from = clampNumber(bookmark.from, 1, maxPos);
      const to = clampNumber(bookmark.to, from, maxPos);
      editor.chain().focus().setTextSelection({ from, to }).scrollIntoView().run();
    },
    [editor],
  );

  const removeDocumentBookmark = useCallback((bookmarkId: string) => {
    setDocumentBookmarks((prev) => prev.filter((item) => item.id !== bookmarkId));
    setBookmarkReferences((prev) => prev.filter((item) => item.bookmarkId !== bookmarkId));
  }, []);

  const insertCrossReferenceFromPrompt = useCallback(() => {
    if (!editor) return;
    if (!editor.isEditable) {
      setMessage("Çapraz referans eklemek için düzenleme moduna geçin.");
      return;
    }
    if (canonicalBookmarks.length === 0) {
      setMessage("Çapraz referans için önce en az bir yer işareti ekleyin.");
      return;
    }
    const shortlist = canonicalBookmarks.slice(0, 20);
    const selector = window.prompt(
      [
        "Referans hedefini numarayla seçin:",
        ...shortlist.map((item, index) => `${index + 1}. ${item.name}`),
      ].join("\n"),
      "1",
    );
    if (selector === null) return;
    const selectedIndex = Number.parseInt(selector.trim(), 10);
    if (!Number.isFinite(selectedIndex) || selectedIndex < 1 || selectedIndex > shortlist.length) {
      setMessage("Geçersiz referans seçimi.");
      return;
    }
    const target = shortlist[selectedIndex - 1];
    if (!target) return;
    const labelRaw = window.prompt("Referans etiketi", `Bkz: ${target.name}`);
    if (labelRaw === null) return;
    const label = labelRaw.trim() || `Bkz: ${target.name}`;
    editor
      .chain()
      .focus()
      .insertContent([
        {
          type: "text",
          text: label,
          marks: [
            {
              type: "link",
              attrs: {
                href: `#bookmark-${target.id}`,
              },
            },
          ],
        },
        { type: "text", text: " " },
      ])
      .run();
    const reference: DocumentBookmarkReference = {
      id: `xref-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      bookmarkId: target.id,
      label,
      createdAt: new Date().toISOString(),
    };
    setBookmarkReferences((prev) =>
      normalizeDocumentBookmarkReferences([reference, ...prev]),
    );
    setActiveInspectorTab("bookmarks");
    setMessage("Çapraz referans eklendi.");
  }, [canonicalBookmarks, editor]);

  const createDocumentNote = useCallback(() => {
    const body = noteDraft.trim();
    if (!body) {
      setMessage("Not metni boş olamaz.");
      return;
    }
    if (!editor || !editor.isEditable) {
      setMessage("Not eklemek için düzenleme moduna geçin.");
      return;
    }
    const nowIso = new Date().toISOString();
    let from: number | undefined;
    let to: number | undefined;
    let selectedText: string | undefined;
    if (editor && noteAttachSelection) {
      const selection = editor.state.selection;
      if (!selection.empty && selection.to > selection.from) {
        from = selection.from;
        to = selection.to;
        selectedText = editor.state.doc.textBetween(selection.from, selection.to, "\n", "\0").trim() || undefined;
      }
    }
    const note: DocumentNote = {
      id: `nt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      body,
      createdAt: nowIso,
      updatedAt: nowIso,
      pinned: false,
      tags: parseNoteTagsInput(noteTagsDraft),
      scope: noteScope,
      selectedText,
      from,
      to,
    };
    setDocumentNotes((prev) => normalizeDocumentNotes([note, ...prev]));
    setNoteDraft("");
    setNoteTagsDraft("");
    setActiveInspectorTab("notes");
    setMessage("Belge notu eklendi.");
  }, [editor, noteAttachSelection, noteDraft, noteScope, noteTagsDraft]);

  const createDocumentNoteFromPrompt = useCallback(() => {
    if (!editor) return;
    if (!editor.isEditable) {
      setMessage("Not eklemek için düzenleme moduna geçin.");
      return;
    }
    const bodyRaw = window.prompt("Not", "");
    if (bodyRaw === null || !bodyRaw.trim()) return;
    const { from: selFrom, to: selTo, empty } = editor.state.selection;
    const selectedText = !empty
      ? editor.state.doc.textBetween(selFrom, selTo, "\n", "\0").trim() || undefined
      : undefined;
    const nowIso = new Date().toISOString();
    const note: DocumentNote = {
      id: `nt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      body: bodyRaw.trim(),
      createdAt: nowIso,
      updatedAt: nowIso,
      pinned: false,
      tags: [],
      scope: "PRIVATE",
      selectedText,
      from: !empty ? selFrom : undefined,
      to: !empty ? selTo : undefined,
    };
    setDocumentNotes((prev) => normalizeDocumentNotes([note, ...prev]));
    setActiveInspectorTab("notes");
    setMessage("Belge notu eklendi.");
  }, [editor]);

  const applyNoteQuickFilter = useCallback(
    (kind: "all" | "team" | "pinned" | "tag", tag?: string) => {
      if (kind === "all") {
        setNoteSearchQuery("");
        setNoteSearchScope("ALL");
        setNoteSearchPinnedOnly(false);
        return;
      }
      if (kind === "team") {
        setNoteSearchQuery("");
        setNoteSearchScope("TEAM");
        setNoteSearchPinnedOnly(false);
        return;
      }
      if (kind === "pinned") {
        setNoteSearchQuery("");
        setNoteSearchScope("ALL");
        setNoteSearchPinnedOnly(true);
        return;
      }
      const normalizedTag = (tag || "").trim().toLocaleLowerCase("tr");
      setNoteSearchQuery(normalizedTag);
      setNoteSearchScope("ALL");
      setNoteSearchPinnedOnly(false);
    },
    [],
  );

  const focusDocumentNoteSelection = useCallback(
    (note: DocumentNote) => {
      if (!editor) return;
      if (typeof note.from !== "number" || typeof note.to !== "number") {
        setMessage("Not seçim konumu bulunamadı.");
        return;
      }
      const maxPos = Math.max(1, editor.state.doc.content.size);
      const from = clampNumber(note.from, 1, maxPos);
      const to = clampNumber(note.to, from, maxPos);
      editor.chain().focus().setTextSelection({ from, to }).scrollIntoView().run();
    },
    [editor],
  );

  const openFindMatchedNote = useCallback(
    (note: DocumentNote) => {
      setActiveInspectorTab("notes");
      if (typeof note.from === "number" && typeof note.to === "number") {
        focusDocumentNoteSelection(note);
        return;
      }
      setMessage("Not seçim konumu olmadığı için Notlar sekmesi açıldı.");
    },
    [focusDocumentNoteSelection],
  );

  const toggleDocumentNotePinned = useCallback((noteId: string) => {
    setDocumentNotes((prev) =>
      normalizeDocumentNotes(
        prev.map((item) =>
          item.id === noteId
            ? {
                ...item,
                pinned: !item.pinned,
                updatedAt: new Date().toISOString(),
              }
            : item,
        ),
      ),
    );
  }, []);

  const removeDocumentNote = useCallback((noteId: string) => {
    setDocumentNotes((prev) => prev.filter((item) => item.id !== noteId));
  }, []);

  useEffect(() => {
    if (!editor) return;
    if (parentManaged) return;
    if (!commentsHydratedRef.current) {
      commentsHydratedRef.current = true;
      return;
    }
    const nowIso = new Date().toISOString();
    const canonical = buildCanonicalTree();
    if (!canonical) return;
    const currentTitle = deriveDocumentTitle(editor.getText(), docId);
    window.localStorage.setItem(
      draftKey,
      JSON.stringify({ canonical, updatedAt: nowIso }),
    );
    syncLocalDocument({
      id: docId,
      title: currentTitle,
      status,
      updatedAt: nowIso,
    });
    if (!apiAvailable || readOnly || status === "FINAL" || status === "ARCHIVED") {
      setSaveState(apiAvailable ? "saved" : "offline");
      return;
    }
    setSaveState("saving");
    void apiRequest(`/documents/${docId}/autosave`, {
      method: "POST",
      body: JSON.stringify({
        schemaVersion: 1,
        canonicalJson: canonical,
        recoveredFromCrash: false,
      }),
    })
      .then((saved) => {
        setSaveState(saved ? "saved" : "error");
      })
      .catch(() => {
        setSaveState("error");
      });
  }, [
    apiAvailable,
    parentManaged,
    bookmarkReferences,
    documentBookmarks,
    buildCanonicalTree,
    docId,
    documentComments,
    documentNotes,
    draftKey,
    editor,
    readOnly,
    status,
    suggestions,
    syncLocalDocument,
  ]);

  useEffect(() => {
    if (!apiAvailable || layout !== "full") {
      return;
    }
    const refreshAll = () => {
      void Promise.all([refreshExports(), refreshLinks(), refreshVersions()]);
    };
    refreshAll();
    const timer = window.setInterval(refreshAll, 20_000);
    return () => {
      window.clearInterval(timer);
    };
  }, [apiAvailable, layout, refreshExports, refreshLinks, refreshVersions]);

  const insertMentionText = useCallback(() => {
    if (!editor || !mentionPreview) return;
    const payload = mentionPreview.text || mentionSource.find((item) => item.id === mentionPreview.id)?.text || "";
    if (!payload.trim()) {
      setMessage("Kanun metni bulunamadı.");
      return;
    }
    editor
      .chain()
      .focus()
      .setTextSelection(mentionPreview.pos)
      .insertContent(`\n\n"${payload}" (${mentionPreview.label})\n`)
      .run();
    setMentionPreview(null);
  }, [editor, mentionPreview, mentionSource]);

  const copyInternalUdf = useCallback(async () => {
    if (!editor) return;
    const result = await copyInternalUdfFragment(editor);
    const warning = result.warnings[0];
    if (!result.ok) {
      setMessage(warning ? `UDF iç kopyala başarısız. ${warning}` : "UDF iç kopyala başarısız.");
      return;
    }
    if (result.mode === "rich") {
      setMessage(warning ? `UDF iç kopyala tamamlandı. ${warning}` : "UDF iç kopyala tamamlandı.");
      return;
    }
    if (result.mode === "html") {
      setMessage(warning ? `UDF iç kopyala HTML fallback ile tamamlandı. ${warning}` : "UDF iç kopyala HTML fallback ile tamamlandı.");
      return;
    }
    setMessage(warning ? `UDF iç kopyala text fallback ile tamamlandı. ${warning}` : "UDF iç kopyala text fallback ile tamamlandı.");
  }, [editor]);

  const copyForUyap = useCallback(async () => {
    if (!editor) return;
    const result = await copyUyapCompatible(editor);
    const warning = result.warnings[0];
    if (!result.ok) {
      setMessage(warning ? `UYAP uyumlu kopyalama başarısız. ${warning}` : "UYAP uyumlu kopyalama başarısız.");
      return;
    }
    if (result.mode === "html") {
      setMessage(`Kopyalandı. UYAP Editör yalnız metni alır, biçim için UDF indirin.${warning ? ` ${warning}` : ""}`);
      return;
    }
    setMessage(warning ? `UYAP uyumlu kopyala text fallback ile tamamlandı. ${warning}` : "UYAP uyumlu kopyala text fallback ile tamamlandı.");
  }, [editor]);

  const downloadUdf = useCallback(() => {
    if (!editor) return;
    try {
      const result = downloadUdfFromEditorJson({ ...editor.getJSON(), pageMeta: canonicalPageMeta } as JSONContent, {
        documentId: docId,
        fileBaseName: `belge-${docId}`,
      });
      const validationErrorCount = result.validation.issues.filter(
        (item) => item.severity === "error",
      ).length;
      if (validationErrorCount > 0) {
        setMessage(
          `UDF indirildi fakat ${validationErrorCount} doğrulama hatası bulundu. Arşivi hedef ortamda kontrol edin.`,
        );
      } else if (result.warnings.length) {
        setMessage(["UDF indirildi.", ...uniqueWarningMessages(result.warnings)].join(" "));
      } else {
        setMessage("UDF indirildi.");
      }
    } catch {
      setMessage("UDF dosyası oluşturulamadı.");
    }
  }, [canonicalPageMeta, docId, editor]);

  const importUdf = useCallback(
    async (file: File) => {
      if (!editor) return;

      try {
        const imported = await importUdfFile(file);
        if (!applyEditorContent(imported.editorJson)) {
          setMessage("UDF içeriği geçersiz.");
          return;
        }

        const notes = [...imported.parserWarnings, ...uniqueWarningMessages(imported.docModel.warnings)];
        if (imported.docModel.source?.page.headerText) {
          notes.push("Antetin biçimi burada korunmaz. Korumak için UDF Editörü'nü kullanın.");
        }
        if (imported.signed) {
          notes.unshift("Dosya imzalı; buradan indireceğiniz kopya imzasız olur.");
        }
        setMessage(["UDF yüklendi.", ...notes].join(" "));
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "UDF dosyası yüklenemedi.");
      }
    },
    [applyEditorContent, editor],
  );

  useEffect(() => {
    if (!editor) return;
    const insertUdf = async (event: Event) => {
      const file = (event as CustomEvent<{ file?: File }>).detail?.file;
      if (!file || !editor.isEditable) return;
      try {
        const imported = await importUdfFile(file);
        editor.chain().focus().insertContent(imported.editorJson.content ?? []).run();
        setMessage(["UDF içeriği imlecin olduğu yere eklendi.", ...imported.parserWarnings].join(" "));
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "UDF dosyası eklenemedi.");
      }
    };
    window.addEventListener("editor:insert-udf-file", insertUdf);
    return () => window.removeEventListener("editor:insert-udf-file", insertUdf);
  }, [editor]);

  const importDocx = useCallback(
    async (file: File) => {
      if (!editor) return;
      if (!file.name.toLocaleLowerCase("tr").endsWith(".docx")) {
        setMessage("Sadece .docx dosyası desteklenir.");
        return;
      }
      try {
        const formData = new FormData();
        formData.set("file", file);
        const response = await fetch("/api/editor/import-docx", {
          method: "POST",
          body: formData,
        });
        const payload = (await response.json().catch(() => null)) as
          | { html?: string; warnings?: string[]; error?: string }
          | null;
        if (!response.ok || !payload?.html) {
          const detail = payload?.error ? ` (${payload.error})` : "";
          setMessage(`DOCX yüklenemedi${detail}.`);
          return;
        }
        editor.commands.setContent(payload.html);
        setHeaderText("");
        setFooterText("");
        setShowPageNumbers(false);
        setPageOrientation("portrait");
        setPageMarginPreset("normal");
        setDocumentComments([]);
        setDocumentBookmarks([]);
        setBookmarkReferences([]);
        setDocumentNotes([]);
        setSuggestions([]);
        setMessage(
          payload.warnings?.length
            ? `DOCX yüklendi (best effort). ${payload.warnings.length} uyarı var.`
            : "DOCX başarıyla yüklendi.",
        );
      } catch {
        setMessage("DOCX yüklenemedi.");
      }
    },
    [editor],
  );

  const exportWordLocal = useCallback(() => {
    if (!editor) return;
    const html = `<!doctype html><html><head><meta charset=\"utf-8\"/></head><body>${editor.getHTML()}</body></html>`;
    downloadBlob(`belge-${docId}.doc`, new Blob([html], { type: "application/msword;charset=utf-8" }));
    setMessage("Word dosyası indirildi.");
  }, [docId, editor]);

  const saveLexgeLocal = useCallback(() => {
    if (!editor) return;
    const payload = JSON.stringify(editor.getJSON(), null, 2);
    downloadBlob(`belge-${docId}.lexge`, new Blob([payload], { type: "application/json;charset=utf-8" }));
    setMessage("Lexge dosyası kaydedildi.");
  }, [docId, editor]);

  const saveCurrentDocument = useCallback(async () => {
    if (parentManaged) { onParentSave?.(); return; }
    if (!editor) return;
    const nowIso = new Date().toISOString();
    const currentTitle = deriveDocumentTitle(editor.getText(), docId);
    const canonical = buildCanonicalTree();
    if (!canonical) return;
    if (apiAvailable && status !== "FINAL" && status !== "ARCHIVED") {
      setSaveState("saving");
      const saved = await apiRequest(`/documents/${docId}/autosave`, {
        method: "POST",
        body: JSON.stringify({
          schemaVersion: 1,
          canonicalJson: canonical,
          recoveredFromCrash: false,
        }),
      }).catch(() => null);
      if (saved) {
        window.localStorage.removeItem(draftKey);
        setSaveState("saved");
        syncLocalDocument({
          id: docId,
          title: currentTitle,
          status,
          updatedAt: nowIso,
        });
        await refreshVersions();
        setMessage("Belge sunucuya kaydedildi.");
        return;
      }
      setSaveState("error");
    }
    window.localStorage.setItem(
      draftKey,
      JSON.stringify({ canonical, updatedAt: nowIso }),
    );
    setSaveState(apiAvailable ? "error" : "offline");
    syncLocalDocument({
      id: docId,
      title: currentTitle,
      status,
      updatedAt: nowIso,
    });
    setMessage(
      apiAvailable
        ? "Sunucu kaydı başarısız; taslak yerel olarak kaydedildi."
        : "Taslak yerel olarak kaydedildi.",
    );
  }, [apiAvailable, buildCanonicalTree, docId, draftKey, editor, refreshVersions, status, syncLocalDocument, parentManaged, onParentSave]);

  useEffect(() => {
    const handleShortcuts = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const withMod = event.ctrlKey || event.metaKey;
      if (!withMod) return;
      // Sade görünümde önizleme, odak, yorum, not, dipnot ve iç kopyalama yoktur; kısayolları da çalışmaz.
      if (simple && ((event.shiftKey && (key === "p" || key === "f")) || (event.altKey && ["m", "n", "d", "c"].includes(key)))) return;

      const target = event.target as HTMLElement | null;
      const isEditorTarget = Boolean(target?.closest(".ProseMirror")) || Boolean(editor?.isFocused);
      const canEditWithShortcut = Boolean(editor && editor.isEditable && isEditorTarget);

      if (key === "s") {
        event.preventDefault();
        void saveCurrentDocument();
        return;
      }
      if (!event.shiftKey && key === "f") {
        event.preventDefault();
        // Kutu hemen açılır; hızlı yazılan ilk harf belgeye düşmez.
        flushSync(() => setIsFindBarOpen(true));
        findInputRef.current?.focus();
        return;
      }
      if (!event.shiftKey && key === "h") {
        event.preventDefault();
        // Kutu hemen açılır; hızlı yazılan ilk harf belgeye düşmez.
        flushSync(() => setIsFindBarOpen(true));
        replaceInputRef.current?.focus();
        return;
      }
      if (event.shiftKey && key === "f") {
        event.preventDefault();
        setIsFocusMode((prev) => !prev);
        return;
      }
      if (event.shiftKey && key === "p") {
        event.preventDefault();
        setMode((prev) => (prev === "edit" ? "preview" : "edit"));
        return;
      }

      // Editörün kendi kısayolu çalıştıysa tekrarlama: yoksa Ctrl+B açıp kapatır, Ctrl+Z iki adım geri alır.
      if (event.defaultPrevented || !canEditWithShortcut || !editor) return;

      if (!event.shiftKey && key === "a") {
        event.preventDefault();
        editor.chain().focus().selectAll().run();
        return;
      }
      if (!event.shiftKey && key === "x") {
        event.preventDefault();
        document.execCommand("cut");
        return;
      }
      if (event.altKey && !event.shiftKey && key === "m") {
        event.preventDefault();
        createCommentFromSelection();
        return;
      }
      if (event.altKey && !event.shiftKey && key === "n") {
        event.preventDefault();
        createDocumentNoteFromPrompt();
        return;
      }
      if (event.altKey && !event.shiftKey && key === "d") {
        event.preventDefault();
        insertFootnoteFromPrompt();
        return;
      }
      if (event.altKey && key === "c") {
        event.preventDefault();
        void copyInternalUdf();
        return;
      }
      if (event.altKey && key === "u") {
        event.preventDefault();
        void copyForUyap();
        return;
      }
      if (!event.shiftKey && !event.altKey && key === "c") {
        event.preventDefault();
        document.execCommand("copy");
        return;
      }
      if (!event.shiftKey && !event.altKey && key === "v") {
        // Native paste behavior is preserved intentionally.
        return;
      }
      if (!event.shiftKey && key === "z") {
        event.preventDefault();
        editor.chain().focus().undo().run();
        return;
      }
      if ((!event.shiftKey && key === "y") || (event.shiftKey && key === "z")) {
        event.preventDefault();
        editor.chain().focus().redo().run();
        return;
      }
      if (!event.shiftKey && key === "b") {
        event.preventDefault();
        toggleBold(editor);
        return;
      }
      if (!event.shiftKey && key === "i") {
        event.preventDefault();
        editor.chain().focus().toggleItalic().run();
        return;
      }
      if (!event.shiftKey && key === "u") {
        event.preventDefault();
        editor.chain().focus().toggleUnderline().run();
        return;
      }
      if (event.shiftKey && event.code === "Digit7") {
        event.preventDefault();
        editor.chain().focus().toggleOrderedList().run();
        return;
      }
      if (event.shiftKey && event.code === "Digit8") {
        event.preventDefault();
        editor.chain().focus().toggleBulletList().run();
      }
    };
    window.addEventListener("keydown", handleShortcuts);
    return () => {
      window.removeEventListener("keydown", handleShortcuts);
    };
  }, [
    copyForUyap,
    copyInternalUdf,
    createCommentFromSelection,
    createDocumentNoteFromPrompt,
    editor,
    insertFootnoteFromPrompt,
    saveCurrentDocument,
    simple,
  ]);

  const insertPageBreak = useCallback(() => {
    if (editor) startNewPage(editor);
  }, [editor, startNewPage]);

  const autoFormatPages = useCallback(() => {
    if (!editor) return;
    let tr = editor.state.tr;
    const existingBreaks: number[] = [];
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "horizontalRule") existingBreaks.push(pos);
    });
    existingBreaks.reverse().forEach((pos) => {
      tr = tr.delete(pos, pos + 1);
    });
    if (existingBreaks.length) editor.view.dispatch(tr);

    window.setTimeout(() => {
      const maxHeight = 930;
      let currentHeight = 0;
      const breaks: number[] = [];
      editor.state.doc.forEach((_node, offset) => {
        const domNode = editor.view.nodeDOM(offset) as HTMLElement | null;
        if (!domNode) return;
        const style = window.getComputedStyle(domNode);
        const nodeHeight =
          domNode.offsetHeight
          + Number.parseFloat(style.marginTop || "0")
          + Number.parseFloat(style.marginBottom || "0");
        if (!Number.isFinite(nodeHeight) || nodeHeight <= 0) return;
        if (currentHeight + nodeHeight > maxHeight) {
          breaks.push(offset);
          currentHeight = nodeHeight;
        } else {
          currentHeight += nodeHeight;
        }
      });
      if (!breaks.length) return;
      let chain = editor.chain().focus();
      breaks.reverse().forEach((pos) => {
        chain = chain.insertContentAt(pos, { type: "horizontalRule" });
      });
      chain.run();
    }, 80);
  }, [editor]);

  const focusFindMatch = useCallback((nextIndex: number) => {
    if (!editor || !findMatches.length) return;
    const safeIndex = ((nextIndex % findMatches.length) + findMatches.length) % findMatches.length;
    const match = findMatches[safeIndex];
    if (!match) return;
    setActiveFindMatch(safeIndex);
    // Odak arama kutusunda kalır; Enter sonraki sonuca geçer, belgeye yazılmaz.
    revealMatch(editor, match);
  }, [editor, findMatches]);

  const goToFindDelta = useCallback((delta: number) => {
    if (!findMatches.length) return;
    if (activeFindMatch < 0) {
      focusFindMatch(delta >= 0 ? 0 : findMatches.length - 1);
      return;
    }
    focusFindMatch(activeFindMatch + delta);
  }, [activeFindMatch, findMatches.length, focusFindMatch]);

  const toggleFindScopeSelection = useCallback((checked: boolean) => {
    if (!checked) {
      setFindInSelection(false);
      setFindSelectionWindow(null);
      setActiveFindMatch(-1);
      return;
    }
    if (!editor) return;
    const { from, to, empty } = editor.state.selection;
    if (empty || to <= from) {
      setFindInSelection(false);
      setFindSelectionWindow(null);
      setMessage("Seçimde arama için önce bir metin seçin.");
      return;
    }
    setFindInSelection(true);
    setFindSelectionWindow({ from, to });
    setActiveFindMatch(-1);
  }, [editor]);

  const replaceCurrentFindMatch = useCallback(() => {
    if (!editor || !editor.isEditable) return;
    const query = findQuery.trim();
    if (!query) {
      setMessage("Değiştir için önce bir arama metni girin.");
      return;
    }
    if (!findMatches.length) {
      setMessage("Değiştirilecek eşleşme bulunamadı.");
      return;
    }
    const safeIndex = activeFindMatch >= 0 ? activeFindMatch : 0;
    const match = findMatches[safeIndex] || findMatches[0];
    if (!match) return;

    const nextWindow = replaceMatches(editor, [match], replaceQuery, findSelectionWindow);
    setFindSelectionWindow(nextWindow);
    // Yazılan metin aranan sözü içerse de sıra, ondan sonraki sonuçtadır.
    const rest = findInDocument(editor.state.doc, query, { caseSensitive: findCaseSensitive, wholeWord: findWholeWord, selectionWindow: findInSelection ? nextWindow : null });
    const nextIndex = Math.max(0, rest.findIndex((item) => item.from >= match.from + replaceQuery.length));
    setFindMatches(rest);
    setActiveFindMatch(rest.length ? nextIndex : -1);
    if (rest[nextIndex]) revealMatch(editor, rest[nextIndex]);
    setMessage("Seçili eşleşme değiştirildi.");
  }, [activeFindMatch, editor, findCaseSensitive, findInSelection, findMatches, findQuery, findSelectionWindow, findWholeWord, replaceQuery]);

  const replaceAllFindMatches = useCallback(() => {
    if (!editor || !editor.isEditable) return;
    const query = findQuery.trim();
    if (!query) {
      setMessage("Tümünü değiştir için önce bir arama metni girin.");
      return;
    }
    if (!findMatches.length) {
      setMessage("Değiştirilecek eşleşme bulunamadı.");
      return;
    }
    setFindSelectionWindow(replaceMatches(editor, findMatches, replaceQuery, findSelectionWindow));
    setActiveFindMatch(-1);
    setMessage(`${findMatches.length} eşleşme değiştirildi.`);
  }, [editor, findMatches, findQuery, findSelectionWindow, replaceQuery]);

  const editorReadOnly =
    readOnly ||
    mode === "preview" ||
    status === "FINAL" ||
    status === "ARCHIVED" ||
    (layout === "full" && !hasWriteLease);
  useEffect(() => { editor?.setEditable(!editorReadOnly); }, [editor, editorReadOnly]);
  useEffect(() => {
    if (!editorReadOnly) return;
    setImageResizeActive(false);
    setImageResizeHandle(null);
    imageResizeDragRef.current = null;
  }, [editorReadOnly]);
  const canUndo = Boolean(editor && editor.isEditable && editor.can().chain().focus().undo().run());
  const canRedo = Boolean(editor && editor.isEditable && editor.can().chain().focus().redo().run());
  const canMergeTableCells = Boolean(editor && editor.isEditable && editor.can().chain().focus().mergeCells().run());
  const canSplitTableCell = Boolean(editor && editor.isEditable && editor.can().chain().focus().splitCell().run());

  const canEnterEdit = status !== "FINAL" && status !== "ARCHIVED" && hasWriteLease;
  const readingMinutes = Math.max(1, Math.ceil(wordCount / 220));
  const wordGoalProgress = wordGoal > 0 ? Math.min(100, Math.round((wordCount / wordGoal) * 100)) : 0;
  const findProgressLabel = findMatches.length && activeFindMatch >= 0 ? `${activeFindMatch + 1}/${findMatches.length}` : `0/${findMatches.length}`;
  const saveStateLabel =
    saveState === "saving"
      ? "Kaydediliyor"
      : saveState === "saved"
        ? "Kaydedildi"
        : saveState === "error"
          ? "Kayıt Hatası"
          : saveState === "offline"
            ? "Yerel Kayıt"
            : "Hazır";
  const saveStateClass =
    saveState === "saved"
      ? "bg-emerald-100 text-emerald-800"
      : saveState === "saving"
        ? "bg-blue-100 text-blue-800"
        : saveState === "error"
          ? "bg-rose-100 text-rose-800"
          : saveState === "offline"
            ? "bg-amber-100 text-amber-800"
            : "bg-slate-100 text-slate-700";
  const activePeersCount = peerSessions.length;
  const unresolvedCommentsCount = documentComments.filter((item) => !item.resolved).length;
  const resolvedCommentsCount = documentComments.length - unresolvedCommentsCount;
  const visibleCommentsCount = filteredDocumentComments.length;
  const visibleBookmarksCount = filteredDocumentBookmarks.length;
  const openSuggestionsCount = suggestions.filter((item) => item.status === "OPEN").length;
  const acceptedSuggestionsCount = suggestions.filter((item) => item.status === "ACCEPTED").length;
  const rejectedSuggestionsCount = suggestions.filter((item) => item.status === "REJECTED").length;
  const visibleSuggestionsCount = filteredSuggestions.length;
  const pinnedNotesCount = documentNotes.filter((item) => item.pinned).length;
  const teamNotesCount = documentNotes.filter((item) => item.scope === "TEAM").length;
  const visibleNotesCount = filteredDocumentNotes.length;
  const statusOptions = DOC_STATUS_TRANSITIONS[status] || [];
  const toolbarMenuMeta: Record<Exclude<ToolbarMenu, null>, { label: string; badge: string; tooltip: string }> = {
    typography: { label: "Stiller", badge: "Aa", tooltip: "Yazı, paragraf ve stil ayarları" },
    color: { label: "Renk", badge: "Clr", tooltip: "Yazı ve vurgu renkleri" },
    table: { label: "Tablo", badge: "Tbl", tooltip: "Tablo ekleme ve tablo düzenleme" },
    insert: { label: "Ekle", badge: "Ins", tooltip: "Görsel ve belge içeriği ekleme" },
    layout: { label: "Düzen", badge: "Lyt", tooltip: "Boşluk, girinti, satır aralığı, üst/alt bilgi" },
    view: { label: "Görünüm", badge: "Vw", tooltip: "Önizleme, odak ve yakınlaştırma ayarları" },
    references: { label: "Başvurular", badge: "Ref", tooltip: "Dipnot, yorum ve hukuki referans blokları" },
    outline: { label: "İçindekiler", badge: "TOC", tooltip: "İçindekiler ekle, yenile ve başlık gezgini" },
  };
  const typographyShortcutHints = [
    { action: "Kalın", keys: "Ctrl/Cmd + B" },
    { action: "İtalik", keys: "Ctrl/Cmd + I" },
    { action: "Altı Çizili", keys: "Ctrl/Cmd + U" },
    { action: "Numaralı Liste", keys: "Ctrl/Cmd + Shift + 7" },
    { action: "Madde Imli Liste", keys: "Ctrl/Cmd + Shift + 8" },
  ] as const;
  const editingShortcutHints = [
    { action: "Kaydet", keys: "Ctrl/Cmd + S" },
    { action: "Bul", keys: "Ctrl/Cmd + F" },
    { action: "Değiştir", keys: "Ctrl/Cmd + H" },
    { action: "Geri Al / Yinele", keys: "Ctrl/Cmd + Z / Y" },
  ] as const;
  const insertShortcutHints = [
    { action: "UDF İç Kopyala", keys: "Ctrl/Cmd + Alt + C" },
    { action: "UYAP Kopyala", keys: "Ctrl/Cmd + Alt + U" },
  ] as const;
  const referencesShortcutHints = [
    { action: "Yorum Ekle", keys: "Ctrl/Cmd + Alt + M" },
    { action: "Not Ekle", keys: "Ctrl/Cmd + Alt + N" },
    { action: "Dipnot Ekle", keys: "Ctrl/Cmd + Alt + D" },
    { action: "Yer İşareti", keys: "Slash: /bookmark_add" },
  ] as const;
  const renderShortcutHints = (
    title: string,
    hints: ReadonlyArray<{ action: string; keys: string }>,
  ) => (
    <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-2">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{title}</p>
      <div className="space-y-1">
        {hints.map((hint) => (
          <div
            key={`${title}-${hint.action}`}
            className="flex items-center justify-between rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] text-slate-700"
          >
            <span>{hint.action}</span>
            <kbd className="rounded border border-slate-300 bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
              {hint.keys}
            </kbd>
          </div>
        ))}
      </div>
    </div>
  );
  const renderScrollHintBadge = (direction: "left" | "right") => (
    <span
      className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-slate-300 bg-white/95 text-[10px] font-bold text-slate-600 shadow-sm"
      aria-hidden="true"
    >
      {direction === "left" ? "<" : ">"}
    </span>
  );
  const toolbarMenuTriggerClass = (menu: Exclude<ToolbarMenu, null>) =>
    cn(
      "inline-flex h-8 items-center gap-2 rounded-md border px-2.5 text-xs font-semibold leading-none whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2",
      openToolbarMenu === menu
        ? "border-slate-900 bg-slate-900 text-white shadow-sm"
        : "border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50",
    );
  const renderToolbarMenuTrigger = (menu: Exclude<ToolbarMenu, null>) => {
    const meta = toolbarMenuMeta[menu];
    return (
      <button
        type="button"
        className={toolbarMenuTriggerClass(menu)}
        onClick={() => setOpenToolbarMenu((prev) => (prev === menu ? null : menu))}
        title={meta.tooltip}
        aria-label={`${meta.label} menüsü`}
      >
        <span
          className={cn(
            "inline-flex h-5 min-w-[26px] items-center justify-center rounded border px-1 text-[10px] font-bold uppercase tracking-wide",
            openToolbarMenu === menu
              ? "border-white/40 bg-white/20 text-white"
              : "border-slate-300 bg-slate-100 text-slate-600",
          )}
        >
          {meta.badge}
        </span>
        <span>{meta.label}</span>
      </button>
    );
  };
  const toolbarMenuPanelClass =
    "fixed right-3 top-24 hidden w-[330px] rounded-xl border border-slate-200 bg-white p-3 shadow-[0_12px_30px_rgba(15,23,42,0.16)] md:block";
  const toolbarMenuPanelStyle = {
    zIndex: 320,
    top: 96,
    right: 12,
  } as const;
  const selectedTextColor = normalizePickerColor(String(editor?.getAttributes("textStyle").color || "").trim(), "#000000");
  const selectedHighlightColor = normalizePickerColor(String(editor?.getAttributes("highlight").color || "").trim(), "#F1C40F");
  const activeBlockAttrs = editor?.isActive("heading")
    ? editor.getAttributes("heading")
    : editor?.getAttributes("paragraph") || {};
  const activeLineHeight = String(activeBlockAttrs.lineHeight || "1.5");
  const activeTextDirection = normalizeTextDirection(activeBlockAttrs.dir);
  const paragraphSpacingValue = parseCssPixel(activeBlockAttrs.marginBottom, 0);
  const paragraphIndentValue = parseCssPixel(activeBlockAttrs.marginLeft, 0);
  const activeOrderedListStyle = normalizeOrderedListStyle(
    editor?.getAttributes("orderedList").listStyleType,
  );
  const activeOrderedListLegalHierarchy = normalizeOrderedListLegalHierarchy(
    editor?.getAttributes("orderedList").legalHierarchy,
  );
  const activeTableStyle = normalizeTableStylePreset(
    editor?.getAttributes("table").tableStyle,
  );
  const activeImageAlign = normalizeImageAlign(editor?.getAttributes("image").align);
  const activeImageWidth = normalizeImageWidthPercent(editor?.getAttributes("image").widthPercent);
  const zoomLabel = `${zoomLevel}%`;

  const colorMenuContent = (
    <div className="space-y-3">
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Yazı Rengi</p>
          <button
            type="button"
            className="text-[11px] font-medium text-slate-500 hover:text-slate-700"
            onClick={() => editor?.chain().focus().unsetColor().run()}
            disabled={editorReadOnly}
          >
            Otomatik
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_COLORS.map((color) => {
            const active = color.toUpperCase() === selectedTextColor.toUpperCase();
            return (
              <button
                key={`text-${color}`}
                type="button"
                disabled={editorReadOnly}
                onClick={() => editor?.chain().focus().setColor(color).run()}
                className={cn(
                  "h-6 w-6 rounded-full border-2 transition-transform hover:scale-105",
                  active ? "border-slate-900 ring-2 ring-blue-200" : "border-white shadow-sm",
                )}
                style={{ backgroundColor: color }}
                aria-label={`Yazı rengi ${color}`}
                title={color}
              />
            );
          })}
        </div>
        <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-700">
          Sonsuz Renk
          <input
            type="color"
            value={selectedTextColor}
            disabled={editorReadOnly}
            onChange={(event) => editor?.chain().focus().setColor(event.target.value).run()}
          />
        </label>
      </div>

      <div className="space-y-2 border-t border-slate-100 pt-2">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Vurgu Rengi</p>
          <button
            type="button"
            className="text-[11px] font-medium text-slate-500 hover:text-slate-700"
            onClick={() => editor?.chain().focus().unsetHighlight().run()}
            disabled={editorReadOnly}
          >
            Otomatik
          </button>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_COLORS.map((color) => {
            const active = color.toUpperCase() === selectedHighlightColor.toUpperCase();
            return (
              <button
                key={`highlight-${color}`}
                type="button"
                disabled={editorReadOnly}
                onClick={() => editor?.chain().focus().setHighlight({ color }).run()}
                className={cn(
                  "h-6 w-6 rounded-full border-2 transition-transform hover:scale-105",
                  active ? "border-slate-900 ring-2 ring-blue-200" : "border-white shadow-sm",
                )}
                style={{ backgroundColor: color }}
                aria-label={`Vurgu rengi ${color}`}
                title={color}
              />
            );
          })}
        </div>
        <label className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-700">
          Sonsuz Renk
          <input
            type="color"
            value={selectedHighlightColor}
            disabled={editorReadOnly}
            onChange={(event) => editor?.chain().focus().setHighlight({ color: event.target.value }).run()}
          />
        </label>
      </div>
    </div>
  );

  const tableMenuContent = (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <Button label="Tablo Ekle" onClick={() => editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()} disabled={editorReadOnly} className="h-8 px-2" />
        <Button label="Tablo Sil" onClick={() => editor?.chain().focus().deleteTable().run()} disabled={editorReadOnly} className="h-8 px-2" />
        <Button label="Satır +" onClick={() => editor?.chain().focus().addRowAfter().run()} disabled={editorReadOnly} className="h-8 px-2" />
        <Button label="Satır -" onClick={() => editor?.chain().focus().deleteRow().run()} disabled={editorReadOnly} className="h-8 px-2" />
        <Button label="Sütun +" onClick={() => editor?.chain().focus().addColumnAfter().run()} disabled={editorReadOnly} className="h-8 px-2" />
        <Button label="Sütun -" onClick={() => editor?.chain().focus().deleteColumn().run()} disabled={editorReadOnly} className="h-8 px-2" />
        <Button
          label="Hücre Birleştir"
          onClick={mergeTableCells}
          disabled={editorReadOnly || !canMergeTableCells}
          className="h-8 px-2"
        />
        <Button
          label="Hücre Böl"
          onClick={splitTableCell}
          disabled={editorReadOnly || !canSplitTableCell}
          className="h-8 px-2"
        />
      </div>
      <div className="grid grid-cols-2 gap-2 border-t border-slate-100 pt-2">
        <Button label="Başlık Satırı" onClick={toggleTableHeaderRow} disabled={editorReadOnly} className="h-8 px-2" />
        <Button label="Başlık Sütunu" onClick={toggleTableHeaderColumn} disabled={editorReadOnly} className="h-8 px-2" />
      </div>
      <div className="space-y-1 border-t border-slate-100 pt-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Tablo Stili</p>
        <select
          className="h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700"
          value={activeTableStyle}
          disabled={editorReadOnly}
          onChange={(event) => setTableStylePreset(event.target.value as TableStylePresetValue)}
        >
          <option value="grid">Standart</option>
          <option value="compact">Kompakt</option>
          <option value="airy">Ferah</option>
          <option value="borderless">Kenarlıksız</option>
        </select>
      </div>
    </div>
  );

  const layoutMenuContent = (
    <div className="space-y-3">
      <div className="space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Metin Yönü</p>
        <div className="grid grid-cols-3 gap-2">
          <Button
            label={<RightIcon size={16} aria-hidden />} ariaLabel="Soldan sağa" title="Soldan sağa"
            onClick={() => setTextDirection("ltr")}
            active={activeTextDirection === "ltr"}
            disabled={editorReadOnly}
            className="h-8 px-2"
          />
          <Button
            label={<LeftIcon size={16} aria-hidden />} ariaLabel="Sağdan sola" title="Sağdan sola"
            onClick={() => setTextDirection("rtl")}
            active={activeTextDirection === "rtl"}
            disabled={editorReadOnly}
            className="h-8 px-2"
          />
          <Button
            label="Oto"
            onClick={clearTextDirection}
            active={activeTextDirection === null}
            disabled={editorReadOnly}
            className="h-8 px-2"
          />
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Satır Aralığı</p>
        <select
          className="h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700"
          value={activeLineHeight}
          disabled={editorReadOnly}
          onChange={(event) => setLineSpacing(event.target.value)}
        >
          <option value="1">1.0</option>
          <option value="1.15">1.15</option>
          <option value="1.5">1.5</option>
          <option value="2">2.0</option>
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button label="Boşluk +" onClick={() => adjustParagraphSpacing(6)} disabled={editorReadOnly} className="h-8 px-2" />
        <Button label="Boşluk -" onClick={() => adjustParagraphSpacing(-6)} disabled={editorReadOnly} className="h-8 px-2" />
        <Button label="Girinti +" onClick={() => adjustParagraphIndent(12)} disabled={editorReadOnly} className="h-8 px-2" />
        <Button label="Girinti -" onClick={() => adjustParagraphIndent(-12)} disabled={editorReadOnly} className="h-8 px-2" />
      </div>
      <div className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] text-slate-600">
        Aktif bosluk: {paragraphSpacingValue}px · Girinti: {paragraphIndentValue}px
      </div>
      <div className="space-y-1 border-t border-slate-100 pt-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Numaralandırma Biçimi</p>
        <select
          className="h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700"
          value={activeOrderedListStyle}
          disabled={editorReadOnly}
          onChange={(event) => setOrderedListStyle(event.target.value as OrderedListStyleValue)}
        >
          <option value="decimal">1. 2. 3.</option>
          <option value="lower-alpha">a. b. c.</option>
          <option value="upper-alpha">A. B. C.</option>
          <option value="lower-roman">i. ii. iii.</option>
          <option value="upper-roman">I. II. III.</option>
        </select>
        <Button
          label={activeOrderedListLegalHierarchy ? "Hukuki 1.1 Aktif" : "Hukuki 1.1 Aç"}
          onClick={() => setOrderedListLegalHierarchy(!activeOrderedListLegalHierarchy)}
          active={activeOrderedListLegalHierarchy}
          disabled={editorReadOnly}
          className="h-8 w-full px-2"
        />
        <p className="text-[10px] text-slate-500">
          Seçili numaralı listeye uygulanır. Girinti ile çok seviyeli yapı kurabilirsiniz.
        </p>
      </div>
      <div className="space-y-1 border-t border-slate-100 pt-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Üst/Alt Bilgi</p>
        <input
          value={headerText}
          onChange={(event) => setHeaderText(event.target.value)}
          placeholder="Üst bilgi metni"
          className="h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700"
        />
        <input
          value={footerText}
          onChange={(event) => setFooterText(event.target.value)}
          placeholder="Alt bilgi metni"
          className="h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700"
        />
        <label className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] text-slate-700">
          <span>Sayfa numarası göster</span>
          <input
            type="checkbox"
            checked={showPageNumbers}
            onChange={(event) => setShowPageNumbers(event.target.checked)}
          />
        </label>
        <select
          value={pageOrientation}
          onChange={(event) =>
            setPageOrientation(
              normalizePageOrientation(event.target.value),
            )
          }
          className="h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700"
        >
          <option value="portrait">Yön: Dikey (Portrait)</option>
          <option value="landscape">Yön: Yatay (Landscape)</option>
        </select>
        <select
          value={pageMarginPreset}
          onChange={(event) =>
            setPageMarginPreset(
              normalizePageMarginPreset(event.target.value),
            )
          }
          className="h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700"
        >
          <option value="normal">Kenar Boşluğu: Normal</option>
          <option value="narrow">Kenar Boşluğu: Dar</option>
          <option value="wide">Kenar Boşluğu: Geniş</option>
        </select>
      </div>
    </div>
  );

  const viewMenuContent = (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <Button label="Düzenle" onClick={() => setMode("edit")} active={mode === "edit"} className="h-8 px-2" />
        <Button label="Önizle" onClick={() => setMode("preview")} active={mode === "preview"} className="h-8 px-2" />
        <Button label={isFocusMode ? "Odak Kapat" : "Odak Aç"} onClick={() => setIsFocusMode((prev) => !prev)} className="h-8 px-2" />
        <Button label={isFullscreen ? "Tam Ekran Kapat" : "Tam Ekran"} onClick={() => setIsFullscreen((prev) => !prev)} className="h-8 px-2" />
      </div>
      <div className="space-y-2 border-t border-slate-100 pt-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Yakınlaştırma</p>
        <div className="flex items-center gap-2">
          <Button label="-" onClick={() => setZoomSafe(zoomLevel - 10)} className="h-8 w-10 px-0" />
          <span className="inline-flex h-8 min-w-[64px] items-center justify-center rounded-md border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-700">
            {zoomLabel}
          </span>
          <Button label="+" onClick={() => setZoomSafe(zoomLevel + 10)} className="h-8 w-10 px-0" />
          <Button label="100%" onClick={() => setZoomSafe(100)} className="h-8 px-2" />
        </div>
      </div>
    </div>
  );

  const referencesMenuContent = (
    <div className="space-y-2">
      <Button label="Yorum Ekle" onClick={createCommentFromSelection} disabled={editorReadOnly} className="h-8 w-full px-2" />
      <Button label="Not Ekle" onClick={createDocumentNoteFromPrompt} disabled={editorReadOnly} className="h-8 w-full px-2" />
      <Button label="Yer İşareti Ekle" onClick={createDocumentBookmarkFromSelection} disabled={editorReadOnly} className="h-8 w-full px-2" />
      <Button label="Çapraz Referans Ekle" onClick={insertCrossReferenceFromPrompt} disabled={editorReadOnly} className="h-8 w-full px-2" />
      <Button label="Dipnot Ekle" onClick={insertFootnoteFromPrompt} disabled={editorReadOnly} className="h-8 w-full px-2" />
      <Button label="Açıklama Ekle" onClick={() => insertLegalBlock("explanations")} disabled={editorReadOnly} className="h-8 w-full px-2" />
      <Button label="Hukuki Nedenler" onClick={() => insertLegalBlock("legal_reasons")} disabled={editorReadOnly} className="h-8 w-full px-2" />
      <Button label="Deliller" onClick={() => insertLegalBlock("evidence")} disabled={editorReadOnly} className="h-8 w-full px-2" />
      <p className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] text-slate-600">
        Başvurular menüsü dipnot, bookmark ve hukuki referans bloklarını hızlı ekler.
      </p>
      {renderShortcutHints("Başvurular Kısayolları", referencesShortcutHints)}
    </div>
  );

  const outlineMenuContent = (
    <div className="space-y-2">
      <Button
        label="İçindekiler Ekle"
        onClick={insertTableOfContents}
        disabled={editorReadOnly}
        className="h-8 w-full px-2"
      />
      <Button
        label="İçindekiler Yenile"
        onClick={refreshTableOfContents}
        disabled={editorReadOnly}
        className="h-8 w-full px-2"
      />
      {outlineItems.length === 0 ? (
        <p className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-[11px] text-slate-600">
          Başlık bulunamadı. İçindekiler için H1/H2/H3 kullanın.
        </p>
      ) : (
        <div className="max-h-[260px] space-y-1 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-1.5">
          {outlineItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => focusOutlineItem(item)}
              className="flex w-full items-center justify-between rounded-md border border-slate-200 bg-white px-2 py-1 text-left text-[11px] text-slate-700 hover:bg-slate-100"
            >
              <span className="truncate" style={{ paddingLeft: `${Math.max(0, item.level - 1) * 10}px` }}>
                {item.text}
              </span>
              <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px]">H{item.level}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
  const showInlinePageMeta = mode !== "preview" || !apiAvailable;

  const canvas = (
    <div
      className={cn(
        "relative z-0 mx-auto w-full max-w-[900px] rounded-[20px] border border-slate-200/80 bg-white shadow-[0_18px_40px_rgba(15,23,42,0.08)]",
        isFocusMode ? "max-w-[820px] border-slate-200 shadow-[0_20px_42px_rgba(15,23,42,0.12)]" : "",
      )}
    >
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2 text-[11px] font-medium text-slate-500 md:px-10">
        <span>{mode === "preview" ? "Önizleme modu" : "Taslak modu"}</span>
        <span>
          Sözcük: {wordCount} · Zoom: {zoomLabel}
        </span>
      </div>
      <div className="px-4 py-6 md:px-10 md:py-8">
        <div style={{ zoom: zoomLevel / 100 }}>
          {showInlinePageMeta && headerText ? (
            <div className="mb-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600">
              Üst Bilgi: {headerText}
            </div>
          ) : null}
          {mode === "preview" ? (
            previewLoading ? (
              <p className="text-sm text-slate-600">Önizleme yükleniyor...</p>
            ) : (
              <iframe
                title="preview"
                className="min-h-[940px] w-full border-0"
                sandbox=""
                referrerPolicy="no-referrer"
                srcDoc={previewHtml || ""}
              />
            )
          ) : (
            <div
              onContextMenu={handleEditorContextMenu}
              className="rounded-lg"
            >
              <EditorContent editor={editor} />
            </div>
          )}
          {showInlinePageMeta && (footerText || showPageNumbers) ? (
            <div className="mt-3 flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600">
              <span>{footerText ? `Alt Bilgi: ${footerText}` : "Alt Bilgi: -"}</span>
              {showPageNumbers ? <span>Sayfa 1</span> : null}
            </div>
          ) : null}
          {showInlinePageMeta &&
          (pageOrientation !== "portrait" || pageMarginPreset !== "normal") ? (
            <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-600">
              Sayfa Düzeni:{" "}
              {pageOrientation === "landscape" ? "Yatay" : "Dikey"} · Kenar
              Boşluğu:{" "}
              {pageMarginPreset === "narrow"
                ? "Dar"
                : pageMarginPreset === "wide"
                  ? "Geniş"
                  : "Normal"}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );

  const closeFindBar = () => {
    setFindQuery("");
    setFindMatches([]);
    setActiveFindMatch(-1);
    setFindInSelection(false);
    setFindSelectionWindow(null);
    setFindIncludeNotes(false);
    setIsFindBarOpen(false);
    // Bulunan söz seçili kalır, yazmaya oradan devam edilir.
    editor?.view.focus();
  };

  const findBar = isFindBarOpen ? (
          <div
            className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50/90 p-2"
            onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              event.stopPropagation();
              closeFindBar();
            }}
          >
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={findInputRef}
                value={findQuery}
                onChange={(event) => {
                  setFindQuery(event.target.value);
                  setActiveFindMatch(-1);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    goToFindDelta(event.shiftKey ? -1 : 1);
                  }
                }}
                placeholder="Belgede bul..."
                className="h-9 min-w-[220px] flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-700 outline-none focus:border-slate-500"
              />
              <input
                ref={replaceInputRef}
                value={replaceQuery}
                onChange={(event) => {
                  setReplaceQuery(event.target.value);
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  if (event.shiftKey) {
                    replaceAllFindMatches();
                    return;
                  }
                  replaceCurrentFindMatch();
                }}
                placeholder="Değiştir..."
                className="h-9 min-w-[180px] flex-1 rounded-lg border border-slate-300 bg-white px-3 text-xs text-slate-700 outline-none focus:border-slate-500"
              />
              <label className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={findCaseSensitive}
                  onChange={(event) => {
                    setFindCaseSensitive(event.target.checked);
                    setActiveFindMatch(-1);
                  }}
                />
                Harf duyarlı
              </label>
              <label className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={findWholeWord}
                  onChange={(event) => {
                    setFindWholeWord(event.target.checked);
                    setActiveFindMatch(-1);
                  }}
                />
                Tam kelime
              </label>
              <label className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={findInSelection}
                  onChange={(event) => {
                    toggleFindScopeSelection(event.target.checked);
                  }}
                />
                Seçimde
              </label>
              {simple ? null : (
                <label className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={findIncludeNotes}
                    onChange={(event) => {
                      setFindIncludeNotes(event.target.checked);
                    }}
                  />
                  Notlarda
                </label>
              )}
              <span className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-slate-600">{findProgressLabel}</span>
              {findIncludeNotes ? (
                <span className="rounded-full bg-white px-2.5 py-1 text-xs font-medium text-slate-600">
                  Not: {findMatchedNotes.length}
                </span>
              ) : null}
              <button
                type="button"
                className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100"
                onClick={() => goToFindDelta(-1)}
                disabled={!findMatches.length}
              >
                Önceki
              </button>
              <button
                type="button"
                className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100"
                onClick={() => goToFindDelta(1)}
                disabled={!findMatches.length}
              >
                Sonraki
              </button>
              <button
                type="button"
                className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100"
                onClick={replaceCurrentFindMatch}
                disabled={!findMatches.length || editorReadOnly}
              >
                Değiştir
              </button>
              <button
                type="button"
                className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100"
                onClick={replaceAllFindMatches}
                disabled={!findMatches.length || editorReadOnly}
              >
                Tümünü Değiştir
              </button>
              <button
                type="button"
                className="inline-flex h-9 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-100"
                onClick={closeFindBar}
              >
                Kapat
              </button>
            </div>
            {findIncludeNotes && findQuery.trim() ? (
              <div className="mt-2 rounded-lg border border-slate-200 bg-white p-2">
                <div className="mb-1.5 flex items-center justify-between">
                  <p className="text-[11px] font-semibold text-slate-700">Not Sonuçları</p>
                  <p className="text-[10px] text-slate-500">{findMatchedNotes.length} eşleşme</p>
                </div>
                {findMatchedNotes.length === 0 ? (
                  <p className="text-[11px] text-slate-500">Notlarda eşleşen sonuç yok.</p>
                ) : (
                  <div className="max-h-36 space-y-1 overflow-auto">
                    {findMatchedNotes.map((note) => (
                      <button
                        key={`find-note-${note.id}`}
                        type="button"
                        onClick={() => openFindMatchedNote(note)}
                        className="w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1.5 text-left hover:bg-slate-100"
                      >
                        <p className="truncate text-[11px] font-semibold text-slate-700">
                          {note.scope === "TEAM" ? "Ekip" : "Özel"} · {formatDate(note.createdAt)}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-600">{note.body}</p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        ) : null;

  const toolbar = (
    <div
      className="sticky top-0 border-b border-slate-200/70 bg-white/90 backdrop-blur"
      style={{ zIndex: 210 }}
    >
      <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-2 px-2 py-2 md:px-6">
        <div
          ref={desktopToolbarScrollRef}
          className="relative hidden min-w-0 flex-1 items-center gap-2 overflow-x-auto rounded-xl border border-slate-200 bg-white p-2 md:flex"
        >
          <Button
            label={<Undo2 size={15} aria-hidden />}
            title="Son işlemi geri al"
            ariaLabel="Geri al"
            onClick={() => editor?.chain().focus().undo().run()}
            disabled={editorReadOnly || !canUndo}
            className="h-8 w-8 px-0"
          />
          <Button
            label={<Redo2 size={15} aria-hidden />}
            title="Geri alınan işlemi yinele"
            ariaLabel="Yinele"
            onClick={() => editor?.chain().focus().redo().run()}
            disabled={editorReadOnly || !canRedo}
            className="h-8 w-8 px-0"
          />
          <span className="h-5 w-px bg-slate-200" />
          <span className="shrink-0 whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Biçim</span>

          <div data-toolbar-menu className="relative">
            {renderToolbarMenuTrigger("typography")}
            {openToolbarMenu === "typography" ? (
              typeof document !== "undefined"
                ? createPortal(
                    <div data-toolbar-floating className={toolbarMenuPanelClass} style={{ ...toolbarMenuPanelStyle, zIndex: 9999 }}>
                      <div className="space-y-2">
                        <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-2">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Hukuki Presetler</p>
                          <div className="space-y-1.5">
                            {LEGAL_STYLE_PRESETS.map((preset) => (
                              <button
                                key={`preset-desktop-${preset.id}`}
                                type="button"
                                onClick={() => applyLegalStylePreset(preset.id)}
                                disabled={editorReadOnly}
                                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-left hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-55"
                              >
                                <p className="text-[11px] font-semibold text-slate-800">{preset.label}</p>
                                <p className="text-[10px] text-slate-500">{preset.description}</p>
                              </button>
                            ))}
                          </div>
                        </div>
                        <select
                          className="h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700"
                          defaultValue="'Times New Roman',serif"
                          disabled={editorReadOnly}
                          onChange={(event) => editor?.chain().focus().setFontFamily(event.target.value).run()}
                        >
                          <option value="'Times New Roman',serif">Times New Roman</option>
                          <option value="Arial,Helvetica,sans-serif">Arial</option>
                          <option value="Calibri,'Segoe UI',sans-serif">Calibri</option>
                          <option value="Georgia,serif">Georgia</option>
                        </select>
                        <select
                          className="h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700"
                          defaultValue="16px"
                          disabled={editorReadOnly}
                          onChange={(event) => editor?.chain().focus().setMark("textStyle", { fontSize: event.target.value }).run()}
                        >
                          <option value="10px">10px</option>
                          <option value="11px">11px</option>
                          <option value="12px">12px</option>
                          <option value="14px">14px</option>
                          <option value="16px">16px</option>
                          <option value="18px">18px</option>
                          <option value="20px">20px</option>
                          <option value="24px">24px</option>
                        </select>
                        <select
                          className="h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700"
                          defaultValue="paragraph"
                          disabled={editorReadOnly}
                          onChange={(event) => {
                            const value = event.target.value;
                            if (!editor) return;
                            if (value === "paragraph") {
                              editor.chain().focus().setParagraph().run();
                              return;
                            }
                            editor.chain().focus().toggleHeading({ level: Number.parseInt(value, 10) as 1 | 2 | 3 | 4 | 5 | 6 }).run();
                          }}
                        >
                          <option value="paragraph">H/Paragraf</option>
                          <option value="1">H1</option>
                          <option value="2">H2</option>
                          <option value="3">H3</option>
                        </select>
                        <div className="grid grid-cols-4 gap-2">
                          <Button label={<Bold size={16} aria-hidden />} ariaLabel="Kalın" title="Kalın" onClick={() => editor?.chain().focus().toggleBold().run()} active={Boolean(editor?.isActive("bold"))} disabled={editorReadOnly} className="h-8 px-2" />
                          <Button label={<Italic size={16} aria-hidden />} ariaLabel="İtalik" title="İtalik" onClick={() => editor?.chain().focus().toggleItalic().run()} active={Boolean(editor?.isActive("italic"))} disabled={editorReadOnly} className="h-8 px-2" />
                          <Button label={<UnderlineIcon size={16} aria-hidden />} ariaLabel="Altı çizili" title="Altı çizili" onClick={() => editor?.chain().focus().toggleUnderline().run()} active={Boolean(editor?.isActive("underline"))} disabled={editorReadOnly} className="h-8 px-2" />
                          <Button label="Kod" onClick={() => editor?.chain().focus().toggleCode().run()} active={Boolean(editor?.isActive("code"))} disabled={editorReadOnly} className="h-8 px-2" />
                        </div>
                        <div className="grid grid-cols-4 gap-2">
                          <Button label="Sola" onClick={() => editor?.chain().focus().setTextAlign("left").run()} active={Boolean(editor?.isActive({ textAlign: "left" }))} disabled={editorReadOnly} className="h-8 px-1.5" />
                          <Button label="Ortala" onClick={() => editor?.chain().focus().setTextAlign("center").run()} active={Boolean(editor?.isActive({ textAlign: "center" }))} disabled={editorReadOnly} className="h-8 px-1.5" />
                          <Button label="Sağa" onClick={() => editor?.chain().focus().setTextAlign("right").run()} active={Boolean(editor?.isActive({ textAlign: "right" }))} disabled={editorReadOnly} className="h-8 px-1.5" />
                          <Button label="Yasla" onClick={() => editor?.chain().focus().setTextAlign("justify").run()} active={Boolean(editor?.isActive({ textAlign: "justify" }))} disabled={editorReadOnly} className="h-8 px-1.5" />
                        </div>
                        <div className="grid grid-cols-4 gap-2">
                          <Button label="Liste" onClick={() => editor?.chain().focus().toggleBulletList().run()} active={Boolean(editor?.isActive("bulletList"))} disabled={editorReadOnly} className="h-8 px-2" />
                          <Button label="Numaralı" onClick={() => editor?.chain().focus().toggleOrderedList().run()} active={Boolean(editor?.isActive("orderedList"))} disabled={editorReadOnly} className="h-8 px-2" />
                          <Button label="Kod Blok" onClick={() => editor?.chain().focus().toggleCodeBlock().run()} active={Boolean(editor?.isActive("codeBlock"))} disabled={editorReadOnly} className="h-8 px-2" />
                          <Button label="Alıntı" onClick={() => editor?.chain().focus().toggleBlockquote().run()} active={Boolean(editor?.isActive("blockquote"))} disabled={editorReadOnly} className="h-8 px-2" />
                        </div>
                        <div className="grid grid-cols-4 gap-2">
                          <Button label={<Strikethrough size={16} aria-hidden />} ariaLabel="Üstü çizili" title="Üstü çizili" onClick={() => editor?.chain().focus().toggleStrike().run()} active={Boolean(editor?.isActive("strike"))} disabled={editorReadOnly} className="h-8 px-2" />
                          <Button label="Sub" onClick={() => editor?.chain().focus().toggleSubscript().run()} active={Boolean(editor?.isActive("subscript"))} disabled={editorReadOnly} className="h-8 px-2" />
                          <Button label="Sup" onClick={() => editor?.chain().focus().toggleSuperscript().run()} active={Boolean(editor?.isActive("superscript"))} disabled={editorReadOnly} className="h-8 px-2" />
                          <Button label="Task" onClick={() => editor?.chain().focus().toggleTaskList().run()} active={Boolean(editor?.isActive("taskList"))} disabled={editorReadOnly} className="h-8 px-2" />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <Button label="Girinti +" onClick={indentListItem} disabled={editorReadOnly} className="h-8 px-2" />
                          <Button label="Girinti -" onClick={outdentListItem} disabled={editorReadOnly} className="h-8 px-2" />
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <Button label="Link Ekle" onClick={setLinkFromPrompt} disabled={editorReadOnly} className="h-8 px-2" />
                          <Button label="Link Sil" onClick={() => editor?.chain().focus().unsetLink().run()} disabled={editorReadOnly} className="h-8 px-2" />
                          <Button label="Temizle" onClick={() => editor?.chain().focus().clearNodes().unsetAllMarks().run()} disabled={editorReadOnly} className="h-8 px-2" />
                        </div>
                        {renderShortcutHints("Klavye Kısayolları", typographyShortcutHints)}
                        {renderShortcutHints("Düzenleme Kısayolları", editingShortcutHints)}
                      </div>
                    </div>,
                    document.body,
                  )
                : null
            ) : null}
          </div>

          <div data-toolbar-menu className="relative">
            {renderToolbarMenuTrigger("color")}
            {openToolbarMenu === "color" ? (
              typeof document !== "undefined"
                ? createPortal(
                    <div data-toolbar-floating className={toolbarMenuPanelClass} style={{ ...toolbarMenuPanelStyle, zIndex: 9999 }}>
                      {colorMenuContent}
                    </div>,
                    document.body,
                  )
                : null
            ) : null}
          </div>

          <div data-toolbar-menu className="relative">
            {renderToolbarMenuTrigger("table")}
            {openToolbarMenu === "table" ? (
              typeof document !== "undefined"
                ? createPortal(
                    <div data-toolbar-floating className={toolbarMenuPanelClass} style={{ ...toolbarMenuPanelStyle, zIndex: 9999 }}>
                      {tableMenuContent}
                    </div>,
                    document.body,
                  )
                : null
            ) : null}
          </div>

          <span className="h-5 w-px bg-slate-200" />
          <span className="shrink-0 whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Belge</span>

          <div data-toolbar-menu className="relative">
            {renderToolbarMenuTrigger("insert")}
            {openToolbarMenu === "insert" ? (
              typeof document !== "undefined"
                ? createPortal(
                    <div data-toolbar-floating className={toolbarMenuPanelClass} style={{ ...toolbarMenuPanelStyle, zIndex: 9999 }}>
                      <div className="grid grid-cols-1 gap-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">İçerik Ekle</p>
                        <Button label="Görsel URL" onClick={() => { const src = window.prompt("Görsel URL", "https://"); if (src) editor?.chain().focus().setImage({ src }).run(); }} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label="Görsel Yükle" onClick={() => imageInputRef.current?.click()} disabled={editorReadOnly} className="h-8 px-2" />
                        <div className="grid grid-cols-2 gap-2">
                          <Button label="Görsel Sola" onClick={() => setImageAlignment("left")} active={editor?.isActive("image") && activeImageAlign === "left"} disabled={editorReadOnly} className="h-8 px-2" />
                          <Button label="Görsel Ortala" onClick={() => setImageAlignment("center")} active={editor?.isActive("image") && activeImageAlign === "center"} disabled={editorReadOnly} className="h-8 px-2" />
                          <Button label="Görsel Sağa" onClick={() => setImageAlignment("right")} active={editor?.isActive("image") && activeImageAlign === "right"} disabled={editorReadOnly} className="h-8 px-2" />
                          <Button label="Görsel Açıklama" onClick={insertImageCaptionFromPrompt} disabled={editorReadOnly} className="h-8 px-2" />
                        </div>
                        <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5">
                          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                            Görsel Boyutu (%{activeImageWidth})
                          </p>
                          <div className="grid grid-cols-4 gap-2">
                            <Button label="%50" onClick={() => setImageWidthPercent(50)} disabled={editorReadOnly} className="h-8 px-2" />
                            <Button label="%75" onClick={() => setImageWidthPercent(75)} disabled={editorReadOnly} className="h-8 px-2" />
                            <Button label="%90" onClick={() => setImageWidthPercent(90)} disabled={editorReadOnly} className="h-8 px-2" />
                            <Button label="%100" onClick={() => setImageWidthPercent(100)} disabled={editorReadOnly} className="h-8 px-2" />
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <Button label="Daralt" onClick={() => adjustImageWidthPercent(-10)} disabled={editorReadOnly} className="h-8 px-2" />
                            <Button label="Genişlet" onClick={() => adjustImageWidthPercent(10)} disabled={editorReadOnly} className="h-8 px-2" />
                            <Button label="Özel %" onClick={setImageWidthFromPrompt} disabled={editorReadOnly} className="h-8 px-2" />
                          </div>
                        </div>
                        <Button label="Sayfa Sonu" onClick={insertPageBreak} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label="Oto Sayfala" onClick={autoFormatPages} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label="Ayırıcı" onClick={() => editor?.chain().focus().setHorizontalRule().run()} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label="UDF İndir" onClick={downloadUdf} className="h-8 px-2" />
                        <Button label="UDF yükle" onClick={() => udfInputRef.current?.click()} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label="DOCX yükle" onClick={() => docxInputRef.current?.click()} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label="UDF iç kopyala" onClick={() => { void copyInternalUdf(); }} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label="UYAP uyumlu kopyala" onClick={() => { void copyForUyap(); }} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label="Word" onClick={exportWordLocal} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label="Lexge Kaydet" onClick={saveLexgeLocal} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label={isFullscreen ? "Küçült" : "Tam Ekran"} onClick={() => setIsFullscreen((v) => !v)} className="h-8 px-2" />
                        {renderShortcutHints("Ekle Kısayolları", insertShortcutHints)}
                      </div>
                    </div>,
                    document.body,
                  )
                : null
            ) : null}
          </div>

          <div data-toolbar-menu className="relative">
            {renderToolbarMenuTrigger("layout")}
            {openToolbarMenu === "layout" ? (
              typeof document !== "undefined"
                ? createPortal(
                    <div data-toolbar-floating className={toolbarMenuPanelClass} style={{ ...toolbarMenuPanelStyle, zIndex: 9999 }}>
                      {layoutMenuContent}
                    </div>,
                    document.body,
                  )
                : null
            ) : null}
          </div>

          <div data-toolbar-menu className="relative">
            {renderToolbarMenuTrigger("view")}
            {openToolbarMenu === "view" ? (
              typeof document !== "undefined"
                ? createPortal(
                    <div data-toolbar-floating className={toolbarMenuPanelClass} style={{ ...toolbarMenuPanelStyle, zIndex: 9999 }}>
                      {viewMenuContent}
                    </div>,
                    document.body,
                  )
                : null
            ) : null}
          </div>

          <span className="h-5 w-px bg-slate-200" />
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500">Referans</span>

          <div data-toolbar-menu className="relative">
            {renderToolbarMenuTrigger("references")}
            {openToolbarMenu === "references" ? (
              typeof document !== "undefined"
                ? createPortal(
                    <div data-toolbar-floating className={toolbarMenuPanelClass} style={{ ...toolbarMenuPanelStyle, zIndex: 9999 }}>
                      {referencesMenuContent}
                    </div>,
                    document.body,
                  )
                : null
            ) : null}
          </div>

          <div data-toolbar-menu className="relative">
            {renderToolbarMenuTrigger("outline")}
            {openToolbarMenu === "outline" ? (
              typeof document !== "undefined"
                ? createPortal(
                    <div data-toolbar-floating className={toolbarMenuPanelClass} style={{ ...toolbarMenuPanelStyle, zIndex: 9999 }}>
                      {outlineMenuContent}
                    </div>,
                    document.body,
                  )
                : null
            ) : null}
          </div>

          <Button
            label={isFindBarOpen ? "Bulmayı kapat" : "Bul"}
            onClick={() => {
              setIsFindBarOpen((prev) => {
                const next = !prev;
                if (next) window.setTimeout(() => findInputRef.current?.focus(), 0);
                return next;
              });
            }}
            active={isFindBarOpen}
            title="Belgede bul ve değiştir panelini aç"
            className="h-8 px-2.5"
          />
          <Button label={isFocusMode ? "Odak Çık" : "Odak"} title="Dikkat dağıtıcı panelleri azalt" onClick={() => setIsFocusMode((prev) => !prev)} active={isFocusMode} className="h-8 px-2.5" />
          {desktopToolbarScrollHint.canScrollLeft ? (
            <div className="pointer-events-none absolute inset-y-2 left-0 flex items-center pl-1.5">
              {renderScrollHintBadge("left")}
            </div>
          ) : null}
          {desktopToolbarScrollHint.canScrollRight ? (
            <div className="pointer-events-none absolute inset-y-2 right-0 flex items-center pr-1">
              {renderScrollHintBadge("right")}
            </div>
          ) : null}
        </div>

        <div
          ref={mobileToolbarScrollRef}
          className="relative w-full overflow-x-auto rounded-xl border border-slate-200 bg-white p-2 md:hidden"
        >
          <div className="flex min-w-max items-center gap-2">
            <Button
              label={<Undo2 size={16} aria-hidden />}
              title="Son işlemi geri al"
              ariaLabel="Geri al"
              onClick={() => editor?.chain().focus().undo().run()}
              disabled={editorReadOnly || !canUndo}
              className="h-9 w-9 px-0"
            />
            <Button
              label={<Redo2 size={16} aria-hidden />}
              title="Geri alınan işlemi yinele"
              ariaLabel="Yinele"
              onClick={() => editor?.chain().focus().redo().run()}
              disabled={editorReadOnly || !canRedo}
              className="h-9 w-9 px-0"
            />
            <Button label="Stiller" onClick={() => setOpenToolbarMenu((prev) => (prev === "typography" ? null : "typography"))} active={openToolbarMenu === "typography"} className="h-9 px-3" />
            <Button label="Renk" onClick={() => setOpenToolbarMenu((prev) => (prev === "color" ? null : "color"))} active={openToolbarMenu === "color"} className="h-9 px-3" />
            <Button label="Tablo" onClick={() => setOpenToolbarMenu((prev) => (prev === "table" ? null : "table"))} active={openToolbarMenu === "table"} className="h-9 px-3" />
            <Button label="Ekle" onClick={() => setOpenToolbarMenu((prev) => (prev === "insert" ? null : "insert"))} active={openToolbarMenu === "insert"} className="h-9 px-3" />
            <Button label="Düzen" onClick={() => setOpenToolbarMenu((prev) => (prev === "layout" ? null : "layout"))} active={openToolbarMenu === "layout"} className="h-9 px-3" />
            <Button label="Görünüm" onClick={() => setOpenToolbarMenu((prev) => (prev === "view" ? null : "view"))} active={openToolbarMenu === "view"} className="h-9 px-3" />
            <Button label="Başvurular" onClick={() => setOpenToolbarMenu((prev) => (prev === "references" ? null : "references"))} active={openToolbarMenu === "references"} className="h-9 px-3" />
            <Button label="İçindekiler" onClick={() => setOpenToolbarMenu((prev) => (prev === "outline" ? null : "outline"))} active={openToolbarMenu === "outline"} className="h-9 px-3" />
            <Button label="Bul" title="Belgede bul ve değiştir panelini aç" onClick={() => { setIsFindBarOpen(true); window.setTimeout(() => findInputRef.current?.focus(), 0); }} active={isFindBarOpen} className="h-9 px-3" />
          </div>
          {mobileToolbarScrollHint.canScrollLeft ? (
            <div className="pointer-events-none absolute inset-y-2 left-0 flex items-center pl-1.5">
              {renderScrollHintBadge("left")}
            </div>
          ) : null}
          {mobileToolbarScrollHint.canScrollRight ? (
            <div className="pointer-events-none absolute inset-y-2 right-0 flex items-center pr-1">
              {renderScrollHintBadge("right")}
            </div>
          ) : null}
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 md:ml-auto md:w-auto md:flex-nowrap">
          <div className="inline-flex h-9 shrink-0 overflow-hidden rounded-lg border border-slate-300 bg-white md:h-8">
            <button
              type="button"
              className={cn(
                "px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-inset",
                mode === "edit" ? "bg-white text-slate-900" : "text-slate-600 hover:bg-white/70",
              )}
              onClick={() => setMode("edit")}
              disabled={!canEnterEdit}
            >
              Düzenle
            </button>
            <button
              type="button"
              className={cn(
                "px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-inset",
                mode === "preview" ? "bg-white text-slate-900" : "text-slate-600 hover:bg-white/70",
              )}
              onClick={() => setMode("preview")}
            >
              Önizleme
            </button>
          </div>
          <Button
            label={saveState === "saving" ? "Kaydediliyor" : "Kaydet"}
            onClick={() => { void saveCurrentDocument(); }}
            disabled={editorReadOnly || saveState === "saving"}
            variant="secondary"
            className="h-9 flex-1 px-2 md:h-8 md:flex-none md:px-2.5"
          />
          <Button
            label={creatingShareLink ? "Paylaşılıyor" : "Paylaş"}
            onClick={() => { void createShareLink(); }}
            disabled={creatingShareLink}
            variant="primary"
            className="h-9 flex-1 px-2 md:h-8 md:flex-none md:px-2.5"
          />
          <div data-export-menu className="relative flex-1 md:flex-none">
            <Button
              label={requestingExportFormat ? `${requestingExportFormat.toUpperCase()} Hazırlanıyor` : "Dışa aktar"}
              onClick={() => {
                setIsExportMenuOpen((prev) => !prev);
              }}
              disabled={Boolean(requestingExportFormat)}
              variant="secondary"
              className="h-9 w-full px-2 md:h-8 md:w-auto md:px-2.5"
            />
            {isExportMenuOpen ? (
              typeof document !== "undefined"
                ? createPortal(
                    <div data-export-floating className="fixed right-3 top-20 w-44 rounded-xl border border-slate-200 bg-white p-1.5 shadow-[0_12px_30px_rgba(15,23,42,0.16)]" style={{ zIndex: 9999, top: 80, right: 12 }}>
                      <button
                        type="button"
                        className={cn(
                          "flex h-8 w-full items-center rounded-md px-3 text-xs font-medium text-slate-700 hover:bg-slate-100",
                          requestingExportFormat ? "cursor-not-allowed opacity-55" : "",
                        )}
                        disabled={Boolean(requestingExportFormat)}
                        onClick={() => {
                          setIsExportMenuOpen(false);
                          downloadUdf();
                        }}
                      >
                        UDF İndir
                      </button>
                      <button
                        type="button"
                        className={cn(
                          "flex h-8 w-full items-center rounded-md px-3 text-xs font-medium text-slate-700 hover:bg-slate-100",
                          requestingExportFormat ? "cursor-not-allowed opacity-55" : "",
                        )}
                        disabled={Boolean(requestingExportFormat)}
                        onClick={() => {
                          setIsExportMenuOpen(false);
                          void requestExport("pdf");
                        }}
                      >
                        {requestingExportFormat === "pdf" ? "PDF Hazırlanıyor" : "PDF"}
                      </button>
                      <button
                        type="button"
                        className={cn(
                          "flex h-8 w-full items-center rounded-md px-3 text-xs font-medium text-slate-700 hover:bg-slate-100",
                          requestingExportFormat ? "cursor-not-allowed opacity-55" : "",
                        )}
                        disabled={Boolean(requestingExportFormat)}
                        onClick={() => {
                          setIsExportMenuOpen(false);
                          void requestExport("docx");
                        }}
                      >
                        {requestingExportFormat === "docx" ? "DOCX Hazırlanıyor" : "DOCX"}
                      </button>
                    </div>,
                    document.body,
                  )
                : null
            ) : null}
          </div>
        </div>

        {newLink ? (
          <div className="mt-2 flex w-full flex-wrap items-center gap-2 rounded-lg border border-blue-200 bg-blue-50/60 p-2">
            <input
              readOnly
              value={newLink}
              className="h-9 min-w-[220px] flex-1 rounded-md border border-blue-200 bg-white px-2 text-xs text-slate-700"
            />
            <button
              type="button"
              className="inline-flex h-9 items-center justify-center rounded-md border border-blue-300 bg-white px-3 text-xs font-semibold text-blue-700 hover:bg-blue-50"
              onClick={() => {
                void copyShareLink();
              }}
            >
              Kopyala
            </button>
            <a
              href={newLink}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center justify-center rounded-md border border-blue-300 bg-white px-3 text-xs font-semibold text-blue-700 hover:bg-blue-50"
            >
              Aç
            </a>
          </div>
        ) : null}

        {openToolbarMenu ? (
          typeof document !== "undefined"
            ? createPortal(
                <div
                  data-toolbar-floating
                  className="fixed right-3 top-24 max-h-[70vh] w-[min(92vw,340px)] overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 shadow-[0_12px_28px_rgba(15,23,42,0.2)] md:hidden"
                  style={{ zIndex: 9999, top: 96, right: 12 }}
                >
                  {openToolbarMenu === "typography" ? (
                    <div className="space-y-2">
                      <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-2">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Hukuki Presetler</p>
                        <div className="space-y-1.5">
                          {LEGAL_STYLE_PRESETS.map((preset) => (
                            <button
                              key={`preset-mobile-${preset.id}`}
                              type="button"
                              onClick={() => applyLegalStylePreset(preset.id)}
                              disabled={editorReadOnly}
                              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-left hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-55"
                            >
                              <p className="text-[11px] font-semibold text-slate-800">{preset.label}</p>
                              <p className="text-[10px] text-slate-500">{preset.description}</p>
                            </button>
                          ))}
                        </div>
                      </div>
                      <select
                        className="h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700"
                        defaultValue="'Times New Roman',serif"
                        disabled={editorReadOnly}
                        onChange={(event) => editor?.chain().focus().setFontFamily(event.target.value).run()}
                      >
                        <option value="'Times New Roman',serif">Times New Roman</option>
                        <option value="Arial,Helvetica,sans-serif">Arial</option>
                        <option value="Calibri,'Segoe UI',sans-serif">Calibri</option>
                        <option value="Georgia,serif">Georgia</option>
                        <option value="Tahoma,Geneva,sans-serif">Tahoma</option>
                      </select>
                      <select
                        className="h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700"
                        defaultValue="16px"
                        disabled={editorReadOnly}
                        onChange={(event) => editor?.chain().focus().setMark("textStyle", { fontSize: event.target.value }).run()}
                      >
                        <option value="10px">10px</option>
                        <option value="11px">11px</option>
                        <option value="12px">12px</option>
                        <option value="14px">14px</option>
                        <option value="16px">16px</option>
                        <option value="18px">18px</option>
                        <option value="20px">20px</option>
                        <option value="24px">24px</option>
                      </select>
                      <select
                        className="h-8 w-full rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700"
                        defaultValue="paragraph"
                        disabled={editorReadOnly}
                        onChange={(event) => {
                          const value = event.target.value;
                          if (!editor) return;
                          if (value === "paragraph") {
                            editor.chain().focus().setParagraph().run();
                            return;
                          }
                          editor.chain().focus().toggleHeading({ level: Number.parseInt(value, 10) as 1 | 2 | 3 | 4 | 5 | 6 }).run();
                        }}
                      >
                        <option value="paragraph">H/Paragraf</option>
                        <option value="1">H1</option>
                        <option value="2">H2</option>
                        <option value="3">H3</option>
                      </select>
                      <div className="grid grid-cols-3 gap-2">
                        <Button label={<Bold size={16} aria-hidden />} ariaLabel="Kalın" title="Kalın" onClick={() => editor?.chain().focus().toggleBold().run()} active={Boolean(editor?.isActive("bold"))} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label={<Italic size={16} aria-hidden />} ariaLabel="İtalik" title="İtalik" onClick={() => editor?.chain().focus().toggleItalic().run()} active={Boolean(editor?.isActive("italic"))} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label={<UnderlineIcon size={16} aria-hidden />} ariaLabel="Altı çizili" title="Altı çizili" onClick={() => editor?.chain().focus().toggleUnderline().run()} active={Boolean(editor?.isActive("underline"))} disabled={editorReadOnly} className="h-8 px-2" />
                      </div>
                      <div className="grid grid-cols-4 gap-2">
                        <Button label="Kod" onClick={() => editor?.chain().focus().toggleCode().run()} active={Boolean(editor?.isActive("code"))} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label="Kod Blok" onClick={() => editor?.chain().focus().toggleCodeBlock().run()} active={Boolean(editor?.isActive("codeBlock"))} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label="Alıntı" onClick={() => editor?.chain().focus().toggleBlockquote().run()} active={Boolean(editor?.isActive("blockquote"))} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label={<Strikethrough size={16} aria-hidden />} ariaLabel="Üstü çizili" title="Üstü çizili" onClick={() => editor?.chain().focus().toggleStrike().run()} active={Boolean(editor?.isActive("strike"))} disabled={editorReadOnly} className="h-8 px-2" />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Button label="Liste" onClick={() => editor?.chain().focus().toggleBulletList().run()} active={Boolean(editor?.isActive("bulletList"))} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label="Numaralı" onClick={() => editor?.chain().focus().toggleOrderedList().run()} active={Boolean(editor?.isActive("orderedList"))} disabled={editorReadOnly} className="h-8 px-2" />
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <Button label="Sub" onClick={() => editor?.chain().focus().toggleSubscript().run()} active={Boolean(editor?.isActive("subscript"))} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label="Sup" onClick={() => editor?.chain().focus().toggleSuperscript().run()} active={Boolean(editor?.isActive("superscript"))} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label="Task" onClick={() => editor?.chain().focus().toggleTaskList().run()} active={Boolean(editor?.isActive("taskList"))} disabled={editorReadOnly} className="h-8 px-2" />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Button label="Girinti +" onClick={indentListItem} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label="Girinti -" onClick={outdentListItem} disabled={editorReadOnly} className="h-8 px-2" />
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <Button label="Link Ekle" onClick={setLinkFromPrompt} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label="Link Sil" onClick={() => editor?.chain().focus().unsetLink().run()} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label="Temizle" onClick={() => editor?.chain().focus().clearNodes().unsetAllMarks().run()} disabled={editorReadOnly} className="h-8 px-2" />
                      </div>
                      {renderShortcutHints("Klavye Kısayolları", typographyShortcutHints)}
                      {renderShortcutHints("Düzenleme Kısayolları", editingShortcutHints)}
                    </div>
                  ) : null}
                  {openToolbarMenu === "color" ? (
                    colorMenuContent
                  ) : null}
                  {openToolbarMenu === "table" ? (
                    tableMenuContent
                  ) : null}
                  {openToolbarMenu === "insert" ? (
                    <div className="grid grid-cols-1 gap-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">İçerik Ekle</p>
                      <Button label="Görsel URL" onClick={() => { const src = window.prompt("Görsel URL", "https://"); if (src) editor?.chain().focus().setImage({ src }).run(); }} disabled={editorReadOnly} className="h-8 px-2" />
                      <Button label="Görsel Yükle" onClick={() => imageInputRef.current?.click()} disabled={editorReadOnly} className="h-8 px-2" />
                      <div className="grid grid-cols-2 gap-2">
                        <Button label="Görsel Sola" onClick={() => setImageAlignment("left")} active={Boolean(editor?.isActive("image") && activeImageAlign === "left")} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label="Görsel Ortala" onClick={() => setImageAlignment("center")} active={Boolean(editor?.isActive("image") && activeImageAlign === "center")} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label="Görsel Sağa" onClick={() => setImageAlignment("right")} active={Boolean(editor?.isActive("image") && activeImageAlign === "right")} disabled={editorReadOnly} className="h-8 px-2" />
                        <Button label="Görsel Açıklama" onClick={insertImageCaptionFromPrompt} disabled={editorReadOnly} className="h-8 px-2" />
                      </div>
                      <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                          Görsel Boyutu (%{activeImageWidth})
                        </p>
                        <div className="grid grid-cols-4 gap-2">
                          <Button label="%50" onClick={() => setImageWidthPercent(50)} disabled={editorReadOnly} className="h-8 px-2" />
                          <Button label="%75" onClick={() => setImageWidthPercent(75)} disabled={editorReadOnly} className="h-8 px-2" />
                          <Button label="%90" onClick={() => setImageWidthPercent(90)} disabled={editorReadOnly} className="h-8 px-2" />
                          <Button label="%100" onClick={() => setImageWidthPercent(100)} disabled={editorReadOnly} className="h-8 px-2" />
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <Button label="Daralt" onClick={() => adjustImageWidthPercent(-10)} disabled={editorReadOnly} className="h-8 px-2" />
                          <Button label="Genişlet" onClick={() => adjustImageWidthPercent(10)} disabled={editorReadOnly} className="h-8 px-2" />
                          <Button label="Özel %" onClick={setImageWidthFromPrompt} disabled={editorReadOnly} className="h-8 px-2" />
                        </div>
                      </div>
                      <Button label="Sayfa Sonu" onClick={insertPageBreak} disabled={editorReadOnly} className="h-8 px-2" />
                      <Button label="Oto Sayfala" onClick={autoFormatPages} disabled={editorReadOnly} className="h-8 px-2" />
                      <Button label="Ayırıcı" onClick={() => editor?.chain().focus().setHorizontalRule().run()} disabled={editorReadOnly} className="h-8 px-2" />
                      <Button label="UDF İndir" onClick={downloadUdf} className="h-8 px-2" />
                      <Button label="UDF yükle" onClick={() => udfInputRef.current?.click()} disabled={editorReadOnly} className="h-8 px-2" />
                      <Button label="DOCX yükle" onClick={() => docxInputRef.current?.click()} disabled={editorReadOnly} className="h-8 px-2" />
                      <Button label="UDF iç kopyala" onClick={() => { void copyInternalUdf(); }} disabled={editorReadOnly} className="h-8 px-2" />
                      <Button label="UYAP uyumlu kopyala" onClick={() => { void copyForUyap(); }} disabled={editorReadOnly} className="h-8 px-2" />
                      <Button label="Word" onClick={exportWordLocal} disabled={editorReadOnly} className="h-8 px-2" />
                      <Button label="Lexge Kaydet" onClick={saveLexgeLocal} disabled={editorReadOnly} className="h-8 px-2" />
                      {renderShortcutHints("Ekle Kısayolları", insertShortcutHints)}
                    </div>
                  ) : null}
                  {openToolbarMenu === "layout" ? (
                    layoutMenuContent
                  ) : null}
                  {openToolbarMenu === "view" ? (
                    viewMenuContent
                  ) : null}
                  {openToolbarMenu === "references" ? (
                    referencesMenuContent
                  ) : null}
                  {openToolbarMenu === "outline" ? (
                    outlineMenuContent
                  ) : null}
                </div>,
                document.body,
              )
            : null
        ) : null}

        <div className="w-full rounded-xl border border-slate-200 bg-white p-2">
          <div className="relative">
            <div ref={inspectorTabsScrollRef} className="overflow-x-auto pb-1">
              <div className="flex min-w-max items-center gap-1.5">
                {(
                  [
                    ["workflow", "İş akışı"],
                    ["versions", "Versiyonlar"],
                    ["exports", "Dışa aktar"],
                    ["shares", "Paylaşım"],
                    ["library", "Kütüphane"],
                    ["collab", "İşbirliği"],
                    ["comments", "Yorumlar"],
                    ["bookmarks", "Yer imi"],
                    ["notes", "Notlar"],
                    ["suggestions", "Öneriler"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveInspectorTab(id)}
                    className={cn(
                      "rounded-md border px-2.5 py-1 text-[11px] font-semibold transition",
                      activeInspectorTab === id
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {inspectorTabsScrollHint.canScrollLeft ? (
              <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-1.5">
                {renderScrollHintBadge("left")}
              </div>
            ) : null}
            {inspectorTabsScrollHint.canScrollRight ? (
              <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-1">
                {renderScrollHintBadge("right")}
              </div>
            ) : null}
          </div>

          {activeInspectorTab === "workflow" ? (
            <div className="mt-2 grid gap-2 md:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-lg border border-slate-200 bg-white p-2">
                <p className="text-[11px] font-semibold text-slate-600">Durum</p>
                <div className="mt-1 flex items-center gap-2">
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                    {statusText[status]}
                  </span>
                  <select
                    value={status}
                    onChange={(event) => {
                      void updateDocumentStatus(event.target.value as DocStatus);
                    }}
                    className="h-7 rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-700"
                    disabled={!canEnterEdit}
                  >
                    {[status, ...statusOptions].map((item) => (
                      <option key={item} value={item}>
                        {statusText[item]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-2">
                <p className="text-[11px] font-semibold text-slate-600">Kayıt Durumu</p>
                <div className="mt-1 flex items-center gap-2">
                  <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", saveStateClass)}>
                    {saveStateLabel}
                  </span>
                  <Button
                    label="Kaydet"
                    onClick={() => {
                      void saveCurrentDocument();
                    }}
                    disabled={editorReadOnly}
                    className="h-7 px-2"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-2">
                <p className="text-[11px] font-semibold text-slate-600">Belge İşlemi</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  <Button
                    label="Kesinleştir"
                    onClick={() => {
                      void finalizeDocument();
                    }}
                    disabled={!canEnterEdit}
                    className="h-7 px-2"
                  />
                  <Button
                    label="Taslak kopyası"
                    onClick={() => {
                      void forkDraft();
                    }}
                    className="h-7 px-2"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 bg-white p-2">
                <p className="text-[11px] font-semibold text-slate-600">Öneri Modu</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <Button
                    label={suggestionMode ? "Öneri Açık" : "Öneri Kapalı"}
                    onClick={() => setSuggestionMode((prev) => !prev)}
                    className="h-7 px-2"
                    active={suggestionMode}
                  />
                  <Button
                    label="Seçimi Öneriye Çevir"
                    onClick={createSuggestion}
                    disabled={!suggestionMode}
                    className="h-7 px-2"
                  />
                </div>
                <p className="mt-1 text-[10px] text-slate-500">
                  Başlık sayısı: {outlineItems.length}
                </p>
              </div>
            </div>
          ) : null}

          {activeInspectorTab === "versions" ? (
            <div className="mt-2 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold text-slate-600">
                  Son Sürümler ({versions.length})
                </p>
                <Button
                  label="Yenile"
                  onClick={() => {
                    void refreshVersions();
                  }}
                  className="h-7 px-2"
                />
              </div>
              <div className="max-h-40 space-y-1 overflow-auto rounded-lg border border-slate-200 bg-white p-1.5">
                {versions.length === 0 ? (
                  <p className="px-1 py-1 text-[11px] text-slate-500">Sürüm kaydı bulunamadı.</p>
                ) : (
                  versions.map((version) => (
                    <div key={version.id} className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-2 py-1">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-slate-700">
                          v{version.versionNumber}
                          {version.isFinalSnapshot ? " (Final Snapshot)" : ""}
                        </p>
                        <p className="truncate text-[10px] text-slate-500">
                          {formatDate(version.createdAt)} · {version.snapshotHash.slice(0, 10)}
                        </p>
                      </div>
                      <Button
                        label={restoringVersionId === version.id ? "Yükleniyor" : "Geri Yükle"}
                        onClick={() => {
                          void restoreVersion(version);
                        }}
                        disabled={
                          restoringVersionId !== null ||
                          status === "FINAL" ||
                          status === "ARCHIVED"
                        }
                        className="h-7 px-2"
                      />
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : null}

          {activeInspectorTab === "exports" ? (
            <div className="mt-2 space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  label={requestingExportFormat === "pdf" ? "PDF Hazırlanıyor" : "PDF İstek"}
                  onClick={() => {
                    void requestExport("pdf");
                  }}
                  disabled={Boolean(requestingExportFormat)}
                  className="h-7 px-2"
                />
                <Button
                  label={requestingExportFormat === "docx" ? "DOCX Hazırlanıyor" : "DOCX İstek"}
                  onClick={() => {
                    void requestExport("docx");
                  }}
                  disabled={Boolean(requestingExportFormat)}
                  className="h-7 px-2"
                />
                <Button
                  label="Liste Yenile"
                  onClick={() => {
                    void refreshExports();
                  }}
                  className="h-7 px-2"
                />
              </div>
              <div className="max-h-40 space-y-1 overflow-auto rounded-lg border border-slate-200 bg-white p-1.5">
                {exports.length === 0 ? (
                  <p className="px-1 py-1 text-[11px] text-slate-500">Dışa aktarma kaydı bulunamadı.</p>
                ) : (
                  exports.map((item) => (
                    <div key={item.id} className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-2 py-1">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-slate-700">
                          {item.format} · {item.status}
                        </p>
                        <p className="truncate text-[10px] text-slate-500">
                          {formatDate(item.createdAt)}{item.completedAt ? ` -> ${formatDate(item.completedAt)}` : ""}
                        </p>
                      </div>
                      <Button
                        label={
                          downloadingExportId === item.id
                            ? "Hazırlanıyor"
                            : "COMPLETED" === item.status
                              ? "Indir"
                              : "Bekle"
                        }
                        onClick={() => {
                          void downloadExport(item.id);
                        }}
                        disabled={item.status !== "COMPLETED" || downloadingExportId !== null}
                        className="h-7 px-2"
                      />
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : null}

          {activeInspectorTab === "shares" ? (
            <div className="mt-2 space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <select
                  value={permission}
                  onChange={(event) => setPermission(event.target.value as SharePermission)}
                  className="h-7 rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-700"
                >
                  <option value="VIEW">VIEW</option>
                  <option value="COMMENT">COMMENT</option>
                </select>
                <Button
                  label={creatingShareLink ? "Oluşturuluyor" : "Link Oluştur"}
                  onClick={() => {
                    void createShareLink();
                  }}
                  disabled={creatingShareLink}
                  className="h-7 px-2"
                />
                <Button
                  label="Liste Yenile"
                  onClick={() => {
                    void refreshLinks();
                  }}
                  className="h-7 px-2"
                />
              </div>
              <div className="max-h-40 space-y-1 overflow-auto rounded-lg border border-slate-200 bg-white p-1.5">
                {links.length === 0 ? (
                  <p className="px-1 py-1 text-[11px] text-slate-500">Paylaşım kaydı bulunamadı.</p>
                ) : (
                  links.map((item) => (
                    <div key={item.id} className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-2 py-1">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-slate-700">
                          {item.permission} · {item.revokedAt ? "REVOKED" : "ACTIVE"}
                        </p>
                        <p className="truncate text-[10px] text-slate-500">
                          Oluşma: {formatDate(item.createdAt)} · Son: {formatDate(item.lastAccessedAt)}
                        </p>
                      </div>
                      <Button
                        label={revokingShareId === item.id ? "Bekleyin" : "Revoke"}
                        onClick={() => {
                          void revokeShareLink(item.id);
                        }}
                        disabled={Boolean(item.revokedAt) || revokingShareId !== null}
                        className="h-7 px-2"
                      />
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : null}

          {activeInspectorTab === "library" ? (
            <div className="mt-2 grid gap-2 xl:grid-cols-4">
              <div className="rounded-lg border border-slate-200 bg-white p-1.5">
                <p className="px-1 text-[11px] font-semibold text-slate-600">Templates</p>
                <div className="mt-1 max-h-32 space-y-1 overflow-auto">
                  {templates.map((template) => (
                    <button
                      key={template.id}
                      type="button"
                      onClick={() => applyTemplate(template)}
                      className="block w-full rounded border border-slate-200 px-2 py-1 text-left text-[11px] text-slate-700 hover:bg-slate-100"
                    >
                      {template.name}
                    </button>
                  ))}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-1.5">
                <p className="px-1 text-[11px] font-semibold text-slate-600">Clauses</p>
                <div className="mt-1 max-h-32 space-y-1 overflow-auto">
                  {clauses.map((clause) => (
                    <button
                      key={clause.id}
                      type="button"
                      onClick={() => insertClause(clause)}
                      className="block w-full rounded border border-slate-200 px-2 py-1 text-left text-[11px] text-slate-700 hover:bg-slate-100"
                    >
                      {clause.title}
                    </button>
                  ))}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-1.5">
                <p className="px-1 text-[11px] font-semibold text-slate-600">Dinamik Alanlar</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {LOCAL_DYNAMIC_FIELDS.map((field) => (
                    <button
                      key={field.fieldKey}
                      type="button"
                      onClick={() => insertDynamicField(field)}
                      className="rounded border border-slate-200 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-100"
                    >
                      {field.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-1.5">
                <p className="px-1 text-[11px] font-semibold text-slate-600">Hukuki Bloklar</p>
                <div className="mt-1 max-h-32 space-y-1 overflow-auto">
                  {LEGAL_BLOCKS.map((block) => (
                    <button
                      key={block.id}
                      type="button"
                      onClick={() => insertLegalBlock(block.id)}
                      className="block w-full rounded border border-slate-200 px-2 py-1 text-left text-[11px] text-slate-700 hover:bg-slate-100"
                    >
                      {block.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          {activeInspectorTab === "collab" ? (
            <div className="mt-2 grid gap-2 md:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-white p-2">
                <p className="text-[11px] font-semibold text-slate-600">Canlı Kilit</p>
                {currentLock ? (
                  <p className="mt-1 text-[11px] text-slate-700">
                    Kilit sahibi: {currentLock.userId.slice(0, 10)}... · Bitis: {formatDate(currentLock.expiresAt)}
                  </p>
                ) : (
                  <p className="mt-1 text-[11px] text-slate-500">Aktif kilit yok.</p>
                )}
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-2">
                <p className="text-[11px] font-semibold text-slate-600">
                  Canlı Oturumlar ({activePeersCount})
                </p>
                <div className="mt-1 max-h-20 space-y-1 overflow-auto">
                  {peerSessions.length === 0 ? (
                    <p className="text-[11px] text-slate-500">Aynı dokümanda diğer aktif oturum görünmüyor.</p>
                  ) : (
                    peerSessions.map((peer) => (
                      <p key={peer.id} className="text-[11px] text-slate-700">
                        {peer.id.slice(0, 10)}... · {peer.mode} · {formatDate(new Date(peer.updatedAt).toISOString())}
                      </p>
                    ))
                  )}
                </div>
              </div>
            </div>
          ) : null}

          {activeInspectorTab === "comments" ? (
            <div className="mt-2 space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  label="Seçimden Yorum Ekle"
                  onClick={createCommentFromSelection}
                  disabled={editorReadOnly}
                  className="h-7 px-2"
                />
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                  Açık: {unresolvedCommentsCount}/{documentComments.length}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                  Çözüldü: {resolvedCommentsCount}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                  Görünen: {visibleCommentsCount}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setCommentFilter("ALL")}
                  className={cn(
                    "inline-flex h-6 items-center rounded-full border px-2.5 text-[10px] font-semibold transition",
                    commentFilter === "ALL"
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100",
                  )}
                >
                  Tümü
                </button>
                <button
                  type="button"
                  onClick={() => setCommentFilter("OPEN")}
                  className={cn(
                    "inline-flex h-6 items-center rounded-full border px-2.5 text-[10px] font-semibold transition",
                    commentFilter === "OPEN"
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100",
                  )}
                >
                  Açık
                </button>
                <button
                  type="button"
                  onClick={() => setCommentFilter("RESOLVED")}
                  className={cn(
                    "inline-flex h-6 items-center rounded-full border px-2.5 text-[10px] font-semibold transition",
                    commentFilter === "RESOLVED"
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100",
                  )}
                >
                  Çözüldü
                </button>
              </div>
              <div className="max-h-48 space-y-1 overflow-auto rounded-lg border border-slate-200 bg-white p-1.5">
                {documentComments.length === 0 ? (
                  <p className="px-1 py-1 text-[11px] text-slate-500">Henüz yorum yok.</p>
                ) : filteredDocumentComments.length === 0 ? (
                  <p className="px-1 py-1 text-[11px] text-slate-500">
                    Bu filtrede yorum bulunamadı.
                  </p>
                ) : (
                  filteredDocumentComments.map((comment) => (
                    <div key={comment.id} className="rounded-md border border-slate-200 bg-slate-50 p-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-[11px] font-semibold text-slate-700">
                          {comment.resolved ? "Çözüldü" : "Açık"} · {formatDate(comment.createdAt)}
                        </p>
                        <div className="flex items-center gap-1">
                          <Button
                            label={comment.resolved ? "Geri Ac" : "Çöz"}
                            onClick={() => toggleCommentResolved(comment.id)}
                            className="h-6 px-2"
                          />
                          <Button
                            label="Yanıtla"
                            onClick={() => addCommentReply(comment.id)}
                            className="h-6 px-2"
                          />
                          <Button
                            label="Sil"
                            onClick={() => removeComment(comment.id)}
                            className="h-6 px-2"
                          />
                        </div>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-700">{comment.body}</p>
                      {comment.replies.length ? (
                        <div className="mt-1.5 space-y-1 rounded border border-slate-200 bg-white p-1.5">
                          {comment.replies.map((reply) => (
                            <div key={reply.id} className="rounded border border-slate-200 bg-slate-50 px-2 py-1">
                              <p className="text-[10px] font-semibold text-slate-600">
                                Yanit · {formatDate(reply.createdAt)}
                              </p>
                              <p className="mt-0.5 text-[11px] text-slate-700">{reply.body}</p>
                            </div>
                          ))}
                        </div>
                      ) : null}
                      <p className="mt-1 rounded bg-white px-1.5 py-1 text-[10px] text-slate-600">
                        Seçim: {comment.selectedText}
                      </p>
                      <div className="mt-1 flex justify-end">
                        <Button
                          label="Seçime Git"
                          onClick={() => focusCommentSelection(comment)}
                          disabled={
                            typeof comment.from !== "number" ||
                            typeof comment.to !== "number"
                          }
                          className="h-6 px-2"
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : null}

          {activeInspectorTab === "bookmarks" ? (
            <div className="mt-2 space-y-2">
              <div className="rounded-lg border border-slate-200 bg-white p-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    label="Seçimden Yer İşareti Ekle"
                    onClick={createDocumentBookmarkFromSelection}
                    disabled={editorReadOnly}
                    className="h-7 px-2"
                  />
                  <Button
                    label="Çapraz Referans Ekle"
                    onClick={insertCrossReferenceFromPrompt}
                    disabled={editorReadOnly}
                    className="h-7 px-2"
                  />
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                    Bookmark: {canonicalBookmarks.length}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                    Referans: {canonicalBookmarkReferences.length}
                  </span>
                </div>
                <div className="mt-1.5 grid gap-1.5 md:grid-cols-2">
                  <input
                    value={bookmarkSearchQuery}
                    onChange={(event) => setBookmarkSearchQuery(event.target.value)}
                    placeholder="Bookmark ara..."
                    className="h-7 rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-700 outline-none focus:border-slate-500"
                  />
                  <p className="inline-flex h-7 items-center rounded border border-slate-300 bg-slate-50 px-2 text-[11px] text-slate-700">
                    Görünen: {visibleBookmarksCount}/{canonicalBookmarks.length}
                  </p>
                </div>
              </div>
              <div className="max-h-52 space-y-1 overflow-auto rounded-lg border border-slate-200 bg-white p-1.5">
                {canonicalBookmarks.length === 0 ? (
                  <p className="px-1 py-1 text-[11px] text-slate-500">Henüz yer işareti yok.</p>
                ) : filteredDocumentBookmarks.length === 0 ? (
                  <p className="px-1 py-1 text-[11px] text-slate-500">Aramaya uygun yer işareti bulunamadı.</p>
                ) : (
                  filteredDocumentBookmarks.map((bookmark) => {
                    const refCount = canonicalBookmarkReferences.filter(
                      (item) => item.bookmarkId === bookmark.id,
                    ).length;
                    return (
                      <div key={bookmark.id} className="rounded-md border border-slate-200 bg-slate-50 p-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-[11px] font-semibold text-slate-700">
                            {bookmark.name}
                          </p>
                          <div className="flex items-center gap-1">
                            <Button
                              label="Seçime Git"
                              onClick={() => focusDocumentBookmark(bookmark)}
                              disabled={
                                typeof bookmark.from !== "number" ||
                                typeof bookmark.to !== "number"
                              }
                              className="h-6 px-2"
                            />
                            <Button
                              label="Sil"
                              onClick={() => removeDocumentBookmark(bookmark.id)}
                              className="h-6 px-2"
                            />
                          </div>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-600">{bookmark.selectedText}</p>
                        <p className="mt-1 text-[10px] text-slate-500">
                          {formatDate(bookmark.createdAt)} · Referans: {refCount}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ) : null}

          {activeInspectorTab === "notes" ? (
            <div className="mt-2 space-y-2">
              <div className="rounded-lg border border-slate-200 bg-white p-2">
                <p className="text-[11px] font-semibold text-slate-600">Belge Notu Ekle</p>
                <textarea
                  value={noteDraft}
                  onChange={(event) => setNoteDraft(event.target.value)}
                  placeholder="Kısa notunuzu yazın..."
                  className="mt-1 h-20 w-full resize-none rounded border border-slate-300 bg-white px-2 py-1.5 text-[11px] text-slate-700 outline-none focus:border-slate-500"
                />
                <div className="mt-1.5 grid gap-1.5 md:grid-cols-3">
                  <input
                    value={noteTagsDraft}
                    onChange={(event) => setNoteTagsDraft(event.target.value)}
                    placeholder="Etiketler: dava, acil"
                    className="h-7 rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-700 outline-none focus:border-slate-500"
                  />
                  <select
                    value={noteScope}
                    onChange={(event) => setNoteScope(event.target.value as DocumentNoteScope)}
                    className="h-7 rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-700 outline-none focus:border-slate-500"
                  >
                    <option value="PRIVATE">Özel Not</option>
                    <option value="TEAM">Ekip Notu</option>
                  </select>
                  <label className="inline-flex h-7 items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2 text-[11px] text-slate-700">
                    <input
                      type="checkbox"
                      checked={noteAttachSelection}
                      onChange={(event) => setNoteAttachSelection(event.target.checked)}
                    />
                    Seçime bağla
                  </label>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <Button
                    label="Not Ekle"
                    onClick={createDocumentNote}
                    disabled={editorReadOnly}
                    className="h-7 px-2"
                  />
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                    Sabit: {pinnedNotesCount}/{documentNotes.length}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                    Ekip: {teamNotesCount}
                  </span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Hızlı Filtre:</p>
                  <button
                    type="button"
                    onClick={() => applyNoteQuickFilter("all")}
                    className={cn(
                      "inline-flex h-6 items-center rounded-full border px-2.5 text-[10px] font-semibold transition",
                      noteSearchScope === "ALL" && !noteSearchPinnedOnly && !noteSearchQuery.trim()
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100",
                    )}
                  >
                    Tüm
                  </button>
                  <button
                    type="button"
                    onClick={() => applyNoteQuickFilter("team")}
                    className={cn(
                      "inline-flex h-6 items-center rounded-full border px-2.5 text-[10px] font-semibold transition",
                      noteSearchScope === "TEAM" && !noteSearchPinnedOnly && !noteSearchQuery.trim()
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100",
                    )}
                  >
                    Ekip
                  </button>
                  <button
                    type="button"
                    onClick={() => applyNoteQuickFilter("pinned")}
                    className={cn(
                      "inline-flex h-6 items-center rounded-full border px-2.5 text-[10px] font-semibold transition",
                      noteSearchPinnedOnly && noteSearchScope === "ALL" && !noteSearchQuery.trim()
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100",
                    )}
                  >
                    Sabit
                  </button>
                  {noteQuickTags.map((tag) => (
                    <button
                      key={`note-quick-tag-${tag}`}
                      type="button"
                      onClick={() => applyNoteQuickFilter("tag", tag)}
                      className={cn(
                        "inline-flex h-6 items-center rounded-full border px-2.5 text-[10px] font-semibold transition",
                        noteSearchScope === "ALL" && !noteSearchPinnedOnly && noteSearchQuery.trim().toLocaleLowerCase("tr") === tag
                          ? "border-slate-900 bg-slate-900 text-white"
                          : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100",
                      )}
                    >
                      #{tag}
                    </button>
                  ))}
                </div>
                <div className="mt-1.5 grid gap-1.5 md:grid-cols-3">
                  <input
                    value={noteSearchQuery}
                    onChange={(event) => setNoteSearchQuery(event.target.value)}
                    placeholder="Notlarda ara..."
                    className="h-7 rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-700 outline-none focus:border-slate-500"
                  />
                  <select
                    value={noteSearchScope}
                    onChange={(event) => setNoteSearchScope(event.target.value as "ALL" | DocumentNoteScope)}
                    className="h-7 rounded border border-slate-300 bg-white px-2 text-[11px] text-slate-700 outline-none focus:border-slate-500"
                  >
                    <option value="ALL">Tüm Notlar</option>
                    <option value="PRIVATE">Sadece Özel</option>
                    <option value="TEAM">Sadece Ekip</option>
                  </select>
                  <label className="inline-flex h-7 items-center gap-1 rounded border border-slate-300 bg-slate-50 px-2 text-[11px] text-slate-700">
                    <input
                      type="checkbox"
                      checked={noteSearchPinnedOnly}
                      onChange={(event) => setNoteSearchPinnedOnly(event.target.checked)}
                    />
                    Sadece Sabit
                  </label>
                </div>
                <p className="mt-1 text-[10px] text-slate-500">
                  Görünen not: {visibleNotesCount}/{documentNotes.length}
                </p>
              </div>
              <div className="max-h-56 space-y-1 overflow-auto rounded-lg border border-slate-200 bg-white p-1.5">
                {visibleNotesCount === 0 ? (
                  <p className="px-1 py-1 text-[11px] text-slate-500">
                    {documentNotes.length === 0
                      ? "Henüz belge notu yok."
                      : "Filtreye uygun not bulunamadı."}
                  </p>
                ) : (
                  filteredDocumentNotes.map((note) => (
                    <div key={note.id} className="rounded-md border border-slate-200 bg-slate-50 p-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-[11px] font-semibold text-slate-700">
                          {note.scope === "TEAM" ? "Ekip" : "Özel"} · {formatDate(note.createdAt)}
                        </p>
                        <div className="flex items-center gap-1">
                          <Button
                            label={note.pinned ? "Sabitlemeyi Kaldır" : "Sabitle"}
                            onClick={() => toggleDocumentNotePinned(note.id)}
                            className="h-6 px-2"
                          />
                          <Button
                            label="Sil"
                            onClick={() => removeDocumentNote(note.id)}
                            className="h-6 px-2"
                          />
                        </div>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-700">{note.body}</p>
                      {note.tags.length ? (
                        <p className="mt-1 text-[10px] text-slate-500">Etiketler: {note.tags.join(", ")}</p>
                      ) : null}
                      {note.selectedText ? (
                        <p className="mt-1 rounded bg-white px-1.5 py-1 text-[10px] text-slate-600">
                          Seçim: {note.selectedText}
                        </p>
                      ) : null}
                      <div className="mt-1 flex justify-end">
                        <Button
                          label="Seçime Git"
                          onClick={() => focusDocumentNoteSelection(note)}
                          disabled={
                            typeof note.from !== "number" ||
                            typeof note.to !== "number"
                          }
                          className="h-6 px-2"
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : null}

          {activeInspectorTab === "suggestions" ? (
            <div className="mt-2 space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  label={suggestionMode ? "Öneri Modu Açık" : "Öneri Modu Kapalı"}
                  onClick={() => setSuggestionMode((prev) => !prev)}
                  active={suggestionMode}
                  className="h-7 px-2"
                />
                <Button
                  label="Seçimi Öneriye Çevir"
                  onClick={createSuggestion}
                  disabled={!suggestionMode}
                  className="h-7 px-2"
                />
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                  Açık: {openSuggestionsCount}/{suggestions.length}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                  Kabul: {acceptedSuggestionsCount}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                  Red: {rejectedSuggestionsCount}
                </span>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                  Görünen: {visibleSuggestionsCount}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setSuggestionFilter("ALL")}
                  className={cn(
                    "inline-flex h-6 items-center rounded-full border px-2.5 text-[10px] font-semibold transition",
                    suggestionFilter === "ALL"
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100",
                  )}
                >
                  Tümü
                </button>
                <button
                  type="button"
                  onClick={() => setSuggestionFilter("OPEN")}
                  className={cn(
                    "inline-flex h-6 items-center rounded-full border px-2.5 text-[10px] font-semibold transition",
                    suggestionFilter === "OPEN"
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100",
                  )}
                >
                  Açık
                </button>
                <button
                  type="button"
                  onClick={() => setSuggestionFilter("ACCEPTED")}
                  className={cn(
                    "inline-flex h-6 items-center rounded-full border px-2.5 text-[10px] font-semibold transition",
                    suggestionFilter === "ACCEPTED"
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100",
                  )}
                >
                  Kabul
                </button>
                <button
                  type="button"
                  onClick={() => setSuggestionFilter("REJECTED")}
                  className={cn(
                    "inline-flex h-6 items-center rounded-full border px-2.5 text-[10px] font-semibold transition",
                    suggestionFilter === "REJECTED"
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100",
                  )}
                >
                  Red
                </button>
              </div>
              <div className="max-h-40 space-y-1 overflow-auto rounded-lg border border-slate-200 bg-white p-1.5">
                {suggestions.length === 0 ? (
                  <p className="px-1 py-1 text-[11px] text-slate-500">Henüz öneriniz yok.</p>
                ) : filteredSuggestions.length === 0 ? (
                  <p className="px-1 py-1 text-[11px] text-slate-500">Bu filtrede revizyon yok.</p>
                ) : (
                  filteredSuggestions.map((item) => (
                    <div key={item.id} className="rounded-md border border-slate-200 bg-slate-50 p-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[10px] font-semibold text-slate-600">
                          {item.status === "OPEN"
                            ? "Açık"
                            : item.status === "ACCEPTED"
                              ? "Kabul Edildi"
                              : "Reddedildi"}{" "}
                          · {item.source === "AI" ? "AI" : "Manuel"}
                        </p>
                        {item.status === "OPEN" ? (
                          <div className="flex items-center gap-1">
                            <Button
                              label="Kabul Et"
                              onClick={() => acceptSuggestion(item.id)}
                              disabled={editorReadOnly}
                              className="h-6 px-2"
                            />
                            <Button
                              label="Reddet"
                              onClick={() => rejectSuggestion(item.id)}
                              className="h-6 px-2"
                            />
                          </div>
                        ) : null}
                      </div>
                      <p className="text-[11px] font-semibold text-slate-700">Seçili Metin</p>
                      <p className="mt-0.5 text-[11px] text-slate-600">{item.selectedText}</p>
                      <p className="mt-1 text-[11px] font-semibold text-slate-700">Öneri</p>
                      <p className="mt-0.5 text-[11px] text-slate-600">{item.proposedText}</p>
                      {item.note ? <p className="mt-1 text-[10px] text-slate-500">Not: {item.note}</p> : null}
                      <p className="mt-1 text-[10px] text-slate-500">
                        {formatDate(item.createdAt)}
                        {item.resolvedAt ? ` · Sonuç: ${formatDate(item.resolvedAt)}` : ""}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          ) : null}
        </div>

        <div className="hidden items-center gap-2 md:flex">
          {wordGoal > 0 ? (
            <span className="inline-flex min-w-[110px] items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
              Hedef: %{wordGoalProgress}
            </span>
          ) : null}
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">Sözcük: {wordCount}</span>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">Okuma: {readingMinutes}dk</span>
        </div>

        {findBar}

        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            void insertImageFiles(Array.from(event.target.files ?? []));
            event.currentTarget.value = "";
          }}
        />
        <input
          ref={udfInputRef}
          type="file"
          accept=".udf,application/zip,application/x-marinantex-udf"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) {
              void importUdf(file);
            }
            event.currentTarget.value = "";
          }}
        />
        <input
          ref={docxInputRef}
          type="file"
          accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) {
              void importDocx(file);
            }
            event.currentTarget.value = "";
          }}
        />
      </div>
    </div>
  );

  const embeddedContainerClass = isFullscreen
    ? "fixed inset-0 z-[120] space-y-4 overflow-y-auto bg-white p-5"
    : "space-y-4";

  const fullContainerClass = cn(
    isFullscreen
      ? "fixed inset-0 z-[120] flex w-full flex-col overflow-hidden xl:flex-row"
      : "flex h-screen w-full flex-col overflow-hidden xl:flex-row",
    "bg-white",
  );

  const mentionPreviewCard = mentionPreview ? (
    <div
      data-mention-preview
      className="fixed z-[132] w-[360px] rounded-2xl border border-slate-300 bg-white p-3 shadow-[0_18px_46px_rgba(15,23,42,0.24)]"
      style={{ top: mentionPreview.top, left: mentionPreview.left, zIndex: 132 }}
    >
      <p className="text-sm font-semibold text-slate-900">{mentionPreview.label}</p>
      <p className="mt-1 line-clamp-5 text-xs leading-5 text-slate-600">{mentionPreview.text || "Kanun metni bulunamadı."}</p>
      <button
        type="button"
        className="mt-3 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-100"
        onMouseDown={(event) => {
          event.preventDefault();
          insertMentionText();
        }}
      >
        Metne Ekle
      </button>
    </div>
  ) : null;

  const imageResizeHandleCard =
    imageResizeHandle && !editorReadOnly ? (
      <button
        type="button"
        data-image-resize-handle
        onMouseDown={startImageResizeDrag}
        className={cn(
          "fixed z-[134] inline-flex h-4 w-4 items-center justify-center rounded-full border border-slate-700 bg-slate-900 text-[10px] text-white shadow-[0_6px_16px_rgba(15,23,42,0.25)]",
          imageResizeActive ? "cursor-grabbing" : "cursor-se-resize",
        )}
        style={{
          top: imageResizeHandle.top,
          left: imageResizeHandle.left,
          zIndex: 134,
        }}
        title="Görsel boyutlandır"
        aria-label="Görsel boyutlandır"
      >
        ◢
      </button>
    ) : null;

  const slashMenuCard = slashMenu ? (
    <div
      data-slash-menu
      className="fixed z-[131] w-[360px] rounded-xl border border-slate-300 bg-white p-1 shadow-[0_18px_46px_rgba(15,23,42,0.24)]"
      style={{ top: slashMenu.top, left: slashMenu.left, zIndex: 131 }}
    >
      {slashMenu.items.map((item, index) => (
        <button
          key={`slash-${item.id}`}
          type="button"
          className={cn(
            "block w-full rounded-lg px-2 py-2 text-left transition",
            slashMenu.selected === index ? "bg-slate-900 text-slate-100" : "text-slate-700 hover:bg-slate-100",
          )}
          onMouseDown={(event) => {
            event.preventDefault();
            executeSlashCommand({
              editor,
              commandId: item.id,
              range: { from: slashMenu.from, to: slashMenu.to },
              openImagePicker: () => imageInputRef.current?.click(),
              openFindReplace: () => {
                setIsFindBarOpen(true);
                window.setTimeout(() => findInputRef.current?.focus(), 0);
              },
              addCommentFromSelection: createCommentFromSelection,
              addNoteFromPrompt: createDocumentNoteFromPrompt,
              addBookmarkFromSelection: createDocumentBookmarkFromSelection,
              addCrossReference: insertCrossReferenceFromPrompt,
              setMessage,
            });
            updateSlashMenu(null);
          }}
        >
          <p className="text-xs font-semibold">{item.label}</p>
          <p className={cn("mt-0.5 text-[11px]", slashMenu.selected === index ? "text-slate-300" : "text-slate-500")}>
            {item.description}
          </p>
        </button>
      ))}
    </div>
  ) : null;

  const contextMenuCard =
    contextMenuState && typeof document !== "undefined"
      ? createPortal(
          <div
            data-editor-context-menu
            className="fixed z-[145] w-[260px] rounded-xl border border-slate-200 bg-white p-2 shadow-[0_14px_34px_rgba(15,23,42,0.22)]"
            style={{
              top: contextMenuState.y + 6,
              left: contextMenuState.x + 6,
              zIndex: 145,
            }}
          >
            <p className="px-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">AI Yazım</p>
            <p className="mt-1 line-clamp-3 rounded-md bg-slate-50 px-2 py-1 text-[11px] text-slate-600">
              {contextMenuState.selectedText}
            </p>
            <div className="mt-2 grid grid-cols-1 gap-1">
              <button
                type="button"
                onClick={() => {
                  void runContextAiRewrite("enhance");
                }}
                disabled={aiRewriteLoading}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Sparkles size={13} aria-hidden />
                Metni Güçlendir
              </button>
              <button
                type="button"
                onClick={() => {
                  void runContextAiRewrite("summarize");
                }}
                disabled={aiRewriteLoading}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-slate-300 bg-white px-2 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <WandSparkles size={13} aria-hidden />
                Metni Özetle
              </button>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => {
                  void runContextAiRewrite("tone_serious");
                }}
                disabled={aiRewriteLoading}
                className="inline-flex h-8 items-center justify-center rounded-md border border-slate-300 bg-white px-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Ciddi
              </button>
              <button
                type="button"
                onClick={() => {
                  void runContextAiRewrite("tone_polite");
                }}
                disabled={aiRewriteLoading}
                className="inline-flex h-8 items-center justify-center rounded-md border border-slate-300 bg-white px-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Nazik
              </button>
              <button
                type="button"
                onClick={() => {
                  void runContextAiRewrite("tone_angry");
                }}
                disabled={aiRewriteLoading}
                className="inline-flex h-8 items-center justify-center rounded-md border border-slate-300 bg-white px-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Öfkeli
              </button>
            </div>
          </div>,
          document.body,
        )
      : null;

  const aiRewriteCard = layout === "full" && (aiRewriteLoading || aiRewriteResult) ? (
    <div className="fixed right-3 top-[94px] z-[126] hidden w-[340px] xl:block">
      <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-[0_14px_34px_rgba(15,23,42,0.18)]">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold text-slate-800">AI Yazım Kutusu (Gemini 3.0 Flash)</p>
          {aiRewriteLoading ? (
            <Loader2 size={14} className="animate-spin text-slate-500" aria-hidden />
          ) : null}
        </div>
        {aiRewriteResult ? (
          <>
            <p className="mt-1 text-[11px] text-slate-500">{aiRewriteResult.actionLabel}</p>
            <div className="mt-2 rounded-md border border-slate-200 bg-slate-50 p-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">Seçilen Metin</p>
              <p className="mt-1 line-clamp-3 text-[11px] text-slate-600">{aiRewriteResult.selectedText}</p>
            </div>
            <textarea
              readOnly
              value={aiRewriteResult.outputText}
              className="mt-2 h-36 w-full resize-none rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700"
            />
            <div className="mt-2 flex items-center gap-1.5">
              <Button
                label="Kopyala"
                onClick={() => {
                  void copyAiRewriteResult();
                }}
                className="h-8 px-2"
              />
              <Button
                label="Revizyona Ekle"
                onClick={saveAiRewriteAsSuggestion}
                disabled={editorReadOnly}
                className="h-8 px-2"
              />
              <Button
                label="Belgeye Uygula"
                onClick={applyAiRewriteResult}
                disabled={editorReadOnly}
                className="h-8 px-2"
              />
            </div>
          </>
        ) : (
          <p className="mt-2 text-[11px] text-slate-500">Sağ tık menüsünden bir AI işlemi seçin.</p>
        )}
      </div>
    </div>
  ) : null;

  if (simple) {
    const addImage = () => imageInputRef.current?.click();
    // UDF'de tablo hücresine sayfa sonu yazılamaz.
    const addPageBreak = () => {
      if (editor?.isActive("table")) setMessage("Tablonun içinden yeni sayfaya geçilemez. İmleci tablonun dışına alın.");
      else insertPageBreak();
    };
    const openFind = () => {
      setIsFindBarOpen(true);
      window.setTimeout(() => findInputRef.current?.focus(), 0);
    };
    return (
      <div className="flex h-full min-h-0 flex-col">
        {renderSimpleHeader?.({
          editor,
          readOnly: editorReadOnly,
          insertTable: () => editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
          insertImage: addImage,
          insertImageFiles,
          insertPageBreak: addPageBreak,
          find: openFind,
          orientation: pageOrientation,
          setOrientation: setPageOrientation,
          margin: pageMarginPreset,
          setMargin: (value) => {
            setPageMarginPreset(value);
            setPageMargins(undefined);
          },
          margins: pageMarginsPt({ page: simplePage, source: pageSource }),
          customMargins: Boolean(pageMargins),
          setMargins: setPageMargins,
          setLetterhead: (value) => {
            setHeaderText(value.headerText);
            setFooterText(value.footerText);
            setShowPageNumbers(value.showPageNumbers);
          },
          zoom: simpleZoom,
          setZoom: setSimpleZoom,
          showRuler,
          setShowRuler,
          showOutline,
          setShowOutline,
        })}
        <SimpleToolbar
          editor={editor}
          readOnly={editorReadOnly}
          colors={QUICK_COLORS}
          blockAttrs={activeBlockAttrs}
          listStyle={activeOrderedListStyle}
          findOpen={isFindBarOpen}
          findBar={findBar}
          actions={toolbarActions}
          zoom={simpleZoom}
          zoomSteps={ZOOM_STEPS}
          onZoom={setSimpleZoom}
          onParagraph={onParagraphSettings}
          onListStyle={(value) => setOrderedListStyle(value as OrderedListStyleValue)}
          onIndent={(direction) => {
            if (!editor?.isActive("listItem")) {
              const left = parseCssPixel(activeBlockAttrs.marginLeft, 0);
              // İlk satırı dışarıda duran paragraf sayfanın solundan taşmaz.
              const least = Math.max(0, -parseCssPixel(activeBlockAttrs.textIndent, 0));
              const next = clampNumber(left + direction * 24, least, 480);
              if (editor) formatBlocks(editor, { marginLeft: next ? `${next}px` : null });
            } else if (direction > 0) indentListItem();
            else outdentListItem();
          }}
          onImage={addImage}
          onPageBreak={addPageBreak}
          onFind={() => (isFindBarOpen ? closeFindBar() : openFind())}
        />
        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          multiple
          aria-label="Eklenecek görsel"
          className="hidden"
          onChange={(event) => {
            void insertImageFiles(Array.from(event.target.files ?? []));
            event.currentTarget.value = "";
          }}
        />
        {notices}
        {editor ? <BubbleMenu editor={editor} tippyOptions={SIMPLE_BUBBLE_OPTIONS} className="flex gap-1 rounded-lg border border-slate-300 bg-white p-1 shadow-[0_10px_28px_rgba(15,23,42,0.16)]">{selectionActions}<Button label={<Bold size={16} aria-hidden />} ariaLabel="Seçimi kalın yap" title="Kalın" onClick={() => toggleBold(editor)} active={isBold(editor)} /><Button label={<Italic size={16} aria-hidden />} ariaLabel="Seçimi italik yap" title="İtalik" onClick={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive("italic")} /><Button label={<UnderlineIcon size={16} aria-hidden />} ariaLabel="Seçimin altını çiz" title="Altı çizili" onClick={() => editor.chain().focus().toggleUnderline().run()} active={editor.isActive("underline")} /><Button label={<RemoveFormatting size={16} aria-hidden />} ariaLabel="Seçimin biçimini temizle" title="Biçimi temizle" onClick={() => clearFormatting(editor)} /></BubbleMenu> : null}
        <DocumentCanvas
          editor={editor}
          page={simplePage}
          source={pageSource}
          zoom={simpleZoom}
          onZoom={setSimpleZoom}
          showRuler={showRuler}
          outline={showOutline}
          onCloseOutline={() => setShowOutline(false)}
          readOnly={editorReadOnly}
          statusActions={statusActions}
          sidePanel={sidePanel}
          onEmptyClick={() => {
            if (editorReadOnly || !editor) return;
            // Belge tablo veya görselle bitiyorsa altına yazacak satır açılır.
            if (!editor.state.doc.lastChild?.isTextblock) editor.commands.insertContentAt(editor.state.doc.content.size, { type: "paragraph" });
            editor.commands.focus("end");
          }}
        />
        {imageResizeHandleCard}
        {message ? (
          <p role="status" className="fixed bottom-12 left-1/2 z-[140] max-w-[90vw] -translate-x-1/2 rounded-lg bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">
            {message}
          </p>
        ) : null}
      </div>
    );
  }

  if (layout === "embedded") {
    return (
      <div className={embeddedContainerClass}>
        {toolbar}
        {editor ? <BubbleMenu editor={editor} tippyOptions={{ duration: 120 }} className="flex gap-1 rounded-lg border border-slate-300 bg-white p-1 shadow-[0_10px_28px_rgba(15,23,42,0.16)]"><Button label={<Bold size={16} aria-hidden />} ariaLabel="Kalın" title="Kalın" onClick={() => editor.chain().focus().toggleBold().run()} active={editor.isActive("bold")} /><Button label={<Italic size={16} aria-hidden />} ariaLabel="İtalik" title="İtalik" onClick={() => editor.chain().focus().toggleItalic().run()} active={editor.isActive("italic")} /></BubbleMenu> : null}
        {editor ? <FloatingMenu editor={editor} tippyOptions={{ duration: 120 }} className="flex gap-1 rounded-lg border border-slate-300 bg-white p-1 shadow-[0_10px_28px_rgba(15,23,42,0.16)]"><Button label={<Heading1 size={16} aria-hidden />} ariaLabel="Başlık 1" title="Başlık 1" onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()} active={editor.isActive("heading", { level: 1 })} /><Button label={<Heading2 size={16} aria-hidden />} ariaLabel="Başlık 2" title="Başlık 2" onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} active={editor.isActive("heading", { level: 2 })} /></FloatingMenu> : null}
        {canvas}
        {mention ? (
          <div className="fixed z-[130] w-[340px] rounded-xl border border-slate-300 bg-white p-1 shadow-[0_18px_46px_rgba(15,23,42,0.28)]" style={{ top: mention.top, left: mention.left, zIndex: 130 }}>
            {mention.items.map((item, index) => (
              <button key={item.id} type="button" className={`block w-full rounded-lg px-2 py-2 text-left text-xs ${mention.selected === index ? "bg-slate-900 text-slate-100" : "text-slate-700 hover:bg-slate-100"}`} onMouseDown={(e) => { e.preventDefault(); editor?.chain().focus().insertContentAt({ from: mention.from, to: mention.to }, { type: "lawMention", attrs: item }).insertContent(" ").run(); updateMention(null); }}>
                <p className="font-semibold">{item.label}</p>
                <p className="line-clamp-2 text-[11px] text-slate-500">{item.text}</p>
              </button>
            ))}
          </div>
        ) : null}
        {mentionPreviewCard}
        {imageResizeHandleCard}
        {slashMenuCard}
        {contextMenuCard}
      </div>
    );
  }

  return (
    <div className={fullContainerClass}>
      <main className={cn("relative isolate min-w-0 flex-1 overflow-y-auto", isFocusMode ? "pb-8" : "pb-20 xl:pb-0")}>
        {toolbar}
        <div className={cn("mx-auto max-w-[1280px] px-2 py-4 md:px-6", isFocusMode ? "pt-8" : "")}>{canvas}</div>
      </main>

      {message ? (
        <div className="pointer-events-none fixed inset-x-3 top-3 z-[140] flex justify-center md:inset-x-auto md:right-4 md:top-4" style={{ zIndex: 140 }}>
          <div className="pointer-events-auto flex max-w-[420px] items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 shadow-[0_10px_24px_rgba(15,23,42,0.18)]">
            <span>{message}</span>
            <button type="button" className="rounded-md px-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700" onClick={() => setMessage("")}>x</button>
          </div>
        </div>
      ) : null}

      {mention ? (
        <div className="fixed z-[130] w-[340px] rounded-xl border border-slate-300 bg-white p-1 shadow-[0_18px_46px_rgba(15,23,42,0.28)]" style={{ top: mention.top, left: mention.left, zIndex: 130 }}>
          {mention.items.map((item, index) => (
            <button key={item.id} type="button" className={`block w-full rounded-lg px-2 py-2 text-left text-xs ${mention.selected === index ? "bg-slate-900 text-slate-100" : "text-slate-700 hover:bg-slate-100"}`} onMouseDown={(e) => { e.preventDefault(); editor?.chain().focus().insertContentAt({ from: mention.from, to: mention.to }, { type: "lawMention", attrs: item }).insertContent(" ").run(); updateMention(null); }}>
              <p className="font-semibold">{item.label}</p>
              <p className="line-clamp-2 text-[11px] text-slate-500">{item.text}</p>
            </button>
          ))}
        </div>
      ) : null}
      {mentionPreviewCard}
      {imageResizeHandleCard}
      {slashMenuCard}
      {contextMenuCard}
      {aiRewriteCard}

      <style jsx global>{`
        .ProseMirror { min-height: 940px; line-height: 1.72; color: #0f172a; counter-reset: footnote-counter; }
        .ProseMirror:focus { outline: none; }
        .ProseMirror h1, .ProseMirror h2, .ProseMirror h3 { color: #020617; letter-spacing: -0.01em; }
        .ProseMirror p { margin: 0.4rem 0; }
        .ProseMirror blockquote { border-left: 4px solid #475569; margin-left: 0; margin-right: 0; padding: 0.65rem 1rem; background-color: #f8fafc; color: #334155; border-radius: 0 8px 8px 0; }
        .ProseMirror ul:not([data-type="taskList"]) { list-style-type: disc; padding-left: 1.6rem; }
        .ProseMirror ol { list-style-type: decimal; padding-left: 1.6rem; }
        @counter-style udf-parenthesis-decimal { system: extends decimal; suffix: ") "; }
        .ProseMirror ol[data-list-parenthesis="decimal"] { list-style-type: udf-parenthesis-decimal !important; }
        @counter-style udf-parenthesis-lower-alpha { system: extends lower-alpha; suffix: ") "; }
        .ProseMirror ol[data-list-parenthesis="lower-alpha"] { list-style-type: udf-parenthesis-lower-alpha !important; }
        @counter-style udf-parenthesis-upper-alpha { system: extends upper-alpha; suffix: ") "; }
        .ProseMirror ol[data-list-parenthesis="upper-alpha"] { list-style-type: udf-parenthesis-upper-alpha !important; }
        @counter-style udf-parenthesis-lower-roman { system: extends lower-roman; suffix: ") "; }
        .ProseMirror ol[data-list-parenthesis="lower-roman"] { list-style-type: udf-parenthesis-lower-roman !important; }
        @counter-style udf-parenthesis-upper-roman { system: extends upper-roman; suffix: ") "; }
        .ProseMirror ol[data-list-parenthesis="upper-roman"] { list-style-type: udf-parenthesis-upper-roman !important; }
        .ProseMirror ol[data-legal-hierarchy="true"] { list-style: none !important; counter-reset: legal-item; margin-left: 0; padding-left: 1.5rem; }
        .ProseMirror ol[data-legal-hierarchy="true"] > li { display: block; position: relative; counter-increment: legal-item; }
        .ProseMirror ol[data-legal-hierarchy="true"] > li::before { content: counters(legal-item, ".") ". "; position: absolute; left: -1.5rem; top: 0; min-width: 1.25rem; color: #334155; font-weight: 600; }
        .ProseMirror ol[data-legal-hierarchy="true"] > li > p { margin-top: 0.2rem; }
        .ProseMirror ol[data-legal-hierarchy="true"] ol[data-legal-hierarchy="true"] { margin-top: 0.25rem; padding-left: 1.8rem; }
        .ProseMirror table { border-collapse: collapse; width: 100%; border: 1px solid #64748b; }
        .ProseMirror td, .ProseMirror th { border: 1px solid #64748b; padding: 8px; vertical-align: top; }
        .ProseMirror table[data-table-style="borderless"], .ProseMirror [data-table-style="borderless"] td, .ProseMirror [data-table-style="borderless"] th { border: 1px dashed #cbd5e1; }
        .law-mention-node { background: #e2e8f0; border: 1px solid #64748b; border-radius: 8px; color: #0f172a; padding: 2px 6px; font-size: 12px; font-weight: 700; }
        .dynamic-field-node { background: #f1f5f9; border: 1px solid #94a3b8; border-radius: 8px; color: #1e293b; padding: 2px 6px; font-size: 12px; font-weight: 700; }
        sup[data-footnote] { color: #334155; font-weight: 700; font-size: 11px; background: #e2e8f0; border: 1px solid #94a3b8; border-radius: 5px; padding: 1px 4px; margin: 0 2px; counter-increment: footnote-counter; }
        sup[data-footnote]::after { content: counter(footnote-counter); }
      `}</style>
    </div>
  );
}
