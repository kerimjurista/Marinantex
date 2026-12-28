'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent } from 'react';
import type { Editor, JSONContent } from '@tiptap/react';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import {
  ArrowDownAZ,
  Asterisk,
  BookOpen,
  BookOpenText,
  LibraryBig,
  CalendarDays,
  CaseSensitive,
  ClipboardPaste,
  ClipboardType,
  Copy,
  ExternalLink,
  FileCode2,
  Languages,
  Link2,
  MessageSquareText,
  Check,
  FilePenLine,
  SpellCheck,
  Trash2,
  Type,
  Unlink,
  Download,
  EyeOff,
  FileClock,
  FilePlus2,
  Files,
  FileText,
  FileSpreadsheet,
  FileType2,
  FolderInput,
  FolderOpen,
  GitCompare,
  House,
  History,
  ImagePlus,
  Info,
  Keyboard,
  LayoutTemplate,
  ListChecks,
  PanelTop,
  Paperclip,
  PenTool,
  Pilcrow,
  Printer,
  Mic,
  Share2,
  Redo2,
  RemoveFormatting,
  Ruler,
  Save,
  Scissors,
  Scale,
  Gauge,
  Replace,
  ScanSearch,
  Search,
  Sigma,
  SeparatorHorizontal,
  Subscript,
  Superscript,
  Table2,
  TextSelect,
  Undo2,
  WandSparkles,
  X,
  ArrowRightLeft,
  Plus,
  TableOfContents,
} from 'lucide-react';
import { ZOOM_STEPS } from '@/apps/web/components/editor/document-canvas';
import type { PasteMode } from '@/apps/web/components/editor/simple-toolbar';
import EditorUnified, { type DocumentPageMeta, type SimpleEditorTools } from '@/apps/web/components/editor/editor-unified';
import { ContextMenu } from '@/apps/web/components/editor/context-menu';
import { MenuBar, type Menu, type Submenu } from '@/apps/web/components/editor/menu-bar';
import { copyUyapCompatible, pasteMerged } from '@/apps/web/lib/editor/clipboard';
import { withoutComments } from '@/apps/web/lib/editor/comment-mark';
import { BLANK_LINE_CSS } from '@/apps/web/lib/editor/pagination';
import { copyBlocks, insertBlocks } from '@/apps/web/lib/editor/passage';
import {
  applyLetterhead,
  docModelToPlainText,
  exportUdfFromEditorJson,
  mapEditorJsonToDocModel,
  readLetterhead,
  sanitizeBaseName,
  triggerDownload,
  uniqueWarningMessages,
  type Letterhead,
  type UdfSignature,
  type UdfSource,
} from '@/apps/web/lib/editor/udf';
import { MAX_UDF_FILE_BYTES } from '@/apps/web/lib/editor/udf/importUdf';
import { FONT_FACE_CSS } from '@/apps/web/lib/editor/udf/shared-fonts';
import { TEXT_CASES } from '@/apps/web/lib/editor/text-case';
import { OPEN_FOOTNOTE_EVENT } from '@/apps/web/lib/editor/footnotes';
import { countStyles, activeStyle, galleryStyles, isBold, toggleBold } from '@/apps/web/lib/editor/styles/apply';
import { shortcutLabel } from '@/apps/web/lib/editor/styles/describe';
import { editorSheet } from '@/apps/web/lib/editor/styles/extension';
import { HEADING_SIZE_PT } from '@/apps/web/lib/editor/styles/model';
import { hasToc, insertToc } from '@/apps/web/lib/editor/styles/toc';
import { addTotalRow, changeSelectedCase, clearFormatting, insertPlainText, sortTable, wordParts, type TableResult } from '@/apps/web/lib/editor/word-tools';
import { checkDocument } from '@/apps/web/lib/editor/review/checkDocument';
import { useGuest } from '@/components/guest/context';
import { usePersonalization } from '@/components/personalization/provider';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { SaveUdfToCase } from '@/components/tools/save-udf-to-case';
import { AccountDraftSync, fetchDraft, fetchRevision, listDrafts, type DraftIdentity, type DraftSyncEvent, type StoredDraft } from '@/components/tools/udf/account-drafts';
import { WritingCard } from '@/components/tools/udf/writing-card';
import { AiSignsCard } from '@/components/tools/udf/ai-signs-card';
import { FixesCard } from '@/components/tools/udf/fixes-card';
import { IssueCount } from '@/components/tools/udf/issue-count';
import { AiCard } from '@/components/tools/udf/ai-card';
import { BatchPdfDialog } from '@/components/tools/udf/batch-pdf-dialog';
import { syncLibrary } from '@/components/tools/udf/account-library';
import { BrowserDocumentsDialog } from '@/components/tools/udf/browser-documents-dialog';
import { BulkUploadWithCase } from '@/components/tools/udf/bulk-upload-dialog';
import { SuggestionsCard } from '@/components/tools/udf/suggestions-card';
import { applyFixes, fixIssue, issueAt, listIssues, selectNextIssue, setProofing, type FoundIssue } from '@/apps/web/lib/editor/proofing';
import { hasSuggestions, listSuggestions, resolveSuggestions, setSuggesting } from '@/apps/web/lib/editor/suggestions';
import type { EditorMode } from '@/apps/web/components/editor/simple-toolbar';
import { CommentsCard } from '@/components/tools/udf/comments-card';
import { CompareDialog } from '@/components/tools/udf/compare-dialog';
import { DictationCard } from '@/components/tools/udf/dictation-card';
import { DialogFrame } from '@/components/tools/udf/dialog-frame';
import { LawLibrary } from '@/components/tools/udf/law-library';
import { PetitionLibrary } from '@/components/tools/udf/petition-library';
import { DocumentsHome, type CurrentDocument } from '@/components/tools/udf/documents-home';
import { DraftsDialog } from '@/components/tools/udf/drafts-dialog';
import { ExhibitsDialog, type ExhibitRow } from '@/components/tools/udf/exhibits-dialog';
import { insertBeside } from '@/apps/web/lib/editor/table/commands';
import { OPENABLE_FILES, createPdf, createWord, fetchCaseDocument, isOpenableFile, openDocumentFile, printPdf } from '@/components/tools/udf/files';
import { GapsCard } from '@/components/tools/udf/gaps-card';
import { FillDialog } from '@/components/tools/udf/fill-dialog';
import { LetterheadDialog } from '@/components/tools/udf/letterhead-dialog';
import { BibliographyDialog } from '@/components/tools/udf/bibliography-dialog';
import { FootnoteDialog } from '@/components/tools/udf/footnote-dialog';
import { LinkDialog } from '@/components/tools/udf/link-dialog';
import { MarginsDialog } from '@/components/tools/udf/margins-dialog';
import { MaskDialog } from '@/components/tools/udf/mask-dialog';
import { ProofingCard } from '@/components/tools/udf/proofing-card';
import { ParagraphDialog } from '@/components/tools/udf/paragraph-dialog';
import { ParagraphsDialog } from '@/components/tools/udf/paragraphs-dialog';
import { SCAN_FILES, isScanFile } from '@/components/tools/udf/scan';
import { ShareDialog, type ShareFormat } from '@/components/tools/udf/share-dialog';
import { ShortcutsDialog } from '@/components/tools/udf/shortcuts-dialog';
import { SpreadsheetDialog } from '@/components/tools/udf/spreadsheet-dialog';
import { BookReader } from '@/components/tools/udf/book-reader';
import { StyleDialog } from '@/components/tools/udf/style-dialog';
import { StyleManagerDialog } from '@/components/tools/udf/style-manager-dialog';
import { StylesPanel } from '@/components/tools/udf/styles-panel';
import { useTextStyles } from '@/components/tools/udf/use-text-styles';
import { ToolSearchDialog } from '@/components/tools/udf/tool-search-dialog';
import { SignatureList } from '@/components/tools/udf/signature-list';
import { answerText } from '@/lib/hukuk-ai/export';
import { adoptVisitorDocuments, documentId, draftStorageKey, isBlank, keepRecent, readDocuments, recentKey, removeDocument, removeSaved, sameContent, saveTemplate, templatesKey, trashKey, uniqueName, unlinkAccount, writeDraftText, type BrowserDocument } from '@/lib/udf/browser-documents';
import { hasPackedImages, ImageKeeper, packImages, restoreImages, sweepImages } from '@/lib/udf/image-vault';
import { isImageFile, planDrop } from '@/lib/udf/dropped-files';
import { guardNavigation } from '@/lib/navigation-guard';
import { ImageFileError, prepareImage } from '@/apps/web/lib/editor/image-file';
import { LeaveDialog, ImageChoiceDialog } from '@/components/tools/udf/leave-dialog';
import { documentOfFile, fileIdentity, findRecent, linkFile } from '@/lib/udf/document-identity';
import { AI_ACTIONS, EDIT_ACTION_IDS, TRANSLATIONS, type AiAction } from '@/lib/udf/ai-edit';
import { caseFields, fetchCaseFields } from '@/lib/udf/case-fields';
import { fillFromCase, hasGaps } from '@/lib/udf/gaps';
import { wizardDocuments, wizardKey } from '@/lib/udf/petition-draft';
import { answerToDocument, openWithDocument, takeDocument } from '@/lib/udf/document-transfer';
import { dictionaryLink } from '@/lib/udf/links';
import { readOldDocuments, removeOldDocument } from '@/lib/udf/old-editor-documents';
import { synonyms } from '@/lib/udf/writing/synonyms';
import { ProofingClient } from '@/lib/udf/proofing/client';
import { ownWord, readOwnWords, readProofingOn, readStyleOn, saveOwnWords, saveProofingOn, saveStyleOn, skipIssue } from '@/lib/udf/proofing/preferences';
import type { IssueKind } from '@/lib/udf/proofing/types';
import { markdownToHtml, toMarkdown } from '@/lib/udf/markdown';
import type { Tool as SearchTool } from '@/lib/udf/tool-search';
import { articleBlocks, citeArticle, findLaws } from '@/lib/udf/laws';
import { FREQUENT_PETITIONS, PETITIONS } from '@/lib/udf/petitions';
import { fillTemplate } from '@/lib/udf/templates';

/** `seen`: açık taslaktan okunduysa onun kayıt anı. `recent`: “Önceki belgeler”deki kaydın kimliği. */
type SavedDocument = { name: string; content: JSONContent; draft: DraftIdentity | null; seen?: string; recent?: string; missing?: number };

type OpenDocument = {
  /** Tarayıcıdaki taslağın kimliği; verilmezse belge yeni sayılır. */
  id?: string;
  /** Değişince editör yeni belgeyle baştan kurulur. */
  key: number;
  name: string;
  content: JSONContent;
  /** İmzalı dosyanın değiştirilmemiş aslı; varken belge salt okunurdur. */
  signedOriginal: File | null;
  signatures?: UdfSignature[];
  /** Taramanın aslı; okunan metinle karşılaştırmak için açılabilir. */
  scan?: File;
  /** Tarayıcıda duran taslaktan açıldı; indirilmemiş olabileceği için kapanırken saklanır. */
  restored?: boolean;
  /** İçerik bir araçla değiştirildi; taslağa kaydedilmesi gerekir. */
  edited?: boolean;
};

/** "TBK 344" gibi seçili bir atıf kanun aramasına yazılır; kanun değilse arama boş açılır. */
function selectedLaw(editor: Editor | null): string {
  if (!editor) return '';
  const { from, to } = editor.state.selection;
  const text = to - from <= 60 ? editor.state.doc.textBetween(from, to, ' ').trim() : '';
  return text && findLaws(text).laws.length ? text : '';
}

type Tool = 'clearWords' | 'drafts' | 'recent' | 'templates' | 'petitions' | 'laws' | 'letterhead' | 'fill' | 'mask' | 'compare' | 'batch' | 'bulk' | 'paragraph' | 'margins' | 'shortcuts' | 'paragraphs' | 'saveParagraph' | 'exhibits' | 'spreadsheet' | 'link' | 'share' | 'search' | 'bibliography' | 'styleManager';

/** `account` varsa taslağın hesaptaki karşılığıdır; `synced` son hâlinin oraya yazıldığını gösterir. */
type Draft = { id?: string; name: string; content: JSONContent; savedAt: string; account?: DraftIdentity & { synced: boolean } };

const EMPTY_CONTENT: JSONContent = {
  type: 'doc',
  content: [{ type: 'paragraph', attrs: { textAlign: 'justify' } }],
};
/** "1)", "a)" ve "i)" biçimli listeler, sayfa sonu çizgisi ve boş belge ipucu; Tailwind @counter-style yazamaz. */
const EDITOR_STYLE = `${FONT_FACE_CSS}
${['decimal', 'lower-alpha', 'upper-alpha', 'lower-roman', 'upper-roman']
  .map(
    (style) => `@counter-style udf-parenthesis-${style} { system: extends ${style}; suffix: ") "; }
.ProseMirror ol[data-list-parenthesis="${style}"] { list-style-type: udf-parenthesis-${style} !important; }`,
  )
  .join('\n')}
.ProseMirror { line-height: 1.15; }
/* Kâğıt koyu temada da beyaz kalır; yazı ona göre koyu olmalı. */
[data-simple-page] { text-shadow: none; }
[data-simple-page] .ProseMirror { color: #0f172a !important; }
[data-simple-page] .ProseMirror :is(th, td) { font-size: inherit; letter-spacing: normal; line-height: inherit; text-align: inherit; }
[data-simple-page] .ProseMirror table { width: 100% !important; min-width: 0 !important; table-layout: fixed; background: none; color: inherit; font-size: inherit; box-shadow: none; backdrop-filter: none; -webkit-backdrop-filter: none; }
[data-simple-page] .ProseMirror tr:not([data-page-spacer]) > :is(th, td) { padding: 3px 7px !important; background: none; color: inherit; }
/* Yazdırılmayan çizginin yeri, Word'deki kılavuz çizgileri gibi soluk görünür. */
[data-simple-page] .ProseMirror table[data-table-style="borderless"] :is(th, td):not([data-edges]) { border: 1px dashed #cbd5e1 !important; }
${[['t', 'top'], ['r', 'right'], ['b', 'bottom'], ['l', 'left']].map(([edge, side]) => `[data-simple-page] .ProseMirror :is(th, td)[data-edges]:not([data-edges*="${edge}"]) { border-${side}: 1px dashed #cbd5e1 !important; }`).join('\n')}
.ProseMirror[data-table-grip="column"], .ProseMirror[data-table-grip="column"] * { cursor: col-resize !important; }
.ProseMirror[data-table-grip="row"], .ProseMirror[data-table-grip="row"] * { cursor: row-resize !important; }
[data-simple-page] .ProseMirror .selectedCell { position: relative; }
[data-simple-page] .ProseMirror .selectedCell::after { content: ""; position: absolute; inset: 0; background: rgb(37 99 235 / 0.18); pointer-events: none; }
[data-simple-page] .ProseMirror tr { background: none !important; }
[data-simple-page] .ProseMirror :is(h1, h2, h3, h4, h5, h6) { margin: 0; color: inherit; font-family: inherit; font-weight: 700; letter-spacing: normal; line-height: inherit; text-wrap: wrap; }
[data-simple-page] .ProseMirror [data-plain] { font-weight: 400; }
${Object.entries(HEADING_SIZE_PT).map(([level, size]) => `[data-simple-page] .ProseMirror h${level} { font-size: ${size}pt; }`).join('\n')}
.ProseMirror .multi-selected { background: rgb(37 99 235 / 0.25); }
[data-simple-page] .ProseMirror img { max-height: 900px; }
/* Dar ekranda iki yana yaslı kısa satırların kelimeleri birbirinden kopar. */
[data-simple-page]:not([data-paged]) .ProseMirror [style*="justify"] { text-align: left !important; }
.ProseMirror hr { position: relative; margin: 1.5rem 0; border: 0; border-top: 1px dashed #64748b; overflow: visible; }
.ProseMirror hr::after { content: "Yeni sayfa"; position: absolute; left: 50%; top: 0; transform: translate(-50%, -50%); padding: 0 .5rem; background: #fff; color: #64748b; font: 11px sans-serif; }
/* Sayfalar ayrı göründüğünde sayfa sonu çizgisi yalnızca seçilince görünür. */
[data-paged] .ProseMirror hr { margin: 0; border: 0; }
[data-paged] .ProseMirror hr::after { top: 10px; opacity: 0; border: 1px dashed #64748b; border-radius: 4px; }
[data-paged] .ProseMirror hr:is(:hover, .ProseMirror-selectednode)::after { opacity: 1; }
/* Dipnot numarası sıradan gelir; altındaki liste belgeye yazılmaz. */
.ProseMirror { counter-reset: footnote; }
.ProseMirror sup[data-footnote] { counter-increment: footnote; position: static; font-size: .65em; line-height: 0; vertical-align: super; color: #1d4ed8; cursor: pointer; }
.ProseMirror sup[data-footnote]::after { content: counter(footnote); }
.ProseMirror .doc-suggest-delete sup[data-footnote] { counter-increment: none; }
.ProseMirror .doc-suggest-delete sup[data-footnote]::after { content: "×"; }
.ProseMirror sup[data-footnote].ProseMirror-selectednode { outline: 2px solid #2563eb; }
.ProseMirror [data-footnote-list] { margin-top: 24px; font-size: 10pt; user-select: none; }
.ProseMirror [data-footnote-list] p { margin: 0 0 2pt; text-align: justify; overflow-wrap: anywhere; }
.ProseMirror [data-footnote-title] { font-weight: 700; }
.ProseMirror [data-footnote-row] { cursor: pointer; }
.ProseMirror [data-footnote-row]:hover { background: #eff6ff; }
.ProseMirror [data-footnote-number] { font-size: .65em; line-height: 0; vertical-align: super; }
/* Noblerai kartı açıkken üzerinde çalışılan bölüm. */
.ProseMirror .passage-mark { background: #fde68a; }
${BLANK_LINE_CSS}
.ProseMirror ul[data-type="taskList"] { list-style: none; padding-left: 0; }
.ProseMirror ul[data-type="taskList"] > li { display: flex; gap: .5rem; }
.ProseMirror ul[data-type="taskList"] > li > label { flex: none; user-select: none; }
.ProseMirror ul[data-type="taskList"] > li > div { flex: 1; min-width: 0; }
.ProseMirror .doc-suggest-insert { color: #047857; text-decoration: underline; text-decoration-thickness: 1.5px; text-underline-offset: 2px; cursor: pointer; }
.ProseMirror .doc-suggest-delete { color: #b91c1c; text-decoration: line-through; cursor: pointer; }
.ProseMirror .doc-comment { background: #fef3c7; border-bottom: 2px solid #d97706; cursor: pointer; }
.ProseMirror .doc-issue { text-decoration: underline wavy #dc2626 1px; text-decoration-skip-ink: none; text-underline-offset: 3px; cursor: pointer; }
/* Boşluk ve noktalama dar olduğu için dalga görünmez, düz çizgi çekilir. */
.ProseMirror .doc-issue[data-issue="punctuation"] { text-decoration: none; box-shadow: 0 2px 0 #dc2626; background: rgb(220 38 38 / 0.10); }
/* Hata değil öneri: mavi noktalı çizgi. */
.ProseMirror .doc-issue[data-issue="style"] { text-decoration: underline dotted #2563eb 2px; }
.ProseMirror .text-highlight { background: #fde68a; }
[data-simple-page] .ProseMirror a { color: #1d4ed8; text-decoration: underline; }
.ProseMirror p.is-editor-empty::before { content: attr(data-placeholder); float: left; height: 0; color: #64748b; pointer-events: none; }
/* "Hata bildir" düğmesi durum çubuğunun boş bırakılan sağ ucunda durur. */
body:has([data-document-status]) .issue-open { bottom: 3px; }
/* Sağ alttaki kart açıkken asistan balonu düğmelerin üstüne binmesin. */
body:has([role="dialog"]:is(.bottom-10.right-4, [data-docked])) .lex-bubble { visibility: hidden; }`;
/** Sesle yazma yapay zekâya bağlanana kadar gizli. */
const DICTATION_READY: boolean = false;
/** Editörün gömüldüğü yerde tablo çizgisi ve liste numarası kendiliğinden görünmez. */
const EDITOR_CLASS =
  'min-h-0 flex-1 [&_.ProseMirror_td]:border [&_.ProseMirror_td]:border-black [&_.ProseMirror_td]:px-2 [&_.ProseMirror_td]:py-1 [&_.ProseMirror_td]:align-top [&_.ProseMirror_th]:border [&_.ProseMirror_th]:border-black [&_.ProseMirror_th]:px-2 [&_.ProseMirror_th]:py-1 [&_.ProseMirror_ol]:list-decimal [&_.ProseMirror_ol]:pl-7 [&_.ProseMirror_ul:not([data-type=taskList])]:list-disc [&_.ProseMirror_ul]:pl-7';
const NEW_NAME = 'Yeni belge';
const EDITOR_HASH = '#belge';
const MOD = typeof navigator !== 'undefined' && /Mac|iP(hone|ad)/.test(navigator.platform) ? '⌘' : 'Ctrl+';
const SHORT_DATE = new Intl.DateTimeFormat('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Istanbul' });
const LONG_DATE = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'long', timeZone: 'Europe/Istanbul' });
const TIME = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' });

/** Editör yalnızca gövdeyi döndürür; sayfa ayarları ve açılan dosyanın anteti geri eklenir. */
function withPageData(content: JSONContent, pageMeta: DocumentPageMeta | null | undefined, opened?: JSONContent): JSONContent {
  const { udfSource, pageMeta: openedMeta } = (opened ?? {}) as { udfSource?: UdfSource; pageMeta?: DocumentPageMeta | null };
  const meta = pageMeta === undefined ? openedMeta : pageMeta;
  return { ...content, ...(meta === undefined ? {} : { pageMeta: meta }), ...(udfSource ? { udfSource } : {}) } as JSONContent;
}

const DATE_TIME = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Istanbul' });

function readDraft(key: string): Draft | null {
  try {
    const draft = JSON.parse(window.localStorage.getItem(key) ?? 'null') as Draft | null;
    return draft?.content?.type === 'doc' && typeof draft.name === 'string' ? draft : null;
  } catch {
    return null;
  }
}

function writeDraft(key: string, draft: Draft, recent: string, trash: string): boolean {
  return writeDraftText(window.localStorage, key, JSON.stringify(draft), recent, trash);
}

const missingImages = (count: number) => `Belgedeki ${count} görsel bu tarayıcıda bulunamadı. Görseli yeniden ekleyin.`;

function selectedBlocksWithoutComments({ state }: Editor): JSONContent | null {
  const blocks = state.selection.empty ? null : copyBlocks(state);
  return blocks && withoutComments(blocks.toJSON() as JSONContent);
}

export function UdfWorkspace({ owner, canSaveToCase = false }: { owner: string; canSaveToCase?: boolean }) {
  const draftKey = draftStorageKey(owner);
  const recents = recentKey(owner);
  const trashed = trashKey(owner);
  const [document, setDocument] = useState<OpenDocument | null>(null);
  /** Giriş ekranı; ilk belge açılana kadar editör kurulmaz. */
  const [home, setHome] = useState(true);
  const homeRef = useRef(home);
  homeRef.current = home;
  const [entered, setEntered] = useState(false);
  /** Eski editörden açılan belge; taslağa yazılınca eski kaydı kalkar. */
  const oldDocument = useRef<string | null>(null);
  const [name, setName] = useState(NEW_NAME);
  const [notices, setNotices] = useState<string[]>([]);
  /** Dosya yerine ondan doğan belge açıldıysa dosyanın aslı da açılabilir. */
  const [original, setOriginal] = useState<{ key: number; open: () => void } | null>(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  // İşlemin sonucu; taslak kaydı bu yazının üstüne yazmasın diye ayrı durur.
  const [toast, setToast] = useState('');
  const toastTimer = useRef<number | undefined>(undefined);
  const announce = useCallback((message: string) => {
    window.clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = window.setTimeout(() => setToast(''), 5000);
  }, []);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState<false | 'file' | 'image'>(false);
  /** Belge olarak açılmak istenen görsel; ne yapılacağı sorulur. */
  const [pickedImage, setPickedImage] = useState<File | null>(null);
  const [pendingReplace, setPendingReplace] = useState<(() => void) | null>(null);
  const [tool, setTool] = useState<Tool | null>(null);
  const [savingToCase, setSavingToCase] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const closeContextMenu = useCallback(() => setContextMenu(null), []);
  const focusEditor = useCallback(() => editorRef.current?.view.focus(), []);
  // Pencere kapanınca Ctrl+Z ve yazı doğrudan belgeye gitsin. Dokunmatik ekranda klavye açılmasın diye yapılmaz.
  const toolWasOpen = useRef(false);
  useEffect(() => {
    if (!tool && toolWasOpen.current && !window.matchMedia('(pointer: coarse)').matches) {
      const { activeElement } = window.document;
      if (!activeElement || activeElement === window.document.body || activeElement.closest('[role=menubar]')) focusEditor();
    }
    toolWasOpen.current = Boolean(tool);
  }, [tool, focusEditor]);
  /** Noblerai kartı; `key` değişince seçim yeniden okunur. */
  const [assistant, setAssistant] = useState<{ key: number; start: AiAction | null } | null>(null);
  const [comments, setComments] = useState<{ key: number; writing: boolean; active: string | null } | null>(null);
  const closeComments = useCallback(() => setComments(null), []);
  const [suggesting, setSuggestingState] = useState(false);
  const [suggestions, setSuggestions] = useState<{ key: number; active: string | null } | null>(null);
  const closeSuggestions = useCallback(() => setSuggestions(null), []);
  const [spelling, setSpelling] = useState(() => typeof window === 'undefined' || readProofingOn(window.localStorage));
  const [style, setStyle] = useState(() => typeof window === 'undefined' || readStyleOn(window.localStorage));
  /** Sağ alttaki denetim kartı. */
  const [check, setCheck] = useState<{ key: number; name: 'fixes' | 'aiSigns' | 'writing'; all: boolean } | null>(null);
  const closeCheck = useCallback(() => setCheck(null), []);
  /** "Eksik bilgiler" kartı. */
  const [gaps, setGaps] = useState<{ key: number } | null>(null);
  const closeGaps = useCallback(() => setGaps(null), []);
  /** Dosya sayfasından "Dilekçe hazırla" ile gelindiyse o dosya; seçilen ilk dilekçe ondan doldurulur. */
  const petitionCase = useRef('');
  const spellingRef = useRef(spelling);
  spellingRef.current = spelling;
  const [proofing] = useState(() => new ProofingClient());
  const [ownWords, setOwnWords] = useState<string[]>([]);
  /** Bu oturumda yoksayılan hatalar. */
  const ignoredIssues = useRef(new Set<string>());
  const [issue, setIssue] = useState<FoundIssue | null>(null);
  const closeIssue = useCallback(() => setIssue(null), []);
  /** Açık dipnot penceresi; `pos` yoksa yeni dipnot yazılır. */
  const [footnote, setFootnote] = useState<{ pos: number | null } | null>(null);
  const [dictation, setDictation] = useState(false);
  const closeDictation = useCallback(() => setDictation(false), []);
  const [reading, setReading] = useState(false);
  const [book, setBook] = useState(false);
  /** Kitap gibi okurken kalınan yer; belge değişince baştan başlar. */
  const bookPlaceRef = useRef({ key: '', block: 0 });
  const [headerHidden, setHeaderHidden] = useState(false);
  const exhibitRows = useRef<ExhibitRow[]>([]);
  const [caseId, setCaseId] = useState('');
  const editorRef = useRef<Editor | null>(null);
  const [readyEditor, setReadyEditor] = useState<Editor | null>(null);
  const styles = useTextStyles(editorRef, readyEditor, announce, () => !homeRef.current);
  const contentRef = useRef<JSONContent>(EMPTY_CONTENT);
  /** Editörden gelen son belge. JSON'a her harfte değil, okunduğunda çevrilir; uzun belgede yazmak yavaşlamasın. */
  const docRef = useRef<ProseMirrorNode | null>(null);
  const docUnread = useRef(false);
  const readContent = useCallback(() => {
    if (docUnread.current && docRef.current) contentRef.current = docRef.current.toJSON() as JSONContent;
    docUnread.current = false;
    return contentRef.current;
  }, []);
  /** Editör ilk ayarları bildirene kadar undefined; varsayılan ayarlar null olarak gelir. */
  const toolsRef = useRef<SimpleEditorTools | null>(null);
  /** Son değişiklikten önceki antet; Ctrl+Z yalnız yazıyı geri alır. */
  const [previousLetterhead, setPreviousLetterhead] = useState<Letterhead | null>(null);
  const pageMetaRef = useRef<DocumentPageMeta | null | undefined>(undefined);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [scanStop, setScanStop] = useState<AbortController | null>(null);
  const draftTimer = useRef<number | null>(null);
  /** Zamanlayıcıyı bekleyen taslak kaydı; sayfadan çıkılırsa beklemeden yapılır. */
  const pendingDraft = useRef<(() => void) | null>(null);
  /** Büyük görselleri taslağın dışında saklar. */
  const [images] = useState(() => new ImageKeeper());
  /** Açık belgenin son hâli tarayıcıda duruyor mu. */
  const localState = useRef<'saved' | 'saving' | 'failed'>('saved');
  const storing = useRef<Promise<void>>(Promise.resolve());
  /** Yeni kayıt başlayınca veya başka belge açılınca önceki yarım kayıt yazılmaz. */
  const storeTurn = useRef(0);
  /** Kaydedilmemiş belgeden çıkış; kullanıcı onaylarsa yapılır. */
  const [leaving, setLeaving] = useState<(() => void) | null>(null);
  const passing = useRef(false);
  const nameRef = useRef(name);
  nameRef.current = name;
  const changedRef = useRef(false);
  const documentRef = useRef(document);
  const draftId = useRef('');
  /** Bu sekmenin gördüğü son taslak. Tarayıcıdaki farklıysa onu başka bir sekme yazmıştır. */
  const seenDraft = useRef<string | null>(null);
  /** Açık belge “Önceki belgeler”de de olabilir; yeniden kaydedilince oradan kalkar. */
  const maybeRecent = useRef(true);
  /** Açılan kaydın oradaki kimliği; eski kayıtlarda belgeninkinden farklı olabilir. */
  const openedRecent = useRef('');
  /** Hesapta saklama: sunucuda açık mı, açık belgenin son hâli orada mı. */
  const [accountOn, setAccountOn] = useState(false);
  const [accountSaved, setAccountSaved] = useState(false);
  const accountSavedRef = useRef(false);
  accountSavedRef.current = accountSaved;
  const handleSyncRef = useRef<(event: DraftSyncEvent) => void>(() => undefined);
  const [sync] = useState(() => new AccountDraftSync((event) => handleSyncRef.current(event)));

  /** Belgeyi hazırlar; ekranı değiştirmez. */
  const load = useCallback((next: Omit<OpenDocument, 'key'>, draft: DraftIdentity | null = null, keepPrevious = false) => {
    if (draftTimer.current) window.clearTimeout(draftTimer.current);
    pendingDraft.current = null;
    storeTurn.current += 1;
    localState.current = 'saved';
    sync.attach(draft, keepPrevious, draft ? next.content : undefined);
    setAccountSaved(false);
    editorRef.current = null;
    contentRef.current = next.content;
    docRef.current = null;
    docUnread.current = false;
    pageMetaRef.current = undefined;
    changedRef.current = Boolean(next.restored);
    setName(next.name);
    setStatus('');
    setPreviousLetterhead(null);
    setAssistant(null);
    setCheck(null);
    setGaps(null);
    setContextMenu(null);
    exhibitRows.current = [];
    draftId.current = draft?.id ?? next.id ?? crypto.randomUUID();
    maybeRecent.current = true;
    openedRecent.current = '';
    documentRef.current = { ...next, key: (documentRef.current?.key ?? 0) + 1 };
    setDocument(documentRef.current);
  }, [sync]);

  const enterEditor = useCallback(() => {
    setEntered(true);
    setHome(false);
    // Geri tuşu giriş ekranına döner, yenilenen sayfa belgede kalır.
    if (window.location.hash !== EDITOR_HASH) window.history.pushState(null, '', `${window.location.pathname}${window.location.search}${EDITOR_HASH}`);
  }, []);

  const leaveEditor = useCallback(() => {
    // Listede son hâli görünsün.
    if (draftTimer.current) window.clearTimeout(draftTimer.current);
    pendingDraft.current?.();
    setTool(null);
    setAssistant(null);
    setComments(null);
    setSuggestions(null);
    setContextMenu(null);
    setIssue(null);
    setCheck(null);
    setGaps(null);
    setDictation(false);
    setHome(true);
  }, []);

  /** Bekleyen kaydı hemen yapar; belge hâlâ hiçbir yerde durmuyorsa `true` döner. */
  const unsaved = useCallback(() => {
    if (draftTimer.current) window.clearTimeout(draftTimer.current);
    pendingDraft.current?.();
    const open = documentRef.current;
    return Boolean(open && !open.signedOriginal && changedRef.current && !accountSavedRef.current && localState.current !== 'saved' && !isBlank(readContent()));
  }, [readContent]);

  /** Belge saklanamadıysa önce sorar. */
  const leave = useCallback((go: () => void) => {
    const pass = () => {
      passing.current = true;
      go();
      window.setTimeout(() => {
        passing.current = false;
      }, 1000);
    };
    if (!unsaved()) return pass();
    void storing.current.then(() => {
      if (unsaved()) setLeaving(() => pass);
      else pass();
    });
  }, [unsaved]);

  function goHome() {
    leave(() => {
      leaveEditor();
      window.history.pushState(null, '', window.location.pathname);
    });
  }

  /** Sayfanın son adresi; engellenen geri tuşundan sonra buraya dönülür. */
  const place = useRef<{ url: string; state: unknown } | null>(null);
  useEffect(() => {
    place.current = { url: window.location.href, state: window.history.state };
  });

  useEffect(() => {
    const onUnload = (event: BeforeUnloadEvent) => {
      if (passing.current || !unsaved()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    // Uygulamanın kendi yönlendirmesinden önce çalışmalı.
    const onBack = (event: PopStateEvent) => {
      if (passing.current || !place.current || !unsaved()) return;
      // Giriş ekranından belgeye dönmek bir şey kaybettirmez.
      if (homeRef.current && window.location.pathname === '/tools/udf' && window.location.hash === EDITOR_HASH) return;
      event.stopImmediatePropagation();
      window.history.pushState(place.current.state, '', place.current.url);
      leave(() => window.history.go(-1));
    };
    const onLink = (event: globalThis.MouseEvent) => {
      if (passing.current || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!link || link.isContentEditable || (link.target && link.target !== '_self') || link.hasAttribute('download') || !/^https?:$/.test(link.protocol)) return;
      if (!unsaved()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      leave(() => link.click());
    };
    const release = guardNavigation(leave);
    window.addEventListener('beforeunload', onUnload);
    window.addEventListener('popstate', onBack, true);
    window.addEventListener('click', onLink, true);
    return () => {
      release();
      window.removeEventListener('beforeunload', onUnload);
      window.removeEventListener('popstate', onBack, true);
      window.removeEventListener('click', onLink, true);
    };
  }, [leave, unsaved]);

  const show = useCallback(
    (...next: Parameters<typeof load>) => {
      load(...next);
      enterEditor();
    },
    [enterEditor, load],
  );

  /** Açık belgenin yerine başkasını açar. Kaydedilmemiş belge önce “Önceki belgeler”e konur, oraya sığmazsa sorulur. */
  const replaceDocument = useCallback(
    (action: () => void) => {
      // Son yazılanlar da taslağa ve hesaba gitsin.
      pendingDraft.current?.();
      const open = documentRef.current;
      const content = withPageData(readContent(), pageMetaRef.current, open?.content);
      if (!open || open.signedOriginal || !changedRef.current || accountSavedRef.current || isBlank(content)) {
        action();
        return;
      }
      const packed = packImages(content);
      const keep = (kept: JSONContent) => {
        const done = keepRecent(window.localStorage, recents, {
          id: draftId.current,
          name: nameRef.current.trim() || NEW_NAME,
          content: kept,
          savedAt: new Date().toISOString(),
          ...(sync.current ? { account: { id: sync.current.id, revision: sync.current.revision } } : {}),
        }, trashed);
        if (!done) {
          setPendingReplace(() => action);
          return;
        }
        maybeRecent.current = true;
        action();
      };
      if (images.holds(packed.images)) keep(packed.content);
      else void images.keep(packed.images).then((held) => keep(held ? packed.content : content));
    },
    [images, readContent, recents, sync, trashed],
  );

  /** Belgenin en yeni hâli: açık taslakta, “Önceki belgeler”de veya hesapta. */
  const findSaved = useCallback(
    async (id: string): Promise<SavedDocument | null> => {
      const local = readDraft(draftKey);
      const open = local?.id && documentId({ id: local.id, account: local.account }) === id ? local : null;
      const recent = open ? undefined : findRecent(window.localStorage, owner, id);
      const here = open ?? recent;
      // Buradaki yazı hesaba gitmediyse o açılır; hesaptaki hâli yazılırken sürümlere ayrılır.
      const sent = !here || Boolean(open?.account?.synced);
      const there = canSaveToCase && sent ? await fetchDraft(id).catch(() => null) : null;
      if (there && (!here || there.revision > (here.account?.revision ?? 0))) return { name: there.name, content: there.content, draft: there, seen: open?.savedAt };
      if (!here || isBlank(here.content)) return null;
      const { content, missing } = await restoreImages(here.content);
      return { name: here.name, content, missing, draft: here.account ?? null, seen: open?.savedAt, recent: recent?.id };
    },
    [canSaveToCase, draftKey, owner],
  );

  const showSaved = useCallback(
    (id: string, { name: savedName, content, draft, seen, recent, missing }: SavedDocument) => {
      show({ id, name: savedName, content, signedOriginal: null, edited: true }, draft);
      if (seen) seenDraft.current = seen;
      openedRecent.current = recent ?? '';
      if (missing) setError(missingImages(missing));
    },
    [show],
  );

  /** Dosya daha önce açılıp değiştirildiyse ikinci bir belge doğmaz, o belge sürer. */
  const resume = useCallback(
    async (id: string, openOriginal: () => void): Promise<boolean> => {
      const saved = await findSaved(id);
      if (!saved) return false;
      showSaved(id, saved);
      setNotices(['Bu dosya sizde zaten kayıtlı. İkinci bir taslak açılmadı, belgenin son hâli sürüyor.']);
      setOriginal({ key: documentRef.current?.key ?? 0, open: openOriginal });
      return true;
    },
    [findSaved, showSaved],
  );

  const openFile = useCallback(
    async (file: File, fresh = false) => {
      setError('');
      setBusy(true);
      try {
        const opened = await openDocumentFile(file);
        if (opened.signed) show({ name: opened.name, content: opened.content, signedOriginal: file, signatures: opened.signatures });
        else {
          const id = fresh ? crypto.randomUUID() : documentOfFile(window.localStorage, owner, await fileIdentity(owner, file));
          if (!fresh && (await resume(id, () => replaceDocument(() => void openFileRef.current(file, true))))) return;
          show({ id, name: fresh ? `${opened.name} (dosyadaki hâli)` : opened.name, content: opened.content, signedOriginal: null });
        }
        setNotices(opened.warnings);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Dosya açılamadı.');
      } finally {
        setBusy(false);
      }
    },
    [owner, replaceDocument, resume, show],
  );
  const openFileRef = useRef(openFile);
  openFileRef.current = openFile;

  const openScanned = useCallback(
    async (file: File, fresh = false) => {
      const stop = new AbortController();
      setError('');
      setNotices([]);
      setBusy(true);
      setScanStop(stop);
      try {
        const id = fresh ? crypto.randomUUID() : documentOfFile(window.localStorage, owner, await fileIdentity(owner, file));
        if (!fresh && (await resume(id, () => replaceDocument(() => void openScannedRef.current(file, true))))) return;
        const { openScan } = await import('@/components/tools/udf/scan-reader');
        const { content, warnings } = await openScan(file, setStatus, stop.signal);
        show({ id, name: `${file.name.replace(/\.[^.]+$/, '')}${fresh ? ' (dosyadaki hâli)' : ''}`, content, signedOriginal: null, scan: file, edited: true });
        setNotices(warnings);
      } catch (cause) {
        setStatus('');
        setError(cause instanceof Error ? cause.message : 'Dosya okunamadı.');
      } finally {
        setScanStop(null);
        setBusy(false);
      }
    },
    [owner, replaceDocument, resume, show],
  );
  const openScannedRef = useRef(openScanned);
  openScannedRef.current = openScanned;

  // Artık hiçbir kayıtta geçmeyen görsellerin yeri boşaltılır.
  useEffect(() => {
    const timer = window.setTimeout(() => void sweepImages(window.localStorage).catch(() => undefined), 15_000);
    return () => window.clearTimeout(timer);
  }, []);

  /** İndirilen dosya yeniden açılırsa ikinci belge olmasın diye belgesine bağlanır. */
  function rememberFile(file: Blob) {
    const id = draftId.current;
    void fileIdentity(owner, file).then((source) => linkFile(window.localStorage, owner, source, id)).catch(() => undefined);
  }

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const fromCase = query.get('caseId');
    const documentId = query.get('documentId');
    const adopted = adoptVisitorDocuments(window.localStorage, owner);
    const draft = readDraft(draftKey);
    const begin = (content?: JSONContent, missing = 0) => {
      seenDraft.current = draft?.savedAt ?? null;
      load(
        { id: draft?.id, name: draft?.name ?? NEW_NAME, content: content ?? EMPTY_CONTENT, signedOriginal: null, restored: Boolean(draft && !draft.account?.synced) },
        draft?.account,
      );
      if (window.location.hash === EDITOR_HASH) enterEditor();
      if (draft) setStatus(`${DATE_TIME.format(new Date(draft.savedAt))} tarihli taslak açıldı`);
      if (missing) setError(missingImages(missing));
      if (adopted) setNotices(['Giriş yapmadan bu tarayıcıda yazdığınız belgeler hesabınızın kayıtlarına taşındı. Dosya menüsündeki “Önceki belgeler”e de bakın.']);
      // Kaldırılan Dilekçe Sihirbazı'nın bu tarayıcıdaki taslağı “Önceki belgeler”e taşınır.
      for (const [store, key] of [[window.localStorage, wizardKey(owner)], [window.sessionStorage, wizardKey('visitor')]] as const) {
        const found = wizardDocuments(store.getItem(key));
        if (!found.length || !found.every((item) => keepRecent(window.localStorage, recents, item, trashed))) continue;
        store.removeItem(key);
        setNotices(['Dilekçe Sihirbazı artık UDF Editörü’nün içinde. Kayıtlı taslağınız “Önceki belgeler”e taşındı.']);
      }
      const petitions = query.get('dilekce') === '1';
      if (petitions) {
        if (fromCase) petitionCase.current = fromCase;
        // Yenileyince pencere kendiliğinden açılmasın.
        query.delete('dilekce');
        window.history.replaceState(window.history.state, '', `${window.location.pathname}${query.size ? `?${query}` : ''}${window.location.hash}`);
      }
      const answer = takeDocument();
      if (answer === null) setError('Belge aktarılamadı. Geldiğiniz sayfadan yeniden açın.');
      if (answer) {
        const openAnswer = () => {
          show({ name: answer.title, content: answer.content ?? answerToDocument(answerText(answer.text)), signedOriginal: null, edited: true });
          if (canSaveToCase && answer.caseId) setCaseId(answer.caseId);
          if (answer.content && hasGaps(answer.content)) setGaps({ key: 1 });
          if (!answer.plain) setNotices(['Bu metin Noblerai yanıtından alındı. Atıfları resmî kaynaktan doğrulayın, eksik bilgileri tamamlayın.']);
        };
        replaceDocument(openAnswer);
        return;
      }
      const oldId = query.get('eski');
      const old = oldId && readOldDocuments(window.localStorage).find((item) => item.id === oldId);
      if (old) {
        oldDocument.current = old.id;
        replaceDocument(() => show({ id: old.id, name: old.name, content: old.content, signedOriginal: null, edited: true }));
        return;
      }
      if (petitions) setTool('petitions');
      if (!canSaveToCase || !fromCase) return;
      setCaseId(fromCase);
      if (!documentId) return;
      setBusy(true);
      fetchCaseDocument(fromCase, documentId)
        .then((file) => replaceDocument(() => void openFile(file)))
        .catch((cause: unknown) => {
          setError(cause instanceof Error ? cause.message : 'Belge dosyadan alınamadı.');
        })
        .finally(() => setBusy(false));
    };
    // Görselleri ayrı duran taslak, onlar okununca açılır.
    if (!draft || !hasPackedImages(draft.content)) {
      begin(draft?.content);
      return;
    }
    let active = true;
    void restoreImages(draft.content).then(({ content, missing }) => {
      if (active) begin(content, missing);
    });
    return () => {
      active = false;
    };
  }, [canSaveToCase, draftKey, enterEditor, load, openFile, owner, recents, replaceDocument, show, trashed]);

  /** Tarayıcının geri ve ileri tuşu giriş ekranı ile belge arasında gezer. */
  useEffect(() => {
    const follow = () => {
      if (window.location.pathname !== '/tools/udf') return;
      if (window.location.hash === EDITOR_HASH) enterEditor();
      else leaveEditor();
    };
    window.addEventListener('popstate', follow);
    return () => window.removeEventListener('popstate', follow);
  }, [enterEditor, leaveEditor]);

  // Hesaba yollayan etkiden önce durmalı: son değişiklik önce sıraya girer, sonra yollanır.
  useEffect(() => {
    const saveNow = () => {
      if (draftTimer.current) window.clearTimeout(draftTimer.current);
      pendingDraft.current?.();
    };
    const saveHidden = () => {
      if (window.document.visibilityState === 'hidden') saveNow();
    };
    window.document.addEventListener('visibilitychange', saveHidden);
    return () => {
      window.document.removeEventListener('visibilitychange', saveHidden);
      saveNow();
    };
  }, []);

  // Hesapta saklama açıksa bekleyen taslağı yollar veya başka bilgisayarda yazılan yeni hâlini açar.
  useEffect(() => {
    if (!canSaveToCase) return;
    let active = true;
    const start = async () => {
      await listDrafts();
      if (!active) return;
      sync.enabled = true;
      setAccountOn(true);
      const draft = readDraft(draftKey);
      if (!draft?.account || sync.current?.id !== draft.account.id) return;
      if (!draft.account.synced) {
        const { content } = await restoreImages(draft.content);
        // Okunurken yazılan yeni hâl zaten sırada.
        if (!active || sync.current?.id !== draft.account.id || !sync.idle) return;
        sync.queue({ name: draft.name.trim() || NEW_NAME, content });
        // Yeni yazı başlamadan yollanır; önceki sayfanın yarım kalan kaydıyla çakışmasın.
        void sync.flush();
        return;
      }
      const stored = await fetchDraft(draft.account.id);
      if (!active || changedRef.current || sync.current?.id !== stored.id || stored.revision <= draft.account.revision) return;
      load({ id: draftId.current, name: stored.name, content: stored.content, signedOriginal: null }, stored);
      setStatus('Taslağın hesabınızdaki son hâli açıldı');
    };
    // Hesaba ulaşılamazsa taslak eskisi gibi tarayıcıda kalır.
    start().catch(() => undefined);
    const flushHidden = () => {
      if (window.document.visibilityState === 'hidden') void sync.flush();
    };
    window.document.addEventListener('visibilitychange', flushHidden);
    return () => {
      active = false;
      window.document.removeEventListener('visibilitychange', flushHidden);
      void sync.flush();
    };
  }, [canSaveToCase, draftKey, load, sync]);

  // Aynı belge birden çok sekmede veya bilgisayarda açık olabilir; bu sekmeye dönülünce son hâliyle sürer.
  useEffect(() => {
    let checked = 0;
    let active = true;
    const idle = () => !pendingDraft.current && localState.current !== 'saving' && Boolean(documentRef.current) && !documentRef.current?.signedOriginal;
    const adopt = (stored: Draft, content: JSONContent, missing = 0) => {
      seenDraft.current = stored.savedAt;
      sync.supersede();
      load({ id: stored.id, name: stored.name, content, signedOriginal: null, restored: !stored.account?.synced }, stored.account);
      setAccountSaved(Boolean(stored.account?.synced));
      setStatus('Belgenin öteki sekmede yazılan son hâli açıldı');
      if (missing) setError(missingImages(missing));
    };
    const follow = () => {
      if (window.document.visibilityState !== 'visible' || !idle()) return;
      const stored = readDraft(draftKey);
      const same = stored?.id && documentId({ id: stored.id, account: stored.account }) === draftId.current;
      if (stored && same && stored.savedAt !== seenDraft.current) {
        if (hasPackedImages(stored.content)) void restoreImages(stored.content).then(({ content, missing }) => {
          if (active && idle() && readDraft(draftKey)?.savedAt === stored.savedAt) adopt(stored, content, missing);
        });
        else adopt(stored, stored.content);
      } else if (same && stored?.account && sync.idle && stored.account.id === sync.current?.id && stored.account.revision > sync.current.revision) {
        sync.attach(stored.account);
      }
      void newer().catch(() => undefined);
    };
    /** Başka bilgisayarda yazılmışsa oradaki hâli alır. */
    const newer = async () => {
      const draft = sync.current;
      if (!sync.enabled || !draft?.revision || !sync.idle || Date.now() - checked < 15_000) return;
      checked = Date.now();
      const unchanged = () => active && idle() && sync.idle && sync.current === draft;
      if ((await fetchRevision(draft.id)) <= draft.revision || !unchanged()) return;
      const stored = await fetchDraft(draft.id);
      if (!unchanged() || stored.revision <= draft.revision) return;
      load({ id: draftId.current, name: stored.name, content: stored.content, signedOriginal: null }, stored);
      setAccountSaved(true);
      setStatus('Taslağın hesabınızdaki son hâli açıldı');
    };
    window.document.addEventListener('visibilitychange', follow);
    window.addEventListener('focus', follow);
    // İki pencere yan yanayken odak değişmeden de öteki pencerenin yazdığı görünür.
    const onStorage = (event: StorageEvent) => {
      if (event.key === draftKey) follow();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      active = false;
      window.document.removeEventListener('visibilitychange', follow);
      window.removeEventListener('focus', follow);
      window.removeEventListener('storage', onStorage);
    };
  }, [draftKey, load, sync]);

  handleSyncRef.current = (event) => {
    if (event.type === 'saved') removeSaved(window.localStorage, recents, event.draft.id, event.snapshot);
    if (event.draft !== sync.current) return;
    if (event.draft.id !== draftId.current) {
      // Eskisi çöpte olduğu için yeni kimlik aldı; dosyası da artık bu belgeyi açar.
      linkFile(window.localStorage, owner, draftId.current, event.draft.id);
      draftId.current = event.draft.id;
    }
    const local = readDraft(draftKey);
    if (event.type === 'failed') {
      if (event.code === 'STORAGE_OFF') setAccountOn(false);
      else setStatus(localState.current === 'failed' ? `${event.message} Bu tarayıcıya da sığmadı. Belgeyi UDF olarak indirin.` : `${event.message} Taslak bu tarayıcıda duruyor.`);
      return;
    }
    if (event.replaced) setNotices(['Bu belge başka bir yerde de değiştirilmiş. Buradaki hâli kaydedildi; oradaki hâli Dosya > Taslaklarım > Sürümler’de duruyor.']);
    if (event.upToDate) {
      setAccountSaved(true);
      setStatus(`Taslak hesabınızda ${TIME.format(new Date(event.updatedAt))} itibarıyla kayıtlı`);
    }
    // Başka sekmenin yazdığı taslağa bu belgenin hesap bilgisi eklenmez.
    if (!local || local.savedAt !== seenDraft.current) return;
    writeDraft(draftKey, {
      ...local,
      // Buradaki hâl eskiyse sonraki açılışta hesaptaki alınır.
      account: { id: event.draft.id, revision: localState.current === 'failed' ? 0 : event.draft.revision, synced: event.upToDate },
    }, recents, trashed);
  };

  function currentContent(): JSONContent {
    return withPageData(readContent(), pageMetaRef.current, document?.content);
  }

  const saveDraft = useCallback(() => {
    // Taslak imzayı taşıyamaz; imzalı belge sessizce imzasız bir kopyaya dönüşmesin.
    if (document?.signedOriginal) {
      setStatus('İmzalı belgenin taslağı tutulmaz, aslı değişmedi');
      return;
    }
    if (draftTimer.current) window.clearTimeout(draftTimer.current);
    setAccountSaved(false);
    const save = () => {
      pendingDraft.current = null;
      const savedAt = new Date();
      const content = withPageData(readContent(), pageMetaRef.current, document?.content);
      const openedId = draftId.current;
      const account = canSaveToCase ? sync.queue({ name: nameRef.current.trim() || NEW_NAME, content }, openedId) : null;
      if (account) draftId.current = account.id;
      const write = (kept: JSONContent) => {
        const before = readDraft(draftKey);
        const sameDocument = Boolean(before?.id && [openedId, draftId.current].includes(documentId({ id: before.id, account: before.account })));
        // Başka sekmede yazılan belge kaybolmasın. Hesapta duran belge listeye ikinci kez eklenmez; gitmemiş olan, hesaba yazılınca listeden kalkar.
        // Araya başka sekme girdiyse bu belgeyi listeye o koymuş olabilir.
        if (maybeRecent.current || (before && before.savedAt !== seenDraft.current)) {
          maybeRecent.current = false;
          removeDocument(window.localStorage, recents, openedId);
          if (openedRecent.current) removeDocument(window.localStorage, recents, openedRecent.current);
        }
        // Aynı belgeyse öteki sekme kendi hâlini hesaba kendisi yollar, sürümlerde durur.
        const safe = sameDocument && (sameContent(before?.content, content) || (sync.enabled && navigator.onLine));
        if (before && before.savedAt !== seenDraft.current && !isBlank(before.content) && !before.account?.synced && !safe) {
          const link = sameDocument ? undefined : before.account;
          keepRecent(window.localStorage, recents, {
            id: sameDocument || !before.id ? crypto.randomUUID() : before.id,
            // Yalnız iki sekmede aynı anda yazılırsa olur; hangisi olduğu adından anlaşılsın.
            name: `${before.name.trim() || NEW_NAME}${sameDocument ? ' (öteki sekmedeki hâli)' : ''}`,
            content: before.content,
            savedAt: before.savedAt,
            ...(link ? { account: { id: link.id, revision: link.revision } } : {}),
          }, trashed);
        }
        const saved = writeDraft(draftKey, {
          id: draftId.current,
          name: nameRef.current,
          content: kept,
          savedAt: savedAt.toISOString(),
          ...(account ? { account: { id: account.id, revision: account.revision, synced: false } } : {}),
        }, recents, trashed);
        if (saved) seenDraft.current = savedAt.toISOString();
        if (saved && oldDocument.current === openedId) {
          oldDocument.current = null;
          removeOldDocument(window.localStorage, openedId);
        }
        localState.current = saved ? 'saved' : 'failed';
        if (saved) setStatus(`Taslak bu tarayıcıda ${TIME.format(savedAt)} itibarıyla kayıtlı`);
        else setStatus('Taslak bu tarayıcıya kaydedilemedi. Belgeyi UDF olarak indirin.');
      };
      const packed = packImages(content);
      storeTurn.current += 1;
      if (images.holds(packed.images)) {
        write(packed.content);
        return;
      }
      // Önce görseller yazılır; taslak olmayan görseli göstermesin.
      const turn = storeTurn.current;
      localState.current = 'saving';
      setStatus('Taslak kaydediliyor...');
      storing.current = images.keep(packed.images).then((held) => {
        if (turn === storeTurn.current) write(held ? packed.content : content);
      });
    };
    pendingDraft.current = save;
    draftTimer.current = window.setTimeout(save, 800);
  }, [canSaveToCase, document, draftKey, images, readContent, recents, sync, trashed]);

  useEffect(() => {
    if (!document?.edited) return;
    changedRef.current = true;
    saveDraft();
  }, [document, saveDraft]);

  /** Editör yeniden kurulmaz; önceki yazılanlar geri alınabilir kalır. */
  function changeLetterhead(next: Letterhead, message: string) {
    if (!document) return;
    const content = applyLetterhead(currentContent(), next) as JSONContent & { pageMeta: DocumentPageMeta };
    toolsRef.current?.setLetterhead(content.pageMeta);
    pageMetaRef.current = content.pageMeta;
    documentRef.current = { ...document, content, edited: true };
    setDocument(documentRef.current);
    announce(message);
  }

  const handleChange = useCallback(
    (doc: ProseMirrorNode) => {
      // Editör açılırken de haber verir; içerik aynıysa kullanıcı bir şey değiştirmemiştir.
      const same = docRef.current ? doc.eq(docRef.current) : JSON.stringify(doc.toJSON()) === JSON.stringify(contentRef.current);
      docRef.current = doc;
      if (same) return;
      docUnread.current = true;
      changedRef.current = true;
      setError('');
      saveDraft();
    },
    [saveDraft],
  );
  const handlePageMeta = useCallback(
    (meta: DocumentPageMeta | null) => {
      const previous = pageMetaRef.current;
      pageMetaRef.current = meta;
      if (previous === undefined || JSON.stringify(previous) === JSON.stringify(meta)) return;
      changedRef.current = true;
      saveDraft();
    },
    [saveDraft],
  );
  const handleReady = useCallback((editor: Editor) => {
    editorRef.current = editor;
    setComments(null);
    setSuggestions(null);
    setSuggestingState(false);
    setDictation(false);
    setReading(false);
    setIssue(null);
    contentRef.current = editor.getJSON();
    docRef.current = editor.state.doc;
    docUnread.current = false;
    setReadyEditor(editor);
  }, []);

  function buildUdfFile(): { file: File; warnings: string[] } {
    const fileName = `${sanitizeBaseName(name)}.udf`;
    if (document?.signedOriginal) return { file: new File([document.signedOriginal], fileName), warnings: [] };
    const result = exportUdfFromEditorJson(currentContent());
    if (!result.validation.ok) throw new Error('UDF oluşturulamadı. Belge yapısı doğrulanamadı.');
    return { file: new File([new Uint8Array(result.archive)], fileName), warnings: uniqueWarningMessages(result.warnings) };
  }

  /** Dışarı verilen dosya; yeniden açılınca bu belge sürer. */
  function buildLinkedUdf() {
    const built = buildUdfFile();
    if (!document?.signedOriginal) rememberFile(built.file);
    return built;
  }

  /** İndirmeyi engellemez, gözden kaçabilecek eksikleri uyarılara ekler. */
  function reviewMessages(): string[] {
    return checkDocument(mapEditorJsonToDocModel(currentContent())).map((issue) => issue.message);
  }

  function review() {
    const messages = reviewMessages();
    setNotices(messages);
    announce(messages.length ? `Kontrol edilecek ${messages.length} konu bulundu` : 'Kontrol tamam, eksik bulunmadı');
  }

  async function openTemplate(id: string) {
    const template = PETITIONS.find((item) => item.id === id);
    if (!template) return;
    const from = petitionCase.current;
    petitionCase.current = '';
    let content = template.content;
    let source = '';
    if (from) {
      setBusy(true);
      try {
        const local = localFiles?.find((item) => item.id === from);
        const fields = local ? caseFields(local) : canSaveToCase ? await fetchCaseFields(from) : null;
        if (fields) {
          content = fillTemplate(content, fields).content;
          source = `Dosyada kayıtlı bilgiler “${fields['dosya adı']}” dosyasından yazıldı, kontrol edin.`;
        }
      } catch {
        source = 'Dosya bilgileri alınamadı. “Eksik bilgiler” kartındaki “Dosyadan doldur” ile yeniden deneyin.';
      } finally {
        setBusy(false);
      }
    }
    replaceDocument(() => {
      setError('');
      setNotices([template.note, ...(source ? [source] : []), 'Metin genel bir taslaktır, kendi dosyanıza göre düzenleyin.']);
      // Belgenin anteti yeni dilekçede de kalır.
      show({ name: template.name, content: applyLetterhead(content, readLetterhead(currentContent())), signedOriginal: null, edited: true });
      openGaps();
    });
  }

  function openGaps() {
    setAssistant(null);
    setDictation(false);
    setComments(null);
    setSuggestions(null);
    setCheck(null);
    setGaps((open) => ({ key: (open?.key ?? 0) + 1 }));
  }

  function downloadUdf() {
    setError('');
    try {
      const { file, warnings } = buildLinkedUdf();
      triggerDownload(file.name, file);
      setNotices([
        ...(file.size > MAX_UDF_FILE_BYTES ? ['Bu UDF 16 MB’tan büyük, editör yeniden açamaz. Görselleri küçültün veya azaltın.'] : []),
        ...warnings,
        ...(document?.signedOriginal ? [] : reviewMessages()),
      ]);
      announce('UDF indirildi');
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'UDF oluşturulamadı.');
      return false;
    }
  }

  async function downloadWord() {
    setError('');
    setBusy(true);
    try {
      const { blob, warnings } = await createWord(currentContent(), name);
      triggerDownload(`${sanitizeBaseName(name)}.docx`, blob);
      rememberFile(blob);
      setNotices(warnings);
      announce('Word dosyası indirildi');
    } catch {
      setError('Word dosyası oluşturulamadı. Lütfen tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  }

  async function print() {
    setError('');
    setBusy(true);
    try {
      const { blob } = await createPdf(currentContent(), name);
      if (await printPdf(blob)) {
        setNotices(suggestionNotice());
        announce('Yazdırma penceresi açıldı');
        return;
      }
      triggerDownload(`${sanitizeBaseName(name)}.pdf`, blob);
      setNotices(['Bu tarayıcı belgeyi sayfadan yazdıramıyor. İndirilen PDF’i açıp oradan yazdırın.']);
    } catch {
      setError('Belge yazdırılamadı. PDF olarak indirip yazdırmayı deneyin.');
    } finally {
      setBusy(false);
    }
  }
  const printRef = useRef<() => void>(() => undefined);
  printRef.current = () => {
    if (!home && !locked && !window.document.querySelector('dialog[open]')) void print();
  };
  // Tarayıcının kendi yazdırması menüleri de basar ve yalnız ekranda görünen bölümü alır.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'p') return;
      event.preventDefault();
      printRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function keepAsTemplate() {
    setError('');
    const content = withoutComments(currentContent());
    if (isBlank(content)) {
      setError('Belge boş. Dilekçelerim’e eklemek için önce metin yazın veya bir dosya açın.');
      return;
    }
    const key = templatesKey(owner);
    const title = uniqueName(name.trim() || NEW_NAME, readDocuments(window.localStorage, key).map((item) => item.name));
    if (saveTemplate(window.localStorage, key, { id: crypto.randomUUID(), name: title, content, savedAt: new Date().toISOString() })) {
      announce(`“${title}” Dilekçelerim’e eklendi`);
      // Hesaba ulaşılamazsa dilekçe tarayıcıda durur, listeyi ilk açışta yeniden denenir.
      if (accountOn) void syncLibrary(window.localStorage, key, 'template').catch(() => undefined);
    } else setError('Dilekçe kaydedilemedi, tarayıcıda yer kalmamış. Dilekçelerim’den eski bir kaydı silin.');
  }

  async function downloadPdf() {
    setError('');
    setBusy(true);
    try {
      const { blob, warnings } = await createPdf(currentContent(), name);
      triggerDownload(`${sanitizeBaseName(name)}.pdf`, blob);
      setNotices(warnings);
      announce('PDF okuma kopyası indirildi');
    } catch {
      setError('PDF oluşturulamadı. Lütfen tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  }

  async function copyForUyap() {
    if (!editorRef.current) return;
    const result = await copyUyapCompatible(editorRef.current);
    if (result.ok) announce(result.mode === 'html' ? 'Kopyalandı. Word biçimi de alır, UYAP Editör yalnız metni alır. Biçim için UDF indirin.' : 'Düz metin olarak kopyalandı');
    else setError('Kopyalanamadı. Tarayıcının pano iznini kontrol edin.');
  }

  function askNoblerai() {
    setError('');
    const text = docModelToPlainText(mapEditorJsonToDocModel(currentContent())).trim();
    if (!text) {
      setError('Belge boş. Noblerai’ye sormak için önce metin yazın veya bir dosya açın.');
      return;
    }
    try {
      if (openWithDocument('/tools/hukuk-ai', name.trim() || NEW_NAME, text)) announce('Belge Noblerai’de açıldı, siz “Gönder”e basmadan gönderilmez');
      else setError('Noblerai’yi açmak için bu sitenin yeni sekme açmasına izin verin.');
    } catch {
      setError('Belge Noblerai’ye aktarılamadı. UDF olarak indirip Noblerai’ye ekleyin.');
    }
  }

  function openAssistant(start: AiAction | null = null) {
    if (!editorRef.current?.isEditable) return;
    setComments(null);
    setSuggestions(null);
    setDictation(false);
    setCheck(null);
    setGaps(null);
    setAssistant((open) => ({ key: (open?.key ?? 0) + 1, start }));
  }
  /** `active` verilirse o yorum, verilmezse yeni yorum yazma yeri öne çıkar. */
  function openComments(writing: boolean, active: string | null = null) {
    setAssistant(null);
    setDictation(false);
    setSuggestions(null);
    setCheck(null);
    setGaps(null);
    setComments((open) => ({ key: (open?.key ?? 0) + 1, writing, active }));
  }

  function toggleDictation() {
    if (!dictation) {
      setAssistant(null);
      setCheck(null);
      setComments(null);
    }
    setDictation(!dictation);
  }

  function changeMode(mode: EditorMode) {
    changeReading(mode === 'read');
    const editor = editorRef.current;
    const next = mode === 'suggest';
    if (editor && next !== suggesting) {
      setSuggesting(editor, next);
      setSuggestingState(next);
    }
    if (next) openSuggestions();
  }

  function openSuggestions(active: string | null = null) {
    setAssistant(null);
    setDictation(false);
    setComments(null);
    setCheck(null);
    setGaps(null);
    setSuggestions((open) => ({ key: (open?.key ?? 0) + 1, active }));
  }
  function openCheck(name: 'fixes' | 'aiSigns' | 'writing', all = false) {
    if (!editorRef.current || (name === 'fixes' && !editorRef.current.isEditable)) return;
    if (name === 'aiSigns' && editorRef.current.state.selection.empty) {
      announce('Önce yapay zekâ izi aranacak metni seçin');
      return;
    }
    setIssue(null);
    setAssistant(null);
    setDictation(false);
    setComments(null);
    setSuggestions(null);
    setGaps(null);
    // İkisi de sayfanın yanındaki aynı yeri kullanır.
    if (name === 'writing') styles.closePanel();
    setCheck((open) => ({ key: (open?.key ?? 0) + 1, name, all }));
  }

  /** Paylaşılan ve yazdırılan dosyada önerilerin kabul edilmiş sayıldığı söylenir. */
  function suggestionNotice(): string[] {
    return hasSuggestions(currentContent()) ? ['Belgede bekleyen öneriler var. Çıktıda eklenenler var, silinmesi önerilenler yok.'] : [];
  }

  function openBook() {
    if (!editorRef.current) return;
    // Tam ekran yalnız tıklamanın içinde istenebilir; tarayıcı izin vermezse okuma pencereyi kaplar.
    void window.document.documentElement.requestFullscreen?.().catch(() => undefined);
    setBook(true);
  }

  function changeReading(next: boolean) {
    // Belgeye yazan kartlar okuma modunda açık kalmasın.
    if (next) {
      setAssistant(null);
      setDictation(false);
      setGaps(null);
    }
    setReading(next);
  }

  async function shareFile(format: ShareFormat): Promise<File> {
    setNotices(suggestionNotice());
    if (format === 'udf') return buildLinkedUdf().file;
    const { blob } = format === 'pdf' ? await createPdf(currentContent(), name) : await createWord(currentContent(), name);
    return new File([blob], `${sanitizeBaseName(name)}.${format}`, { type: blob.type });
  }

  /** Üst menülerdeki ve sağ tık menüsündeki bütün araçlar. */
  function searchableTools(): SearchTool[] {
    const editor = editorRef.current;
    const tools = toolsRef.current;
    if (!editor || !tools) return [];
    const flatten = (items: Submenu['items'], place: string): SearchTool[] =>
      items.flatMap((item) => (!item || item === 'divider' ? [] : 'items' in item ? flatten(item.items, item.label) : [{ ...item, place }]));
    return [...buildMenus(tools).flatMap((menu) => flatten(menu.items, menu.label)), ...(editor.isEditable ? flatten(buildContextMenu(editor), 'Sağ tık') : [])];
  }

  function openFootnote(pos: number | null) {
    const editor = editorRef.current;
    if (!editor?.isEditable) return;
    if (pos === null && !editor.state.selection.$to.parent.inlineContent) {
      setError('Dipnot eklemek için imleci bir yazının içine koyun.');
      return;
    }
    setFootnote({ pos });
  }

  function openLink() {
    if (editorRef.current?.isEditable) setTool('link');
  }

  /** Seçili metin veya imleçteki sözcük; sözlükte aranacak kadar kısa değilse boştur. */
  function dictionaryWord(editor: Editor): string {
    const word = wordParts(editor.state).map(({ from, to }) => editor.state.doc.textBetween(from, to, ' ', ' ')).join(' ').replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
    return word.length <= 40 && word.split(/\s+/).length <= 3 ? word : '';
  }

  /** Sözü aynı eklerle eş anlamlısına çevirir; yazı biçimi korunur. */
  function replaceWord(editor: Editor, replacement: string) {
    const [first, ...others] = wordParts(editor.state);
    if (first && !others.length) {
      // Seçime giren boşluk ve noktalama yerinde kalır.
      const text = editor.state.doc.textBetween(first.from, first.to, ' ', ' ');
      const from = first.from + (/^[^\p{L}]*/u.exec(text)?.[0].length ?? 0);
      const to = first.to - (/[^\p{L}]*$/u.exec(text)?.[0].length ?? 0);
      applyFixes(editor, [{ from, to, replacement }]);
    }
    editor.view.focus();
  }

  function openDictionary(word: string) {
    if (word) window.open(dictionaryLink(word), '_blank', 'noopener,noreferrer');
  }

  const shortcutRef = useRef<(event: globalThis.KeyboardEvent) => boolean>(() => false);
  shortcutRef.current = (event) => {
    const editor = editorRef.current;
    if (homeRef.current || !editor || window.document.querySelector('dialog[open]')) return false;
    // Türkçe klavyede AltGr, Ctrl+Alt sayılır; harf yazmayı engellemesin.
    if (event.altKey && event.getModifierState('AltGraph')) return false;
    const key = `${event.altKey ? 'alt+' : ''}${event.shiftKey ? 'shift+' : ''}${event.altKey ? event.code.replace('Key', '').toLowerCase() : event.key.toLowerCase()}`;
    if (key === 'j') openAssistant();
    // Ctrl+K sitede arama açar; yalnız yazının içindeyken bağlantı ekler.
    else if (key === 'k' && editor.isEditable && editor.view.hasFocus()) openLink();
    else if (key === 'alt+m' && editor.isEditable) openComments(true);
    else if (key === 'shift+y') openDictionary(dictionaryWord(editor));
    else return false;
    return true;
  };
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && shortcutRef.current(event)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const openFootnoteRef = useRef(openFootnote);
  openFootnoteRef.current = openFootnote;
  useEffect(() => {
    const onOpen = (event: Event) => openFootnoteRef.current((event as CustomEvent<{ pos: number }>).detail.pos);
    const onKey = (event: globalThis.KeyboardEvent) => {
      // macOS'te ⌥ harfi değiştirir; bu yüzden tuşun yerine bakılır.
      if (event.code !== 'KeyF' || !event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey) || homeRef.current || window.document.querySelector('dialog[open]')) return;
      event.preventDefault();
      event.stopPropagation();
      openFootnoteRef.current(null);
    };
    window.addEventListener(OPEN_FOOTNOTE_EVENT, onOpen);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener(OPEN_FOOTNOTE_EVENT, onOpen);
      window.removeEventListener('keydown', onKey, true);
    };
  }, []);

  const nextIssueRef = useRef(nextIssue);
  nextIssueRef.current = nextIssue;
  const openFixesRef = useRef(() => openCheck('fixes'));
  openFixesRef.current = () => openCheck('fixes');
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'F7' || event.ctrlKey || event.metaKey || event.altKey || homeRef.current || window.document.querySelector('dialog[open]')) return;
      event.preventDefault();
      if (editorRef.current?.isEditable) (event.shiftKey ? openFixesRef : nextIssueRef).current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      // Türkçe klavyede "/" Shift ile yazılır; tuşun kendisi de kabul edilir.
      if (!event.altKey || event.ctrlKey || event.metaKey || !(event.key === '/' || event.code === 'Slash' || (event.shiftKey && event.code === 'Digit7'))) return;
      if (homeRef.current || window.document.querySelector('dialog[open]')) return;
      event.preventDefault();
      setTool('search');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  /** macOS sağ tıkta sözcüğü kendisi seçer, Ctrl ile tıklama da seçimi bozar; menü açılırken seçim yerinde kalsın. */
  function keepSelection(event: MouseEvent<HTMLDivElement>) {
    const secondary = event.button === 2 || (MOD === '⌘' && event.button === 0 && event.ctrlKey);
    if (!secondary || event.shiftKey || !editorRef.current?.view.dom.contains(event.target as Node)) return;
    event.preventDefault();
    event.stopPropagation();
  }

  function handleClick(event: MouseEvent<HTMLDivElement>) {
    // Önceki seçim editörde tıklamadan hemen sonra kalkar; tarayıcınınki günceldir.
    if (!editorRef.current || !window.getSelection()?.isCollapsed) return;
    const target = event.target as Element;
    const comment = target.closest('.doc-comment')?.getAttribute('data-comment');
    const suggestion = target.closest('[data-suggestion]')?.getAttribute('data-suggestion');
    if (comment) openComments(false, comment);
    else if (suggestion) openSuggestions(suggestion);
    else if (target.closest('.doc-issue')) {
      const at = editorRef.current.view.posAtCoords({ left: event.clientX, top: event.clientY });
      setIssue(at && issueAt(editorRef.current.state, at.pos));
    }
  }

  /** Yazının üzerinde sağ tık. Shift basılıyken ve dokunmatik ekranda tarayıcının kendi menüsü açılır. */
  function handleContextMenu(event: MouseEvent<HTMLDivElement>) {
    const editor = editorRef.current;
    if (!editor || event.shiftKey || !editor.view.dom.contains(event.target as Node) || window.matchMedia('(pointer: coarse)').matches) return;
    event.preventDefault();
    const at = editor.view.posAtCoords({ left: event.clientX, top: event.clientY });
    // Seçimin dışına tıklanınca imleç oraya gider; seçimin içindeyse seçim kalır. Tabloda seçili her hücre ayrı aralıktır.
    if (at && !editor.state.selection.ranges.some(({ $from, $to }) => at.pos >= $from.pos && at.pos <= $to.pos)) editor.chain().focus().setTextSelection(at.pos).run();
    else editor.view.focus();
    setContextMenu({ x: event.clientX, y: event.clientY });
  }

  async function paste(mode: PasteMode) {
    const editor = editorRef.current;
    if (!editor) return;
    try {
      const item = mode === 'plain' || mode === 'markdown' ? null : (await navigator.clipboard.read()).find((entry) => entry.types.includes('text/html'));
      const html = item ? await (await item.getType('text/html')).text() : '';
      const text = html ? '' : await navigator.clipboard.readText();
      editor.view.focus();
      if (html) {
        if (mode === 'merge') pasteMerged(editor, html);
        else editor.view.pasteHTML(html);
      } else if (!text) announce(`Panoda metin yok. Görsel yapıştırmak için ${MOD}V kullanın`);
      else if (mode === 'markdown') pasteMerged(editor, markdownToHtml(text), true);
      else editor.view.pasteText(text);
    } catch {
      setNotices([`Tarayıcı panoyu okumaya izin vermedi. Yapıştırmak için ${mode === 'full' ? `${MOD}V` : `${MOD}Shift+V`} tuşlarını kullanın.`]);
    }
  }

  async function copyMarkdown(editor: Editor) {
    const { selection, doc } = editor.state;
    // Hücre seçiminde her hücre ayrı aralıktır; içerikleri alt alta yazılır.
    const parts = selection.ranges.map(({ $from, $to }) => toMarkdown(doc.cut($from.pos, $to.pos).content.content.slice()));
    try {
      await navigator.clipboard.writeText(parts.filter(Boolean).join('\n\n'));
      announce('Seçim Markdown olarak kopyalandı');
    } catch {
      setError('Kopyalanamadı. Tarayıcının pano iznini kontrol edin.');
    }
  }

  function reportTable(result: TableResult, nothing: string) {
    if (result !== 'done') setNotices([result === 'merged' ? 'Birleştirilmiş hücresi olan tabloda bu işlem yapılamaz.' : nothing]);
  }

  function addContents() {
    const editor = editorRef.current;
    if (editor) announce(insertToc(editor) ? 'İçindekiler hazır. Başlıklar değişince kendiliğinden yenilenir' : 'Belgede başlık yok. Önce bölüm adlarına Başlık 1, 2 veya 3 stilini verin');
  }

  useEffect(() => {
    if (styles.panelOpen) setCheck((open) => (open?.name === 'writing' ? null : open));
  }, [styles.panelOpen]);

  function toggleSpelling() {
    setIssue(null);
    setSpelling(!spelling);
    saveProofingOn(window.localStorage, !spelling);
    announce(spelling ? 'Yazım denetimi kapatıldı' : 'Yazım denetimi açıldı');
  }

  function toggleStyle() {
    setIssue(null);
    setStyle(!style);
    saveStyleOn(window.localStorage, !style);
    announce(style ? 'Üslup önerileri kapatıldı' : 'Üslup önerileri açıldı');
  }

  useEffect(() => setOwnWords(readOwnWords(window.localStorage, owner)), [owner]);
  const refreshProofing = useCallback(() => {
    if (!readyEditor || readyEditor.isDestroyed) return;
    const on = spelling && !reading && !document?.signedOriginal;
    // Sözlük açılamazsa tarayıcının kendi denetimi devreye girer.
    readyEditor.view.dom.setAttribute('spellcheck', String(on && proofing.failed));
    setProofing(readyEditor, on && !proofing.failed ? proofing : null, (text, kind) => (kind === 'style' && !style) || skipIssue(text, kind as IssueKind, ownWords, ignoredIssues.current));
  }, [document, ownWords, proofing, readyEditor, reading, spelling, style]);
  useEffect(() => {
    proofing.onFail = refreshProofing;
    refreshProofing();
  }, [proofing, refreshProofing]);
  useEffect(() => () => proofing.stop(), [proofing]);

  function applyFix(found: FoundIssue, suggestion: string) {
    setIssue(null);
    if (editorRef.current) fixIssue(editorRef.current, found, suggestion);
  }

  function ignoreIssue(found: FoundIssue) {
    setIssue(null);
    ignoredIssues.current.add(`${found.kind}:${found.text}`);
    refreshProofing();
  }

  function addOwnWord(found: FoundIssue) {
    setIssue(null);
    const word = ownWord(found.text);
    const next = [...ownWords.filter((item) => item !== word), word];
    setOwnWords(next);
    announce(saveOwnWords(window.localStorage, owner, next) ? `“${word}” sözlüğünüze eklendi` : 'Sözlük bu tarayıcıya kaydedilemedi, söz yalnız şimdilik tanınıyor');
  }

  function nextIssue() {
    const editor = editorRef.current;
    if (!editor) return;
    if (!spelling) {
      announce('Yazım denetimi kapalı. Görmek için önce açın');
      return;
    }
    const found = selectNextIssue(editor);
    if (!found) announce(proofing.busy ? 'Belge denetleniyor, biraz sonra yeniden deneyin' : 'Yazım hatası veya öneri bulunmadı');
    // Kaydırma bitince yeri doğru okunsun.
    setIssue(null);
    if (found) window.requestAnimationFrame(() => setIssue(found));
  }

  function buildContextMenu(editor: Editor): Submenu['items'] {
    const readOnly = !editor.isEditable;
    const selected = !editor.state.selection.empty;
    const link = String(editor.getAttributes('link').href ?? '');
    const word = dictionaryWord(editor);
    const others = readOnly ? [] : synonyms(word);
    const { from, to } = editor.state.selection;
    const suggestion = listSuggestions(editor.state.doc).find((item) => item.from <= from && to <= item.to);
    const mistake = issueAt(editor.state, from);
    const run = () => editor.chain().focus();
    // Tarayıcı bu iki işlemi yalnız kendi komutuyla, biçimi koruyarak yapar.
    const clipboard = (command: 'cut' | 'copy') => {
      editor.view.focus();
      window.document.execCommand(command);
    };
    const mark = (label: string, name: string, shortcut: string, onSelect: () => void) => ({ label, checked: name === 'bold' ? isBold(editor) : editor.isActive(name), shortcut, onSelect });
    const align = (label: string, value: string) => ({ label, checked: editor.isActive({ textAlign: value }), onSelect: () => void run().setTextAlign(value).run() });
    const documentItems: Submenu['items'] = [
      { label: 'Kes', icon: Scissors, shortcut: `${MOD}X`, disabled: readOnly || !selected, onSelect: () => clipboard('cut') },
      { label: 'Kopyala', icon: Copy, shortcut: `${MOD}C`, disabled: !selected, onSelect: () => clipboard('copy') },
      { label: 'Markdown olarak kopyala', icon: FileCode2, disabled: !selected, onSelect: () => void copyMarkdown(editor) },
      { label: 'Yapıştır', icon: ClipboardPaste, shortcut: `${MOD}V`, disabled: readOnly, onSelect: () => void paste('full') },
      { label: 'Biçimsiz yapıştır', icon: ClipboardType, shortcut: `${MOD}Shift+V`, disabled: readOnly, onSelect: () => void paste('plain') },
      { label: 'Biçimi birleştirerek yapıştır', icon: ClipboardPaste, disabled: readOnly, onSelect: () => void paste('merge') },
      { label: 'Markdown’dan yapıştır', icon: FileCode2, disabled: readOnly, onSelect: () => void paste('markdown') },
      { label: 'Sil', icon: Trash2, disabled: readOnly || !selected, onSelect: () => void run().deleteSelection().run() },
      suggestion !== undefined && {
        label: 'Öneri',
        icon: FilePenLine,
        items: [
          { label: 'Öneriyi kabul et', icon: Check, disabled: readOnly, onSelect: () => resolveSuggestions(editor, true, suggestion.id) },
          { label: 'Öneriyi reddet', icon: X, disabled: readOnly, onSelect: () => resolveSuggestions(editor, false, suggestion.id) },
          { label: 'Bütün önerileri göster', icon: FilePenLine, onSelect: () => openSuggestions(suggestion.id) },
        ],
      },
      'divider',
      { label: 'Yorum yap', icon: MessageSquareText, shortcut: MOD === '⌘' ? '⌘⌥M' : 'Ctrl+Alt+M', disabled: readOnly, onSelect: () => openComments(true) },
      link
        ? {
            label: 'Bağlantı',
            icon: Link2,
            items: [
              { label: 'Bağlantıyı aç', icon: ExternalLink, onSelect: () => void window.open(link, '_blank', 'noopener,noreferrer') },
              { label: 'Bağlantıyı düzenle...', icon: Link2, shortcut: `${MOD}K`, disabled: readOnly, onSelect: openLink },
              { label: 'Bağlantıyı kaldır', icon: Unlink, disabled: readOnly, onSelect: () => void run().extendMarkRange('link').unsetLink().run() },
            ],
          }
        : { label: 'Bağlantı ekle...', icon: Link2, shortcut: `${MOD}K`, disabled: readOnly, onSelect: openLink },
      'divider',
      { label: 'Çeviri', icon: Languages, disabled: readOnly, items: TRANSLATIONS.map((action) => ({ label: AI_ACTIONS[action].label, onSelect: () => openAssistant(action) })) },
      { label: word ? `Sözlükte ara: “${word}”` : 'Sözlükte ara', icon: BookOpenText, shortcut: word.length > 7 ? undefined : `${MOD}Shift+Y`, disabled: !word, onSelect: () => openDictionary(word) },
      {
        label: 'Yazım önerileri',
        icon: SpellCheck,
        items: [
          { label: 'Sonraki yazım hatası veya öneri', icon: SpellCheck, shortcut: 'F7', disabled: readOnly, onSelect: nextIssue },
          { label: selected ? 'Seçili metni düzelt (yapay zekâsız)' : 'Bu paragrafı düzelt (yapay zekâsız)', icon: SpellCheck, shortcut: 'Shift+F7', disabled: readOnly, onSelect: () => openCheck('fixes') },
          { label: selected ? 'Seçili metnin yazımını AI ile düzelt' : 'Bu paragrafın yazımını AI ile düzelt', icon: WandSparkles, disabled: readOnly, onSelect: () => openAssistant('fix') },
        ],
      },
      { label: 'Yazım denetimi', ...(spelling ? { checked: true } : { icon: SpellCheck }), disabled: readOnly, onSelect: toggleSpelling },
      { label: 'Seçili metinde yapay zekâ izi ara', icon: ScanSearch, disabled: !selected, onSelect: () => openCheck('aiSigns') },
      'divider',
      { label: 'Paragraf ayarları...', icon: Pilcrow, disabled: readOnly, onSelect: () => setTool('paragraph') },
      {
        label: 'Biçim seçenekleri',
        icon: Type,
        disabled: readOnly,
        items: [
          mark('Kalın', 'bold', `${MOD}B`, () => toggleBold(editor)),
          mark('İtalik', 'italic', `${MOD}I`, () => void run().toggleItalic().run()),
          mark('Altı çizili', 'underline', `${MOD}U`, () => void run().toggleUnderline().run()),
          mark('Üstü çizili', 'strike', MOD === '⌘' ? '⌘⇧X' : 'Alt+Shift+5', () => void run().toggleStrike().run()),
          mark('Üst simge', 'superscript', `${MOD}.`, () => void run().unsetSubscript().toggleSuperscript().run()),
          mark('Alt simge', 'subscript', `${MOD},`, () => void run().unsetSuperscript().toggleSubscript().run()),
          'divider',
          align('Sola hizala', 'left'),
          align('Ortala', 'center'),
          align('Sağa hizala', 'right'),
          align('İki yana yasla', 'justify'),
          'divider',
          ...TEXT_CASES.map((item) => ({ label: item.label, icon: CaseSensitive, onSelect: () => void changeSelectedCase(editor, item.id) })),
        ],
      },
      { label: 'Biçimi temizle', icon: RemoveFormatting, shortcut: MOD === '⌘' ? '⌘\\' : 'Ctrl+Boşluk', disabled: readOnly, onSelect: () => clearFormatting(editor) },
      'divider',
      {
        label: 'Hazır paragraf',
        icon: BookOpenText,
        items: [
          { label: 'Hazır paragraf ekle...', icon: BookOpenText, disabled: readOnly, onSelect: () => setTool('paragraphs') },
          { label: 'Hazır paragraflarıma kaydet...', icon: Save, disabled: !selected, onSelect: () => setTool('saveParagraph') },
        ],
      },
      editor.isActive('table') &&
        !readOnly && {
          label: 'Tablo',
          icon: Table2,
          items: [
            { label: 'Üste satır ekle', onSelect: () => insertBeside(editor, 'above') },
            { label: 'Alta satır ekle', onSelect: () => insertBeside(editor, 'below') },
            { label: 'Sola sütun ekle', onSelect: () => insertBeside(editor, 'left') },
            { label: 'Sağa sütun ekle', onSelect: () => insertBeside(editor, 'right') },
            'divider',
            { label: 'Hücreleri birleştir', disabled: !editor.can().mergeCells(), onSelect: () => void run().mergeCells().run() },
            { label: 'Hücreyi böl', disabled: !editor.can().splitCell(), onSelect: () => void run().splitCell().run() },
            'divider',
            { label: 'Satırı sil', icon: Trash2, onSelect: () => void run().deleteRow().run() },
            { label: 'Sütunu sil', icon: Trash2, onSelect: () => void run().deleteColumn().run() },
            { label: 'Tabloyu sil', icon: Trash2, onSelect: () => void run().deleteTable().run() },
            'divider',
            { label: 'Bu sütuna göre sırala', icon: ArrowDownAZ, onSelect: () => reportTable(sortTable(editor), 'Sıralanacak satır yok.') },
            { label: 'Toplam satırı ekle', icon: Sigma, onSelect: () => reportTable(addTotalRow(editor), 'Toplanacak sayı sütunu bulunamadı.') },
          ],
        },
    ];
    // Altı çizili yerde öneriler Word'deki gibi menünün başında durur.
    const corrections: Submenu['items'] =
      mistake && !readOnly
        ? [
            ...mistake.suggestions.slice(0, 3).filter((item) => /\p{L}/u.test(item)).map((item) => ({ label: item, icon: Check, onSelect: () => applyFix(mistake, item) })),
            { label: 'Hatayı göster', icon: SpellCheck, onSelect: () => setIssue(mistake) },
            { label: 'Yoksay', icon: EyeOff, onSelect: () => ignoreIssue(mistake) },
            mistake.kind === 'spelling' && { label: 'Sözlüğüme ekle', icon: BookOpenText, onSelect: () => addOwnWord(mistake) },
            'divider',
          ]
        : [];
    return [
      ...corrections,
      others.length > 0 && { label: 'Eş anlamlısı', icon: Replace, items: others.map((other) => ({ label: other, onSelect: () => replaceWord(editor, other) })) },
      { label: 'AI', icon: WandSparkles, disabled: readOnly, items: EDIT_ACTION_IDS.map((action) => ({ label: AI_ACTIONS[action].label, icon: PenTool, onSelect: () => openAssistant(action) })) },
      { label: 'Belge', icon: FileText, items: documentItems },
    ];
  }

  async function makeEditableCopy() {
    if (!document?.signedOriginal) return;
    const open = document;
    const id = documentOfFile(window.localStorage, owner, await fileIdentity(owner, document.signedOriginal, 'kopya'));
    const fresh = () => show({ name: `${name} (kopya)`, content: open.content, signedOriginal: null });
    if (documentRef.current !== open || (await resume(id, () => replaceDocument(fresh)))) return;
    show({ id, name: `${name} (kopya)`, content: open.content, signedOriginal: null });
    setNotices(['Bu kopya imzasızdır. UYAP’a göndermeden önce yeniden imzalayın.']);
  }

  function openScanOriginal() {
    if (!document?.scan) return;
    const url = URL.createObjectURL(document.scan);
    window.open(url, '_blank', 'noopener');
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  function openAny(file: File) {
    void (isScanFile(file.name) ? openScanned(file) : openFile(file));
  }

  /** Görsel seçildiyse yazısı kendiliğinden okunmaz, önce sorulur. */
  function openPicked(file: File) {
    if (isImageFile(file)) setPickedImage(file);
    else replaceDocument(() => openAny(file));
  }

  const canInsertImage = () => Boolean(!homeRef.current && editorRef.current?.isEditable && toolsRef.current);

  async function placeImage(file: File) {
    if (canInsertImage()) return toolsRef.current!.insertImageFiles([file]);
    setBusy(true);
    try {
      const { src } = await prepareImage(file);
      replaceDocument(() => {
        setNotices([]);
        setError('');
        show({ name: file.name.replace(/\.[^.]+$/, '') || NEW_NAME, content: { type: 'doc', content: [{ type: 'image', attrs: { src } }, ...EMPTY_CONTENT.content!] }, signedOriginal: null, edited: true });
      });
    } catch (cause) {
      setError(cause instanceof ImageFileError ? cause.message : 'Görsel eklenemedi.');
    } finally {
      setBusy(false);
    }
  }

  /** Belgenin içinde taşınan görsel veya açık pencereye bırakılan dosya bu sayfanın işi değildir. */
  const foreignDrag = (event: DragEvent) =>
    !event.dataTransfer.types.includes('Files') || Boolean(editorRef.current?.view.dragging) || (event.target instanceof Element && Boolean(event.target.closest('dialog, [role="dialog"], [data-file-drop]')));

  function handleDrop(event: DragEvent) {
    setDragging(false);
    if (foreignDrag(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (busy) return;
    const plan = planDrop(Array.from(event.dataTransfer.files), { editing: !home && entered, locked: !canInsertImage(), opens: (file) => isOpenableFile(file) || isScanFile(file) });
    if (plan.kind === 'insert') void toolsRef.current?.insertImageFiles(plan.images, { left: event.clientX, top: event.clientY });
    else if (plan.kind === 'open') replaceDocument(() => openAny(plan.file));
    else if (plan.kind === 'ask') setPickedImage(plan.image);
    else setError(plan.reason === 'locked' ? 'Bu belge şu an salt okunur, görsel eklenemez. Önce düzenleme moduna geçin.' : 'Bu dosya türü açılamaz. UDF, Word, PDF veya görsel bırakın.');
  }

  const guest = useGuest();
  const { settings: personal } = usePersonalization();
  // Büro hesabı yoksa bilgiler bu tarayıcıdaki dosyalardan gelir.
  const localFiles = canSaveToCase ? undefined : guest?.files().map((item) => ({ ...item, lawyerAddress: personal.card.address }));
  const canFill = canSaveToCase || Boolean(localFiles?.length);
  const signed = Boolean(document?.signedOriginal);
  const statusText = busy ? (scanStop && status) || 'Hazırlanıyor...' : status;
  const locked = busy || !document;

  function newDocument() {
    replaceDocument(() => {
      setNotices([]);
      setError('');
      show({ name: NEW_NAME, content: EMPTY_CONTENT, signedOriginal: null });
    });
  }

  function showDraft(stored: StoredDraft, oldVersion = false) {
    replaceDocument(() => {
      setNotices([]);
      setError('');
      show({ name: stored.name, content: stored.content, signedOriginal: null, edited: true }, stored, oldVersion);
      announce(oldVersion ? 'Eski sürüm açıldı, önceki hâli de sürümlerde durur' : 'Taslak açıldı');
    });
  }

  async function openAccountDraft(id: string) {
    setError('');
    setBusy(true);
    try {
      showDraft(await fetchDraft(id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Taslak açılamadı.');
    } finally {
      setBusy(false);
    }
  }

  function forgetDraft(id: string) {
    sync.forget(id);
    const local = readDraft(draftKey);
    unlinkAccount(window.localStorage, recents, id);
    if (local?.account?.id === id) writeDraft(draftKey, { ...local, account: undefined }, recents, trashed);
  }

  async function openStored(listed: BrowserDocument, place: 'browser' | 'old' | 'template') {
    // Liste açıldıktan sonra öteki sekme belgeyi değiştirmiş olabilir; ikinci bir belge doğmasın.
    const item = (place === 'browser' && readDocuments(window.localStorage, recents).find(({ id }) => id === listed.id)) || listed;
    const moved = place === 'browser' && item === listed ? await findSaved(documentId(listed)) : null;
    const { content, missing } = await restoreImages(item.content);
    replaceDocument(() => {
      setNotices([]);
      setError('');
      oldDocument.current = place === 'old' ? item.id : null;
      if (place === 'browser') showSaved(item.id, moved ?? { name: item.name, content, missing, draft: item.account ?? null, recent: item.id });
      else show({ ...(place === 'template' ? {} : { id: item.id }), name: item.name, content, signedOriginal: null, edited: true });
    });
  }

  function continueDocument() {
    enterEditor();
    if (!window.matchMedia('(pointer: coarse)').matches) window.requestAnimationFrame(focusEditor);
  }

  /** Giriş ekranı her açılışta son hâli okur; o sırada belge değişmez. */
  const homeDocument = useMemo<CurrentDocument | null>(() => {
    if (!home || !document) return null;
    const content = readContent();
    if (!document.signedOriginal && isBlank(content)) return null;
    const stored = readDraft(draftKey);
    return { id: draftId.current, name: nameRef.current.trim() || NEW_NAME, content, savedAt: stored?.id && documentId({ id: stored.id, account: stored.account }) === draftId.current ? stored.savedAt : new Date().toISOString() };
  }, [document, draftKey, home, readContent]);

  function buildMenus(tools: SimpleEditorTools): Menu[] {
    const { editor, readOnly } = tools;
    const run = () => editor?.chain().focus();
    const today = new Date();
    const sheet = editor ? editorSheet(editor) : [];
    const textStyle = editor ? activeStyle(editor.state, sheet).id : null;
    return [
      {
        label: 'Dosya',
        items: [
          { label: 'Giriş ekranı', icon: House, onSelect: goHome },
          'divider',
          { label: 'Yeni belge', icon: FilePlus2, disabled: busy, onSelect: newDocument },
          { label: 'Dosya aç...', icon: FolderOpen, disabled: busy, onSelect: () => fileInputRef.current?.click() },
          accountOn && { label: 'Taslaklarım', icon: FileClock, disabled: busy, onSelect: () => setTool('drafts') },
          { label: 'Önceki belgeler', icon: History, disabled: busy, onSelect: () => setTool('recent') },
          'divider',
          { label: 'Kaydet', icon: Save, shortcut: `${MOD}S`, disabled: locked, onSelect: saveDraft },
          { label: 'UDF indir', icon: Download, disabled: locked, onSelect: downloadUdf },
          { label: 'PDF indir', icon: FileText, disabled: locked, onSelect: () => void downloadPdf() },
          { label: 'Word indir', icon: FileType2, disabled: locked, onSelect: () => void downloadWord() },
          { label: 'Paylaş...', icon: Share2, disabled: locked, onSelect: () => setTool('share') },
          { label: 'Yazdır', icon: Printer, shortcut: `${MOD}P`, disabled: locked, onSelect: () => void print() },
          { label: 'Toplu PDF', icon: Files, disabled: busy, onSelect: () => setTool('batch') },
          canSaveToCase && 'divider',
          canSaveToCase && { label: 'Davaya kaydet', icon: Save, disabled: locked, onSelect: () => setSavingToCase(true) },
          canSaveToCase && { label: 'Davaya toplu ekle', icon: FolderInput, disabled: busy, onSelect: () => setTool('bulk') },
        ],
      },
      {
        label: 'Düzenle',
        items: [
          { label: 'Geri al', icon: Undo2, shortcut: `${MOD}Z`, disabled: readOnly || !editor?.can().undo(), onSelect: () => run()?.undo().run() },
          { label: 'Yinele', icon: Redo2, shortcut: `${MOD}Y`, disabled: readOnly || !editor?.can().redo(), onSelect: () => run()?.redo().run() },
          'divider',
          { label: 'Tümünü seç', icon: TextSelect, shortcut: `${MOD}A`, onSelect: () => run()?.selectAll().run() },
          { label: 'UYAP için kopyala', icon: Copy, disabled: locked, onSelect: () => void copyForUyap() },
          { label: 'Biçimsiz yapıştır', icon: ClipboardType, shortcut: `${MOD}Shift+V`, disabled: readOnly, onSelect: () => void paste('plain') },
          { label: 'Bul ve değiştir', icon: Search, shortcut: `${MOD}F`, onSelect: tools.find },
        ],
      },
      {
        label: 'Görünüm',
        items: [
          { label: 'Kitap gibi oku (tam ekran)', icon: BookOpen, disabled: !editor, onSelect: openBook },
          { label: 'Okuma modu', checked: reading, disabled: signed, onSelect: () => changeMode(reading ? 'edit' : 'read') },
          { label: 'Öneri modu', checked: suggesting && !reading, disabled: signed, onSelect: () => changeMode(suggesting && !reading ? 'edit' : 'suggest') },
          { label: 'Önerileri göster', checked: Boolean(suggestions), onSelect: () => (suggestions ? setSuggestions(null) : openSuggestions()) },
          { label: 'Ana hattı göster', checked: tools.showOutline, onSelect: () => tools.setShowOutline(!tools.showOutline) },
          { label: 'Cetveli göster', checked: tools.showRuler, onSelect: () => tools.setShowRuler(!tools.showRuler) },
          { label: 'Yorumları göster', checked: Boolean(comments), onSelect: () => (comments ? setComments(null) : openComments(false)) },
          'divider',
          { label: 'Ekrana sığdır', checked: tools.zoom === null, onSelect: () => tools.setZoom(null) },
          ...ZOOM_STEPS.map((step) => ({ label: `%${step}`, checked: tools.zoom === step, onSelect: () => tools.setZoom(step) })),
        ],
      },
      {
        label: 'Ekle',
        items: [
          { label: 'Tablo (3 × 3)', icon: Table2, disabled: readOnly, onSelect: tools.insertTable },
          { label: 'Excel’den tablo...', icon: FileSpreadsheet, disabled: readOnly, onSelect: () => setTool('spreadsheet') },
          { label: 'Görsel', icon: ImagePlus, disabled: readOnly, onSelect: tools.insertImage },
          { label: 'Hazır paragraf...', icon: BookOpenText, disabled: readOnly, onSelect: () => setTool('paragraphs') },
          { label: 'Kanun maddesi...', icon: Scale, disabled: readOnly, onSelect: () => setTool('laws') },
          { label: 'Dipnot...', icon: Asterisk, shortcut: MOD === '⌘' ? '⌘⌥F' : 'Ctrl+Alt+F', disabled: readOnly, onSelect: () => openFootnote(null) },
          { label: editor && hasToc(editor.state.doc) ? 'İçindekileri yenile' : 'İçindekiler', icon: TableOfContents, disabled: readOnly, onSelect: addContents },
          { label: 'Kaynakça...', icon: LibraryBig, disabled: readOnly, onSelect: () => setTool('bibliography') },
          { label: 'Ekler (Ek-1, Ek-2)...', icon: Paperclip, disabled: readOnly || locked, onSelect: () => setTool('exhibits') },
          { label: 'Yeni sayfa', icon: SeparatorHorizontal, disabled: readOnly, shortcut: `${MOD}Enter`, onSelect: tools.insertPageBreak },
          'divider',
          ...[SHORT_DATE, LONG_DATE].map((format) => ({
            label: `Bugünün tarihi: ${format.format(today)}`,
            icon: CalendarDays,
            disabled: readOnly,
            onSelect: () => editor && insertPlainText(editor, format.format(today)),
          })),
          { label: 'Bağlantı...', icon: Link2, shortcut: `${MOD}K`, disabled: readOnly, onSelect: openLink },
          { label: 'Yorum', icon: MessageSquareText, shortcut: MOD === '⌘' ? '⌘⌥M' : 'Ctrl+Alt+M', disabled: readOnly, onSelect: () => openComments(true) },
          'divider',
          { label: 'Antet, altbilgi ve sayfa numarası', icon: PanelTop, disabled: locked || signed || reading, onSelect: () => setTool('letterhead') },
        ],
      },
      {
        label: 'Biçim',
        items: [
          { label: 'Paragraf ayarları...', icon: Pilcrow, disabled: readOnly, onSelect: () => setTool('paragraph') },
          { label: 'Üst simge', icon: Superscript, shortcut: `${MOD}.`, disabled: readOnly, onSelect: () => run()?.unsetSubscript().toggleSuperscript().run() },
          { label: 'Alt simge', icon: Subscript, shortcut: `${MOD},`, disabled: readOnly, onSelect: () => run()?.unsetSuperscript().toggleSubscript().run() },
          { label: 'Biçimi temizle', icon: RemoveFormatting, shortcut: MOD === '⌘' ? '⌘\\' : 'Ctrl+Boşluk', disabled: readOnly, onSelect: () => editor && clearFormatting(editor) },
          'divider',
          ...TEXT_CASES.map((item) => ({ label: item.label, icon: CaseSensitive, disabled: readOnly, onSelect: () => editor && changeSelectedCase(editor, item.id) })),
          'divider',
          ...(editor ? galleryStyles(sheet, countStyles(editor.state.doc, sheet)) : []).map((style) => ({ label: style.name, checked: style.id === textStyle, shortcut: style.shortcuts[0] && shortcutLabel(style.shortcuts[0]), disabled: readOnly, onSelect: () => styles.apply(style.id) })),
          'divider',
          { label: 'Yeni stil oluştur...', icon: Plus, disabled: readOnly, onSelect: () => styles.edit(null) },
          { label: 'Stil paneli', shortcut: shortcutLabel('Mod-Alt-Shift-S'), checked: styles.panelOpen, onSelect: styles.togglePanel },
          { label: 'Stil yöneticisi...', icon: ArrowRightLeft, onSelect: () => setTool('styleManager') },
        ],
      },
      {
        label: 'Sayfa',
        items: [
          { label: 'Dikey', checked: tools.orientation === 'portrait', disabled: readOnly, onSelect: () => tools.setOrientation('portrait') },
          { label: 'Yatay', checked: tools.orientation === 'landscape', disabled: readOnly, onSelect: () => tools.setOrientation('landscape') },
          'divider',
          { label: 'Normal kenar boşluğu', checked: !tools.customMargins && tools.margin === 'normal', disabled: readOnly, onSelect: () => tools.setMargin('normal') },
          { label: 'Dar kenar boşluğu', checked: !tools.customMargins && tools.margin === 'narrow', disabled: readOnly, onSelect: () => tools.setMargin('narrow') },
          { label: 'Geniş kenar boşluğu', checked: !tools.customMargins && tools.margin === 'wide', disabled: readOnly, onSelect: () => tools.setMargin('wide') },
          { label: 'Kenar boşluklarını ayarla...', icon: Ruler, disabled: readOnly, onSelect: () => setTool('margins') },
        ],
      },
      {
        label: 'Dilekçeler',
        items: [
          ...FREQUENT_PETITIONS.map((template) => ({ label: template.name, icon: FileText, disabled: locked, onSelect: () => void openTemplate(template.id) })),
          { label: `Bütün hazır dilekçeler (${PETITIONS.length})...`, icon: Search, disabled: locked, onSelect: () => setTool('petitions') },
          'divider',
          { label: 'Dilekçelerim', icon: FolderOpen, disabled: locked, onSelect: () => setTool('templates') },
          { label: 'Bu belgeyi Dilekçelerim’e ekle', icon: LayoutTemplate, disabled: locked, onSelect: keepAsTemplate },
          'divider',
          { label: 'Eksik bilgileri tamamla', icon: ListChecks, disabled: readOnly, onSelect: openGaps },
          canFill && { label: 'Dosyadan doldur', icon: WandSparkles, disabled: locked || signed || reading, onSelect: () => setTool('fill') },
        ],
      },
      {
        label: 'Araçlar',
        items: [
          { label: 'Noblerai ile düzelt', icon: WandSparkles, shortcut: `${MOD}J`, disabled: readOnly, onSelect: () => openAssistant() },
          { label: 'Noblerai’ye sor', icon: PenTool, disabled: locked, onSelect: askNoblerai },
          'divider',
          DICTATION_READY && { label: 'Sesle yaz', icon: Mic, disabled: readOnly, onSelect: toggleDictation },
          { label: 'Yazım denetimi', ...(spelling ? { checked: true } : { icon: SpellCheck }), disabled: signed, onSelect: toggleSpelling },
          { label: 'Üslup önerileri', ...(style ? { checked: true } : { icon: Type }), disabled: signed || !spelling, onSelect: toggleStyle },
          { label: 'Metni düzelt (yapay zekâsız)', icon: SpellCheck, shortcut: 'Shift+F7', disabled: readOnly, onSelect: () => openCheck('fixes') },
          { label: 'Sonraki yazım hatası veya öneri', icon: SpellCheck, shortcut: 'F7', disabled: readOnly, onSelect: nextIssue },
          { label: 'Yazı özeti', icon: Gauge, disabled: locked, onSelect: () => openCheck('writing') },
          ownWords.length > 0 && { label: `Sözlüğümü boşalt (${ownWords.length} söz)`, icon: BookOpenText, onSelect: () => setTool('clearWords') },
          'divider',
          { label: 'Araç ara', icon: Search, shortcut: MOD === '⌘' ? '⌥/' : 'Alt+/', onSelect: () => setTool('search') },
          { label: 'Kontrol et', icon: ListChecks, disabled: locked, onSelect: review },
          { label: 'Seçili metinde yapay zekâ izi ara', icon: ScanSearch, disabled: locked, onSelect: () => openCheck('aiSigns') },
          { label: 'Bilgi gizle', icon: EyeOff, disabled: locked, onSelect: () => setTool('mask') },
          { label: 'Karşılaştır', icon: GitCompare, disabled: locked, onSelect: () => setTool('compare') },
          'divider',
          { label: 'Klavye kısayolları', icon: Keyboard, onSelect: () => setTool('shortcuts') },
          {
            label: 'Gizlilik ve PDF hakkında',
            icon: Info,
            onSelect: () =>
              setNotices([
                'UDF, Word ve tarama açma, PDF’e çevirme cihazınızda yapılır. PDF okuma kopyasıdır, imzalı evrakın yerini tutmaz.',
                'Yazım denetimi, üslup önerileri ve yapay zekâ izi araması tarayıcınızda yapılır, metin hiçbir yere gönderilmez. Sözlük: Turkspell (TDK Yazım Kılavuzu 2026).',
                'Ekrandaki sayfa araları yaklaşıktır. UYAP Editör yazı tipine göre birkaç satır farklı bölebilir.',
                ...(accountOn ? ['Düzenlediğiniz belgelerin taslağı hesabınızda saklanır, “Taslaklarım”dan silebilirsiniz.'] : []),
              ]),
          },
        ],
      },
    ];
  }

  const notes = (
    <div className="max-h-[35dvh] shrink-0 divide-y divide-[var(--border)] overflow-y-auto border-t border-[var(--border)] empty:hidden">
      {error && (
        <div role="alert" className="flex items-start justify-between gap-3 bg-red-50 px-4 py-2 text-sm text-red-800">
          <p>{error}</p>
          <button type="button" aria-label="Hatayı kapat" onClick={() => setError('')}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {signed && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2 text-sm bg-amber-50 text-amber-900">
          <div className="min-w-0 space-y-1">
            <p>Bu belge elektronik imzalı. Aslı bozulmasın diye salt okunur açıldı.</p>
            <SignatureList signatures={document?.signatures ?? []} />
          </div>
          <Button variant="outline" size="sm" onClick={makeEditableCopy}>
            Düzenlemek için kopya oluştur
          </Button>
        </div>
      )}
      {previousLetterhead && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2 text-sm">
          <p className="min-w-0">Belgenin anteti değişti.</p>
          <span className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                changeLetterhead(previousLetterhead, 'Önceki antet geri geldi');
                setPreviousLetterhead(null);
              }}
            >
              Anteti geri al
            </Button>
            <button type="button" aria-label="Antet bildirimini kapat" onClick={() => setPreviousLetterhead(null)}>
              <X className="h-4 w-4" />
            </button>
          </span>
        </div>
      )}
      {document?.scan && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-2 text-sm">
          <p className="min-w-0 break-words">Metin “{document.scan.name}” dosyasından okundu.</p>
          <Button variant="outline" size="sm" onClick={openScanOriginal}>
            Aslını yeni sekmede aç
          </Button>
        </div>
      )}
      {notices.length > 0 && (
        <div className="flex items-start justify-between gap-3 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          {notices.length === 1 ? (
            <p>{notices[0]}</p>
          ) : (
            <ul className="list-disc pl-5">
              {notices.map((notice) => (
                <li key={notice}>{notice}</li>
              ))}
            </ul>
          )}
          {original && original.key === document?.key && (
            <button type="button" className="shrink-0 font-medium underline" onClick={original.open}>
              Dosyadaki hâlini aç
            </button>
          )}
          <button type="button" aria-label="Uyarıları kapat" onClick={() => setNotices([])}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      <p role="status" className="truncate px-4 py-1 text-xs text-[var(--secondary)] empty:hidden md:hidden">
        {statusText}
      </p>
    </div>
  );

  const header = (tools: SimpleEditorTools) => (
    <header className="flex shrink-0 items-start gap-2 px-2 pb-1.5 pt-2 max-md:pl-14 sm:px-3">
      <button
        type="button"
        aria-label="Giriş ekranına dön"
        title="Giriş ekranı: bütün belgeleriniz"
        className="mt-0.5 inline-flex h-10 w-9 shrink-0 items-center justify-center rounded-md text-white [background:var(--ink-accent,#1a4447)] hover:opacity-90"
        onClick={goHome}
      >
        <House className="h-5 w-5" aria-hidden />
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <input
            aria-label="Belge adı"
            title="Belge adını değiştir"
            placeholder="Belge adı"
            value={name}
            maxLength={160}
            // Genişliği ada göre ayarlanır; kayıt durumu hemen yanında durur.
            style={{ width: `calc(${Math.min(Math.max(name.length, 8), 60) * 0.88}ch + 1.25rem)` }}
            className="!h-8 !min-h-0 min-w-0 max-w-full truncate !rounded-md !border !border-transparent !bg-transparent !px-2 !py-0 text-lg text-[var(--text)] hover:!border-[var(--border)] focus:!border-[var(--focus-ring,var(--primary))] focus:outline-none"
            onChange={(event) => {
              setName(event.target.value);
              if (!signed) saveDraft();
            }}
          />
          <span role="status" title={status} className="hidden min-w-0 flex-1 truncate text-xs text-[var(--secondary)] md:block">
            {statusText}
          </span>
        </div>
        <MenuBar menus={buildMenus(tools)} />
      </div>
      <div className="flex shrink-0 items-center gap-2 pt-0.5">
        {scanStop && (
          <Button size="sm" variant="outline" onClick={() => scanStop.abort()}>
            Durdur
          </Button>
        )}
        <span className="hidden items-center min-[1200px]:flex">
          <Button variant="ghost" size="sm" aria-label="Araç ara" title={`Araç ara (${MOD === '⌘' ? '⌥' : 'Alt+'}/)`} className="!px-2" onClick={() => setTool('search')}>
            <Search className="h-5 w-5" />
          </Button>
          <Button variant="ghost" size="sm" aria-label="Önceki sürüm ve belgeler" title={accountOn ? 'Taslaklar ve önceki sürümler' : 'Önceki belgeler'} disabled={busy} className="!px-2" onClick={() => setTool(accountOn ? 'drafts' : 'recent')}>
            <History className="h-5 w-5" />
          </Button>
          <Button variant="ghost" size="sm" aria-label="Yorumlar" title="Yorumlar" aria-pressed={Boolean(comments)} className="!px-2" onClick={() => (comments ? setComments(null) : openComments(false))}>
            <MessageSquareText className="h-5 w-5" />
          </Button>
          <Button variant="ghost" size="sm" aria-label="Paylaş" title="Paylaş" disabled={locked} className="!px-2" onClick={() => setTool('share')}>
            <Share2 className="h-5 w-5" />
          </Button>
          <Button variant="ghost" size="sm" aria-label="Noblerai’ye sor" title="Belgeyi Noblerai sohbetine ekle" disabled={locked} className="hidden !px-2 min-[1360px]:inline-flex min-[1520px]:hidden" onClick={askNoblerai}>
            <PenTool className="h-5 w-5" />
          </Button>
        </span>
        <Button variant="outline" disabled={locked} title="Belgeyi Noblerai sohbetine ekle" className="hidden !rounded-full min-[1520px]:inline-flex" onClick={askNoblerai}>
          <PenTool className="h-4 w-4" />
          Noblerai’ye sor
        </Button>
        <Button variant="outline" disabled={locked} className="hidden !rounded-full lg:inline-flex" onClick={() => void downloadPdf()}>
          PDF indir
        </Button>
        {canSaveToCase && (
          <Button variant="outline" disabled={locked} className="hidden !rounded-full lg:inline-flex" onClick={() => setSavingToCase(true)}>
            Davaya kaydet
          </Button>
        )}
        <Button disabled={locked} aria-label="UDF indir" className="!rounded-full max-sm:!px-3" onClick={downloadUdf}>
          <Download className="h-4 w-4" />
          <span className="max-sm:hidden">UDF indir</span>
        </Button>
        {guest && !guest.signedIn && (
          <a href="/login?switch=1" className="hidden whitespace-nowrap px-2 text-sm font-medium text-[var(--text)] underline-offset-4 hover:underline min-[1360px]:inline">
            Giriş yap
          </a>
        )}
      </div>
    </header>
  );

  return (
    <div
      className="relative flex h-[100dvh] min-w-0 flex-col bg-[var(--surface)]"
      onDragOver={(event) => {
        if (foreignDrag(event)) return;
        event.preventDefault();
        const items = Array.from(event.dataTransfer.items);
        setDragging(!home && items.length > 0 && items.every((item) => item.type.startsWith('image/')) ? 'image' : 'file');
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDropCapture={handleDrop}
    >
      <h1 className="sr-only">UDF Editörü</h1>
      <style>{EDITOR_STYLE}</style>
      <input
        ref={fileInputRef}
        type="file"
        accept={`${OPENABLE_FILES},${SCAN_FILES}`}
        aria-label="Açılacak UDF, Word, PDF, tarama veya fotoğraf"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) openPicked(file);
        }}
      />
      {document && entered && (
        <div className={EDITOR_CLASS} inert={home} onMouseDownCapture={keepSelection} onClick={handleClick} onContextMenu={handleContextMenu}>
          <EditorUnified
            key={document.key}
            documentId="udf-workspace"
            parentManaged
            simple
            enableLegacyEvents={false}
            layout="embedded"
            initialContent={document.content}
            readOnly={signed || reading || Boolean(scanStop)}
            onParentSave={saveDraft}
            onReady={handleReady}
            onChange={handleChange}
            onPageMetaChange={handlePageMeta}
            onParagraphSettings={() => setTool('paragraph')}
            toolbarActions={{
              print: locked ? undefined : () => void print(),
              paste: (mode) => void paste(mode),
              link: openLink,
              comment: () => openComments(true),
              letterhead: locked || signed || reading ? undefined : () => setTool('letterhead'),
              laws: locked || signed || reading ? undefined : () => setTool('laws'),
              footnote: locked || signed || reading ? undefined : () => openFootnote(null),
              styles,
              spelling,
              toggleSpelling,
              dictation: DICTATION_READY ? { active: dictation, toggle: toggleDictation } : undefined,
              mode: reading || signed ? 'read' : suggesting ? 'suggest' : 'edit',
              setMode: signed ? undefined : changeMode,
              readBook: openBook,
              headerHidden,
              toggleHeader: () => setHeaderHidden(!headerHidden),
            }}
            sidePanel={
              !readyEditor || readyEditor.isDestroyed ? null : check?.name === 'writing' ? (
                <WritingCard key={check.key} editor={readyEditor} owner={owner} guest={Boolean(guest && !guest.signedIn)} proofing={spelling && !proofing.failed && !reading && !signed} onFixes={() => openCheck('fixes', true)} close={closeCheck} onDone={announce} />
              ) : styles.panelOpen ? (
                <StylesPanel editor={readyEditor} tools={styles} readOnly={signed || reading} onManage={() => setTool('styleManager')} />
              ) : null
            }
            statusActions={
              readyEditor && !readyEditor.isDestroyed ? (
                <>
                  {!signed && !reading && spelling && <IssueCount editor={readyEditor} onOpen={() => openCheck('fixes', true)} />}
                  <button type="button" title="Yazı özeti: ölçüler, tutarlılık, gözden geçirilecek yerler" className="hidden !h-6 !min-h-0 items-center gap-1.5 whitespace-nowrap rounded-full !px-2 !py-0 hover:bg-[color-mix(in_srgb,var(--text)_9%,transparent)] md:flex" onMouseDown={(event) => event.preventDefault()} aria-pressed={check?.name === 'writing'} onClick={() => (check?.name === 'writing' ? closeCheck() : openCheck('writing'))}>
                    <Gauge className="h-3.5 w-3.5" aria-hidden />
                    Özet
                  </button>
                </>
              ) : null
            }
            selectionActions={
              <>
              {!signed && !reading && (
                <button
                  type="button"
                  title="Metni düzelt, yapay zekâ kullanılmaz (Shift+F7)"
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-medium text-slate-800 hover:bg-slate-100"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => openCheck('fixes')}
                >
                  <SpellCheck className="h-4 w-4" aria-hidden />
                  Düzelt
                </button>
              )}
              <button
                type="button"
                title={`Noblerai ile düzelt (${MOD}J)`}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-medium text-slate-800 hover:bg-slate-100"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => openAssistant()}
              >
                <PenTool className="h-4 w-4" aria-hidden />
                Noblerai
              </button>
              <button
                type="button"
                title="Seçili metinde yapay zekâ izi ara; metin yapay zekâya gönderilmez"
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-medium text-slate-800 hover:bg-slate-100"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => openCheck('aiSigns')}
              >
                <ScanSearch className="h-4 w-4" aria-hidden />
                AI izi
              </button>
              </>
            }
            pageSource={(document.content as { udfSource?: UdfSource }).udfSource}
            renderSimpleHeader={(tools) => {
              toolsRef.current = tools;
              return headerHidden ? null : header(tools);
            }}
            notices={notes}
          />
        </div>
      )}

      {home && document && (
        <DocumentsHome
          owner={owner}
          accountOn={accountOn}
          accountDraftId={sync.current?.id ?? null}
          current={homeDocument}
          busy={busy}
          busyText={statusText}
          error={error}
          onDismissError={() => setError('')}
          onContinue={continueDocument}
          onNew={newDocument}
          onPickFile={() => fileInputRef.current?.click()}
          onTemplate={(id) => void openTemplate(id)}
          onOpen={(item, place) => void openStored(item, place)}
          onOpenDraft={(id) => void openAccountDraft(id)}
          onDraftDeleted={forgetDraft}
        />
      )}
      {scanStop && home && (
        <Button className="fixed bottom-6 left-1/2 z-40 -translate-x-1/2" onClick={() => scanStop.abort()}>
          Okumayı durdur
        </Button>
      )}

      {/* Görselin düşeceği yer görünsün diye sayfa örtülmez. */}
      {dragging === 'image' && (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-end justify-center border-2 border-dashed border-[var(--primary)] pb-14">
          <span className="rounded-full bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-lg">Görseli belgede istediğiniz yere bırakın</span>
        </div>
      )}
      {dragging === 'file' && (
        <div className="pointer-events-none absolute inset-0 z-40 grid place-items-start justify-center rounded-2xl border-2 border-dashed border-[var(--primary)] bg-white/80 pt-24 text-lg font-medium text-slate-800">
          UDF, Word, PDF veya görseli buraya bırakın
        </div>
      )}
      {leaving && (
        <LeaveDialog
          download={downloadUdf}
          stay={() => setLeaving(null)}
          leave={() => {
            setLeaving(null);
            leaving();
          }}
        />
      )}
      {pickedImage && (
        <ImageChoiceDialog
          name={pickedImage.name}
          into={canInsertImage() ? 'open' : 'new'}
          readable={isScanFile(pickedImage.name)}
          close={() => setPickedImage(null)}
          onPlace={() => {
            setPickedImage(null);
            void placeImage(pickedImage);
          }}
          onRead={() => {
            setPickedImage(null);
            replaceDocument(() => openAny(pickedImage));
          }}
        />
      )}
      {pendingReplace && (
        <ConfirmDialog
          title="Açık belgeyi kapat"
          action="Belgeyi kapat"
          cancel={() => setPendingReplace(null)}
          confirm={() => {
            setPendingReplace(null);
            pendingReplace();
          }}
        >
          <p>
            Açık belgedeki değişiklikler kapanacak. Belge tarayıcıda saklanamayacak kadar büyük, indirmediyseniz kaybolur.
          </p>
        </ConfirmDialog>
      )}
      {book && document && readyEditor && !readyEditor.isDestroyed && !home && (
        <BookReader
          key={document.key}
          editor={readyEditor}
          title={name}
          editorClass={EDITOR_CLASS}
          startBlock={bookPlaceRef.current.key === String(document.key) ? bookPlaceRef.current.block : 0}
          close={(block) => {
            bookPlaceRef.current = { key: String(document.key), block };
            setBook(false);
          }}
        />
      )}
      {styles.editing && readyEditor && !readyEditor.isDestroyed && <StyleDialog editor={readyEditor} id={styles.editing.id} onSave={styles.save} close={styles.closeEditor} />}
      {tool === 'styleManager' && readyEditor && !readyEditor.isDestroyed && <StyleManagerDialog editor={readyEditor} tools={styles} owner={owner} readOnly={signed || reading} close={() => setTool(null)} />}
      {tool === 'drafts' && (
        <DraftsDialog
          openId={sync.current?.id ?? null}
          close={() => setTool(null)}
          onOpen={(stored, oldVersion) => {
            setTool(null);
            showDraft(stored, oldVersion);
          }}
          onDeleted={forgetDraft}
        />
      )}
      {tool === 'recent' && (
        <BrowserDocumentsDialog
          title="Önceki belgeler"
          description={
            accountOn
              ? 'Burada yalnızca bu tarayıcıda kapattığınız belgeler var. Hesabınıza kaydedilenler Dosya menüsündeki “Taslaklarım”dadır.'
              : 'Kapattığınız belgeler bu tarayıcıda durur, yer dolarsa en eskisi silinir. Ortak bilgisayarda işiniz bitince silin.'
          }
          empty="Henüz önceki belge yok."
          storageKey={recents}
          trash={{ owner, from: 'browser' }}
          close={() => setTool(null)}
          onOpen={(item) => {
            setTool(null);
            void openStored(item, 'browser');
          }}
        />
      )}
      {tool === 'laws' && (
        <DialogFrame title="Kanunlar" wide close={() => setTool(null)}>
          <div className="max-h-[65vh] overflow-y-auto p-1">
            <LawLibrary
              start={selectedLaw(editorRef.current)}
              onInsert={({ law, article, what }) => {
                const target = editorRef.current;
                setTool(null);
                if (!target) return;
                if (what === 'cite') insertPlainText(target, citeArticle(law, article));
                else if (!insertBlocks(target, { type: 'doc', content: articleBlocks(law, article) }, true)) return setError('Kanun maddesi eklenemedi.');
                announce(`${citeArticle(law, article)} eklendi`);
              }}
            />
          </div>
          <div className="flex justify-end">
            <Button variant="outline" onClick={() => setTool(null)}>
              Kapat
            </Button>
          </div>
        </DialogFrame>
      )}
      {tool === 'petitions' && (
        <DialogFrame title="Hazır dilekçeler" wide close={() => setTool(null)}>
          <div className="max-h-[65vh] overflow-y-auto p-1">
            <PetitionLibrary
              onPick={(id) => {
                setTool(null);
                void openTemplate(id);
              }}
            />
          </div>
          <div className="flex justify-end">
            <Button variant="outline" onClick={() => setTool(null)}>
              Kapat
            </Button>
          </div>
        </DialogFrame>
      )}
      {tool === 'templates' && (
        <BrowserDocumentsDialog
          title="Dilekçelerim"
          description="Dilekçeleriniz bu tarayıcıda durur. Değişen yerlere {{müvekkil}} veya {{esas no}} gibi alanlar yazarsanız her belgede kolayca bulursunuz."
          empty="Henüz kendi dilekçeniz yok. Açık belgeyi “Bu belgeyi Dilekçelerim’e ekle” ile ekleyebilirsiniz."
          storageKey={templatesKey(owner)}
          trash={{ owner, from: 'template' }}
          account={accountOn ? 'template' : undefined}
          accountDescription="Dilekçeleriniz hesabınızda saklanır, giriş yaptığınız her bilgisayarda görünür. Değişen yerlere {{müvekkil}} veya {{esas no}} gibi alanlar yazarsanız her belgede kolayca bulursunuz."
          close={() => setTool(null)}
          onOpen={(item) => {
            setTool(null);
            openStored(item, 'template');
          }}
        />
      )}
      {tool === 'letterhead' && (
        <LetterheadDialog
          owner={owner}
          account={accountOn}
          current={readLetterhead(currentContent())}
          close={() => setTool(null)}
          onApply={(next, warning) => {
            setTool(null);
            if (warning) setNotices([warning]);
            setPreviousLetterhead(readLetterhead(currentContent()));
            changeLetterhead(next, next.header || next.footer ? 'Antet belgeye uygulandı' : 'Antet kaldırıldı');
          }}
        />
      )}
      {tool === 'fill' && (
        <FillDialog
          initialCaseId={caseId}
          local={localFiles}
          close={() => setTool(null)}
          onFill={(filledCaseId, fields) => {
            if (canSaveToCase) setCaseId(filledCaseId);
            setTool(null);
            if (!editorRef.current) return;
            const { filled, missing, left } = fillFromCase(editorRef.current, fields);
            announce(filled ? `${filled} yer dosyadan dolduruldu${left ? `, ${left} eksik bilgi kaldı` : ''}` : 'Dosyadan doldurulacak yer bulunamadı');
            if (missing.length) setNotices([`“${fields['dosya adı']}” dosyasında kayıtlı olmadığı için boş kalanlar: ${missing.join(', ')}. Bunları “Eksik bilgiler” kartından yazabilir ya da dosyanın “Dosya bilgileri” bölümüne ekleyip yeniden doldurabilirsiniz.`]);
          }}
        />
      )}
      {tool === 'mask' && (
        <MaskDialog
          name={name}
          content={currentContent()}
          close={() => setTool(null)}
          onDone={(downloaded) => {
            setTool(null);
            if (downloaded) setNotices(['Bu tarayıcı bu dosya türünü paylaşma penceresine veremiyor. Dosya indirildi, e-postanıza veya mesajınıza ekleyebilirsiniz.']);
            else announce('Dosya paylaşma penceresine verildi');
          }}
        />
      )}
      {tool === 'paragraph' && editorRef.current && <ParagraphDialog editor={editorRef.current} close={() => setTool(null)} />}
      {tool === 'margins' && toolsRef.current && (
        <MarginsDialog
          margins={toolsRef.current.margins}
          close={() => setTool(null)}
          onApply={(margins) => {
            toolsRef.current?.setMargins(margins);
            setTool(null);
          }}
        />
      )}
      {contextMenu && editorRef.current && <ContextMenu {...contextMenu} items={buildContextMenu(editorRef.current)} close={closeContextMenu} onEscape={focusEditor} />}
      {suggestions && editorRef.current && <SuggestionsCard key={suggestions.key} editor={editorRef.current} suggesting={suggesting} active={suggestions.active} close={closeSuggestions} onMode={(on) => changeMode(on ? 'suggest' : 'edit')} />}
      {issue && editorRef.current && !home && (
        <ProofingCard
          key={`${issue.from}:${issue.text}`}
          editor={editorRef.current}
          issue={issue}
          left={listIssues(editorRef.current.state).length}
          onFix={(suggestion) => applyFix(issue, suggestion)}
          onIgnore={() => ignoreIssue(issue)}
          onAddWord={() => addOwnWord(issue)}
          onNext={nextIssue}
          onAll={() => openCheck('fixes')}
          onTurnOff={issue.kind === 'style' ? toggleStyle : toggleSpelling}
          close={closeIssue}
        />
      )}
      {check?.name === 'fixes' && editorRef.current && !home && !reading && (
        <FixesCard
          key={check.key}
          editor={editorRef.current}
          startAll={check.all}
          on={spelling && !proofing.failed}
          turnOn={() => !spelling && toggleSpelling()}
          askAi={() => openAssistant()}
          close={closeCheck}
          onDone={(message) => {
            setCheck(null);
            announce(message);
          }}
        />
      )}
      {check?.name === 'aiSigns' && editorRef.current && !home && <AiSignsCard key={check.key} editor={editorRef.current} close={closeCheck} />}
      {gaps && readyEditor && editorRef.current === readyEditor && !home && !reading && !signed && (
        <GapsCard
          key={gaps.key}
          editor={readyEditor}
          fromCase={canFill ? () => setTool('fill') : undefined}
          close={closeGaps}
          onDone={announce}
        />
      )}
      {tool === 'clearWords' && (
        <ConfirmDialog
          title="Sözlüğümü boşalt"
          action="Boşalt"
          cancel={() => setTool(null)}
          confirm={() => {
            setTool(null);
            setOwnWords([]);
            saveOwnWords(window.localStorage, owner, []);
            announce('Sözlüğünüz boşaltıldı');
          }}
        >
          <p>Eklediğiniz {ownWords.length} söz silinecek: {ownWords.slice(-8).join(', ')}{ownWords.length > 8 ? '...' : ''}</p>
        </ConfirmDialog>
      )}
      {comments && editorRef.current && <CommentsCard key={comments.key} editor={editorRef.current} writing={comments.writing} active={comments.active} close={closeComments} />}
      <p role="status" className={toast ? 'fixed bottom-12 left-1/2 z-[210] w-max max-w-[min(90vw,34rem)] -translate-x-1/2 rounded-lg bg-slate-900 px-4 py-2 text-center text-sm text-white shadow-lg' : 'sr-only'}>
        {toast}
      </p>
      {dictation && editorRef.current && <DictationCard editor={editorRef.current} close={closeDictation} />}
      {tool === 'search' && <ToolSearchDialog tools={searchableTools()} close={() => setTool(null)} />}
      {tool === 'share' && (
        <ShareDialog
          build={shareFile}
          close={() => setTool(null)}
          onDone={(downloaded) => {
            setTool(null);
            if (downloaded) setNotices(['Bu tarayıcı bu dosya türünü paylaşma penceresine veremiyor. Dosya indirildi, e-postanıza veya mesajınıza ekleyebilirsiniz.']);
            else announce('Dosya paylaşma penceresine verildi');
          }}
        />
      )}
      {footnote && editorRef.current && (
        <FootnoteDialog
          editor={editorRef.current}
          pos={footnote.pos}
          close={() => {
            setFootnote(null);
            focusEditor();
          }}
        />
      )}
      {tool === 'bibliography' && editorRef.current && <BibliographyDialog editor={editorRef.current} close={() => setTool(null)} announce={announce} />}
      {tool === 'link' && editorRef.current && <LinkDialog editor={editorRef.current} close={() => setTool(null)} />}
      {assistant && editorRef.current && (
        <AiCard
          key={assistant.key}
          editor={editorRef.current}
          owner={owner}
          start={assistant.start}
          guest={Boolean(guest && !guest.signedIn)}
          close={() => {
            setAssistant(null);
            // Karttan çıkınca yazmaya kalınan yerden devam edilsin.
            focusEditor();
          }}
          onDone={(message) => {
            setAssistant(null);
            announce(message);
          }}
        />
      )}
      {(tool === 'paragraphs' || tool === 'saveParagraph') && editorRef.current && (
        <ParagraphsDialog
          owner={owner}
          account={accountOn}
          selected={selectedBlocksWithoutComments(editorRef.current)}
          saving={tool === 'saveParagraph'}
          close={() => setTool(null)}
          onInsert={(item) => {
            setTool(null);
            if (editorRef.current && insertBlocks(editorRef.current, item.content)) announce(`“${item.name}” eklendi`);
            else setError('Paragraf eklenemedi.');
          }}
        />
      )}
      {tool === 'exhibits' && editorRef.current && (
        <ExhibitsDialog
          editor={editorRef.current}
          title={name.trim() || NEW_NAME}
          initial={exhibitRows.current}
          readContent={() => withPageData(editorRef.current?.getJSON() ?? readContent(), pageMetaRef.current, document?.content)}
          close={() => setTool(null)}
          onRows={(rows) => {
            exhibitRows.current = rows;
          }}
          onDone={(message, warnings) => {
            setTool(null);
            announce(message);
            setNotices(warnings);
          }}
        />
      )}
      {tool === 'spreadsheet' && (
        <SpreadsheetDialog
          close={() => setTool(null)}
          onInsert={(table, rows) => {
            setTool(null);
            if (editorRef.current && insertBlocks(editorRef.current, { type: 'doc', content: [table] })) announce(`${rows} satırlık tablo eklendi`);
            else setError('Tablo eklenemedi.');
          }}
        />
      )}
      {tool === 'shortcuts' && <ShortcutsDialog mod={MOD} close={() => setTool(null)} />}
      {tool === 'compare' && <CompareDialog name={name} content={currentContent()} close={() => setTool(null)} />}
      {tool === 'batch' && <BatchPdfDialog canUseCases={canSaveToCase} initialCaseId={caseId} close={() => setTool(null)} />}
      {tool === 'bulk' && <BulkUploadWithCase initialCaseId={caseId} close={() => setTool(null)} onUploaded={setCaseId} />}
      {savingToCase && (
        <SaveUdfToCase
          initialCaseId={caseId}
          build={buildLinkedUdf}
          close={() => setSavingToCase(false)}
          onSaved={(savedCaseId, warnings) => {
            setCaseId(savedCaseId);
            setSavingToCase(false);
            setNotices(warnings);
            announce('Davaya kaydedildi');
          }}
        />
      )}
    </div>
  );
}
