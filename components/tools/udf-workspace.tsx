'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import type { Editor, JSONContent } from '@tiptap/react';
import { Copy, Download, EyeOff, FileClock, FilePlus2, Files, FileText, FolderInput, FolderOpen, GitCompare, ListChecks, PanelTop, Save, WandSparkles, X } from 'lucide-react';
import EditorUnified, { type DocumentPageMeta } from '@/apps/web/components/editor/editor-unified';
import { copyUyapCompatible, renderUyapCompatibleHtml } from '@/apps/web/lib/editor/clipboard';
import {
  applyLetterhead,
  exportUdfFromEditorJson,
  mapEditorJsonToDocModel,
  readLetterhead,
  sanitizeBaseName,
  triggerDownload,
  uniqueWarningMessages,
  type UdfPagePart,
  type UdfSignature,
  type UdfSource,
} from '@/apps/web/lib/editor/udf';
import { checkDocument } from '@/apps/web/lib/editor/review/checkDocument';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { SaveUdfToCase } from '@/components/tools/save-udf-to-case';
import { AccountDraftSync, fetchDraft, listDrafts, type DraftIdentity, type DraftSyncEvent } from '@/components/tools/udf/account-drafts';
import { BatchPdfDialog } from '@/components/tools/udf/batch-pdf-dialog';
import { BulkUploadWithCase } from '@/components/tools/udf/bulk-upload-dialog';
import { CompareDialog } from '@/components/tools/udf/compare-dialog';
import { DraftsDialog } from '@/components/tools/udf/drafts-dialog';
import { OPENABLE_FILES, createPdf, fetchCaseDocument, isOpenableFile, openDocumentFile } from '@/components/tools/udf/files';
import { FillDialog } from '@/components/tools/udf/fill-dialog';
import { LetterheadDialog } from '@/components/tools/udf/letterhead-dialog';
import { MaskDialog } from '@/components/tools/udf/mask-dialog';
import { SCAN_FILES, isScanFile } from '@/components/tools/udf/scan';
import { SignatureList } from '@/components/tools/udf/signature-list';
import { DOCUMENT_TEMPLATES, fillTemplate } from '@/lib/udf/templates';

type OpenDocument = {
  /** Değişince editör yeni belgeyle baştan kurulur. */
  key: number;
  name: string;
  content: JSONContent;
  /** İmzalı dosyanın değiştirilmemiş aslı; varken belge salt okunurdur. */
  signedOriginal: File | null;
  signatures?: UdfSignature[];
  /** Taramanın aslı; okunan metinle karşılaştırmak için açılabilir. */
  scan?: File;
  /** İçerik bir araçla değiştirildi; taslağa kaydedilmesi gerekir. */
  edited?: boolean;
};

type Tool = 'drafts' | 'letterhead' | 'fill' | 'mask' | 'compare' | 'batch' | 'bulk';

/** `account` varsa taslağın hesaptaki karşılığıdır; `synced` son hâlinin oraya yazıldığını gösterir. */
type Draft = { name: string; content: JSONContent; savedAt: string; account?: DraftIdentity & { synced: boolean } };

const EMPTY_CONTENT: JSONContent = {
  type: 'doc',
  content: [{ type: 'paragraph', attrs: { textAlign: 'justify' } }],
};
/** "1)", "a)" ve "i)" biçimli listeler, sayfa sonu çizgisi ve boş belge ipucu; Tailwind @counter-style yazamaz. */
const EDITOR_STYLE = `${['decimal', 'lower-alpha', 'upper-alpha', 'lower-roman', 'upper-roman']
  .map(
    (style) => `@counter-style udf-parenthesis-${style} { system: extends ${style}; suffix: ") "; }
.ProseMirror ol[data-list-parenthesis="${style}"] { list-style-type: udf-parenthesis-${style} !important; }`,
  )
  .join('\n')}
.ProseMirror { line-height: 1.15; }
[data-simple-page] .ProseMirror :is(th, td) { font-size: inherit; letter-spacing: normal; line-height: inherit; text-align: inherit; }
[data-simple-page] .ProseMirror table { width: 100%; table-layout: fixed; }
.ProseMirror hr { position: relative; margin: 1.5rem 0; border: 0; border-top: 1px dashed #64748b; }
.ProseMirror hr::after { content: "Yeni sayfa"; position: absolute; left: 50%; top: 0; transform: translate(-50%, -50%); padding: 0 .5rem; background: var(--surface); color: #64748b; font: 11px sans-serif; }
.ProseMirror p.is-editor-empty:first-child::before { content: attr(data-placeholder); float: left; height: 0; color: #64748b; pointer-events: none; }`;
const NEW_NAME = 'Yeni belge';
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

function writeDraft(key: string, draft: Draft): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

/** Antet ve altbilgi gövdeden ayrı tutulur. Metinler HTML üretilirken kaçışlanır. */
function pagePartHtml(part: UdfPagePart): string {
  const filled = part.blocks.some((block) => block.kind !== 'paragraph' || block.inlines.length > 0);
  return filled ? renderUyapCompatibleHtml({ schemaVersion: 1, blocks: part.blocks, warnings: [] }) : '';
}

/** Sayfanın başındaki antet ve sonundaki altbilgi; “Antet” düğmesinden değişir. */
function PagePart({ html, className = '' }: { html: string; className?: string }) {
  return (
    <div
      title="“Antet” düğmesinden değiştirebilirsiniz"
      className={`cursor-default overflow-x-auto opacity-75 [&_p]:my-0 ${className}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export function UdfWorkspace({ owner, canSaveToCase = false }: { owner: string; canSaveToCase?: boolean }) {
  const draftKey = `lexlieu:udf-draft:${owner}`;
  const [document, setDocument] = useState<OpenDocument | null>(null);
  const [name, setName] = useState(NEW_NAME);
  const [notices, setNotices] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [pendingReplace, setPendingReplace] = useState<(() => void) | null>(null);
  const [tool, setTool] = useState<Tool | null>(null);
  const [savingToCase, setSavingToCase] = useState(false);
  const [caseId, setCaseId] = useState('');
  const editorRef = useRef<Editor | null>(null);
  const contentRef = useRef<JSONContent>(EMPTY_CONTENT);
  /** Editör ilk ayarları bildirene kadar undefined; varsayılan ayarlar null olarak gelir. */
  const pageMetaRef = useRef<DocumentPageMeta | null | undefined>(undefined);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [scanStop, setScanStop] = useState<AbortController | null>(null);
  const draftTimer = useRef<number | null>(null);
  /** Zamanlayıcıyı bekleyen taslak kaydı; sayfadan çıkılırsa beklemeden yapılır. */
  const pendingDraft = useRef<(() => void) | null>(null);
  const nameRef = useRef(name);
  nameRef.current = name;
  const changedRef = useRef(false);
  /** Hesapta saklama: sunucuda açık mı, açık belgenin son hâli orada mı. */
  const [accountOn, setAccountOn] = useState(false);
  const [accountSaved, setAccountSaved] = useState(false);
  const handleSyncRef = useRef<(event: DraftSyncEvent) => void>(() => undefined);
  const [sync] = useState(() => new AccountDraftSync((event) => handleSyncRef.current(event)));

  const show = useCallback((next: Omit<OpenDocument, 'key'>, draft: DraftIdentity | null = null, keepPrevious = false) => {
    if (draftTimer.current) window.clearTimeout(draftTimer.current);
    pendingDraft.current = null;
    sync.attach(draft, keepPrevious);
    setAccountSaved(false);
    editorRef.current = null;
    contentRef.current = next.content;
    pageMetaRef.current = undefined;
    changedRef.current = false;
    setName(next.name);
    setStatus('');
    setDocument((previous) => ({ ...next, key: (previous?.key ?? 0) + 1 }));
  }, [sync]);

  const openFile = useCallback(
    async (file: File) => {
      setError('');
      setBusy(true);
      try {
        const opened = await openDocumentFile(file);
        show({ name: opened.name, content: opened.content, signedOriginal: opened.signed ? file : null, signatures: opened.signatures });
        setNotices(opened.warnings);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Dosya açılamadı.');
      } finally {
        setBusy(false);
      }
    },
    [show],
  );

  const openScanned = useCallback(
    async (file: File) => {
      const stop = new AbortController();
      setError('');
      setNotices([]);
      setBusy(true);
      setScanStop(stop);
      try {
        const { openScan } = await import('@/components/tools/udf/scan-reader');
        const { content, warnings } = await openScan(file, setStatus, stop.signal);
        show({ name: file.name.replace(/\.[^.]+$/, ''), content, signedOriginal: null, scan: file, edited: true });
        setNotices(warnings);
      } catch (cause) {
        setStatus('');
        setError(cause instanceof Error ? cause.message : 'Dosya okunamadı.');
      } finally {
        setScanStop(null);
        setBusy(false);
      }
    },
    [show],
  );

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const fromCase = query.get('caseId');
    const documentId = query.get('documentId');
    const draft = readDraft(draftKey);
    show({ name: draft?.name ?? NEW_NAME, content: draft?.content ?? EMPTY_CONTENT, signedOriginal: null }, draft?.account);
    if (draft) setStatus(`${DATE_TIME.format(new Date(draft.savedAt))} tarihli taslak açıldı`);
    if (!canSaveToCase || !fromCase) return;
    setCaseId(fromCase);
    if (!documentId) return;
    setBusy(true);
    fetchCaseDocument(fromCase, documentId)
      .then(openFile)
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : 'Belge dosyadan alınamadı.');
        setBusy(false);
      });
  }, [canSaveToCase, draftKey, openFile, show]);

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
        sync.queue({ name: draft.name.trim() || NEW_NAME, content: draft.content });
        return;
      }
      const stored = await fetchDraft(draft.account.id);
      if (!active || changedRef.current || sync.current?.id !== stored.id || stored.revision <= draft.account.revision) return;
      show({ name: stored.name, content: stored.content, signedOriginal: null }, stored);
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
  }, [canSaveToCase, draftKey, show, sync]);

  handleSyncRef.current = (event) => {
    if (event.draft !== sync.current) return;
    const local = readDraft(draftKey);
    if (event.type === 'failed') {
      if (event.code === 'STORAGE_OFF') setAccountOn(false);
      else setStatus(`${event.message} Taslak bu tarayıcıda duruyor.`);
      return;
    }
    if (event.type === 'forked') {
      setName(event.name);
      setNotices(['Bu taslak başka bir yerde de değiştirilmiş. Buradaki hâli “kopya” adıyla ayrı bir taslak oldu, ikisi de Taslaklarım’da durur.']);
    } else if (event.upToDate) {
      setAccountSaved(true);
      setStatus(`Taslak hesabınızda ${TIME.format(new Date(event.updatedAt))} itibarıyla kayıtlı`);
    }
    if (!local) return;
    writeDraft(draftKey, {
      ...local,
      ...(event.type === 'forked' ? { name: event.name } : {}),
      account: { id: event.draft.id, revision: event.draft.revision, synced: event.type === 'saved' && event.upToDate },
    });
  };

  function currentContent(): JSONContent {
    return withPageData(contentRef.current, pageMetaRef.current, document?.content);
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
      const content = withPageData(contentRef.current, pageMetaRef.current, document?.content);
      const account = canSaveToCase ? sync.queue({ name: nameRef.current.trim() || NEW_NAME, content }) : null;
      const saved = writeDraft(draftKey, {
        name: nameRef.current,
        content,
        savedAt: savedAt.toISOString(),
        ...(account ? { account: { id: account.id, revision: account.revision, synced: false } } : {}),
      });
      if (saved) setStatus(`Taslak bu tarayıcıda ${TIME.format(savedAt)} itibarıyla kayıtlı`);
      else setStatus('Taslak bu tarayıcıya kaydedilemedi. Belgeyi UDF olarak indirin.');
    };
    pendingDraft.current = save;
    draftTimer.current = window.setTimeout(save, 800);
  }, [canSaveToCase, document, draftKey, sync]);

  useEffect(() => {
    if (!document?.edited) return;
    changedRef.current = true;
    saveDraft();
  }, [document, saveDraft]);

  /** Bir aracın değiştirdiği içerikle editörü yeniden kurar. */
  function applyContent(content: JSONContent, message: string) {
    show({ name, content, signedOriginal: null, scan: document?.scan, edited: true }, sync.current);
    setStatus(message);
  }

  const handleChange = useCallback(
    ({ json }: { json: JSONContent }) => {
      // Editör açılırken de haber verir; içerik aynıysa kullanıcı bir şey değiştirmemiştir.
      if (JSON.stringify(json) === JSON.stringify(contentRef.current)) return;
      contentRef.current = json;
      changedRef.current = true;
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
    contentRef.current = editor.getJSON();
  }, []);

  /** Kaydedilmemiş değişiklik varsa işlemi onaydan sonra yapar. */
  function replaceDocument(action: () => void) {
    if (changedRef.current) setPendingReplace(() => action);
    else action();
  }

  function buildUdfFile(): { file: File; warnings: string[] } {
    const fileName = `${sanitizeBaseName(name)}.udf`;
    if (document?.signedOriginal) return { file: new File([document.signedOriginal], fileName), warnings: [] };
    const result = exportUdfFromEditorJson(currentContent());
    if (!result.validation.ok) throw new Error('UDF oluşturulamadı. Belge yapısı doğrulanamadı.');
    return { file: new File([new Uint8Array(result.archive)], fileName), warnings: uniqueWarningMessages(result.warnings) };
  }

  /** İndirmeyi engellemez, gözden kaçabilecek eksikleri uyarılara ekler. */
  function reviewMessages(): string[] {
    return checkDocument(mapEditorJsonToDocModel(currentContent())).map((issue) => issue.message);
  }

  function review() {
    const messages = reviewMessages();
    setNotices(messages);
    setStatus(messages.length ? `Kontrol edilecek ${messages.length} konu bulundu` : 'Kontrol tamam, eksik bulunmadı');
  }

  function openTemplate(id: string) {
    const template = DOCUMENT_TEMPLATES.find((item) => item.id === id);
    if (!template) return;
    replaceDocument(() => {
      setError('');
      setNotices(['Şablondaki {{...}} alanlarını doldurun. Metin genel bir taslaktır, olayınıza göre düzenleyin.']);
      // Belgenin anteti yeni şablonda da kalır.
      show({ name: template.name, content: applyLetterhead(template.content, readLetterhead(currentContent())), signedOriginal: null, edited: true });
    });
  }

  function downloadUdf() {
    setError('');
    try {
      const { file, warnings } = buildUdfFile();
      triggerDownload(file.name, file);
      setNotices([...warnings, ...(document?.signedOriginal ? [] : reviewMessages())]);
      setStatus('UDF indirildi');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'UDF oluşturulamadı.');
    }
  }

  async function downloadPdf() {
    setError('');
    setBusy(true);
    try {
      const { blob, warnings } = await createPdf(currentContent(), name);
      triggerDownload(`${sanitizeBaseName(name)}.pdf`, blob);
      setNotices(warnings);
      setStatus('PDF okuma kopyası indirildi');
    } catch {
      setError('PDF oluşturulamadı. Lütfen tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  }

  async function copyForUyap() {
    if (!editorRef.current) return;
    const result = await copyUyapCompatible(editorRef.current);
    if (result.ok) setStatus(result.mode === 'html' ? 'Kopyalandı. Word biçimi de alır, UYAP Editör yalnız metni alır. Biçim için UDF indirin.' : 'Düz metin olarak kopyalandı');
    else setError('Kopyalanamadı. Tarayıcının pano iznini kontrol edin.');
  }

  function makeEditableCopy() {
    if (!document) return;
    show({ name: `${name} (kopya)`, content: document.content, signedOriginal: null });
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

  function handleDrop(event: DragEvent) {
    setDragging(false);
    const file = Array.from(event.dataTransfer.files).find((item) => isOpenableFile(item.name) || isScanFile(item.name));
    if (!file) return;
    event.preventDefault();
    event.stopPropagation();
    replaceDocument(() => openAny(file));
  }

  const signed = Boolean(document?.signedOriginal);
  const letterhead = useMemo(() => {
    const source = (document?.content as { udfSource?: UdfSource } | undefined)?.udfSource;
    return {
      header: source?.header ? pagePartHtml(source.header) : '',
      footer: source?.footer ? pagePartHtml(source.footer) : '',
    };
  }, [document]);

  return (
    <div
      className="relative space-y-4"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDropCapture={handleDrop}
    >
      <section
        aria-label="Belge işlemleri"
        className="space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Input
            aria-label="Belge adı"
            placeholder="Belge adı"
            value={name}
            maxLength={160}
            className="min-w-0 flex-1 basis-56"
            onChange={(event) => {
              setName(event.target.value);
              if (!signed) saveDraft();
            }}
          />
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              replaceDocument(() => {
                setNotices([]);
                setError('');
                show({ name: NEW_NAME, content: EMPTY_CONTENT, signedOriginal: null });
              })
            }
          >
            <FilePlus2 className="h-4 w-4" />
            Yeni
          </Button>
          <Button variant="outline" disabled={busy} title="UDF, Word, PDF, tarama veya fotoğraf" onClick={() => fileInputRef.current?.click()}>
            <FolderOpen className="h-4 w-4" />
            Dosya aç
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept={`${OPENABLE_FILES},${SCAN_FILES}`}
            aria-label="Açılacak UDF, Word, PDF, tarama veya fotoğraf"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) replaceDocument(() => openAny(file));
            }}
          />
          <Button variant="outline" disabled={busy || !document} onClick={() => void downloadPdf()}>
            <FileText className="h-4 w-4" />
            PDF indir
          </Button>
          {canSaveToCase && (
            <Button variant="outline" disabled={busy || !document} onClick={() => setSavingToCase(true)}>
              <Save className="h-4 w-4" />
              Davaya kaydet
            </Button>
          )}
          <Button disabled={busy || !document} onClick={downloadUdf}>
            <Download className="h-4 w-4" />
            UDF indir
          </Button>
        </div>
        <div
          role="group"
          aria-label="Belge araçları"
          className="flex items-center gap-1 overflow-x-auto border-t border-[var(--border)] pt-2 md:flex-wrap [&>button]:shrink-0"
        >
          <select
            aria-label="Şablondan başla"
            value=""
            disabled={busy || !document}
            onChange={(event) => openTemplate(event.target.value)}
            className="h-9 shrink-0 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
          >
            <option value="">Şablondan başla</option>
            {DOCUMENT_TEMPLATES.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name}
              </option>
            ))}
          </select>
          {accountOn && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setTool('drafts')}>
              <FileClock className="h-4 w-4" />
              Taslaklarım
            </Button>
          )}
          {canSaveToCase && (
            <Button size="sm" variant="ghost" disabled={busy || !document || signed} onClick={() => setTool('fill')}>
              <WandSparkles className="h-4 w-4" />
              Davadan doldur
            </Button>
          )}
          <Button size="sm" variant="ghost" disabled={busy || !document || signed} onClick={() => setTool('letterhead')}>
            <PanelTop className="h-4 w-4" />
            Antet
          </Button>
          <Button size="sm" variant="ghost" disabled={busy || !document} onClick={review}>
            <ListChecks className="h-4 w-4" />
            Kontrol et
          </Button>
          <Button size="sm" variant="ghost" disabled={busy || !document} onClick={() => void copyForUyap()}>
            <Copy className="h-4 w-4" />
            UYAP için kopyala
          </Button>
          <Button size="sm" variant="ghost" disabled={busy || !document} onClick={() => setTool('mask')}>
            <EyeOff className="h-4 w-4" />
            Bilgi gizle
          </Button>
          <Button size="sm" variant="ghost" disabled={busy || !document} onClick={() => setTool('compare')}>
            <GitCompare className="h-4 w-4" />
            Karşılaştır
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setTool('batch')}>
            <Files className="h-4 w-4" />
            Toplu PDF
          </Button>
          {canSaveToCase && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setTool('bulk')}>
              <FolderInput className="h-4 w-4" />
              Davaya toplu ekle
            </Button>
          )}
        </div>
        <div className="flex min-h-5 items-center gap-2">
          <span role="status" className="text-xs text-[var(--secondary)]">
            {busy ? (scanStop && status) || 'Hazırlanıyor...' : status}
          </span>
          {scanStop && (
            <Button size="sm" variant="outline" onClick={() => scanStop.abort()}>
              Durdur
            </Button>
          )}
        </div>
      </section>

      {error && (
        <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}
      {signed && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <div className="min-w-0 space-y-1">
            <p>Bu belge elektronik imzalı. Aslı bozulmasın diye salt okunur açıldı.</p>
            <SignatureList signatures={document?.signatures ?? []} />
          </div>
          <Button variant="outline" size="sm" onClick={makeEditableCopy}>
            Düzenlemek için kopya oluştur
          </Button>
        </div>
      )}
      {document?.scan && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-sm">
          <p className="min-w-0 break-words">Metin “{document.scan.name}” dosyasından okundu.</p>
          <Button variant="outline" size="sm" onClick={openScanOriginal}>
            Aslını yeni sekmede aç
          </Button>
        </div>
      )}
      {notices.length > 0 && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <div>
            <p className="font-medium">Kontrol edin</p>
            <ul className="list-disc pl-5">
              {notices.map((notice) => (
                <li key={notice}>{notice}</li>
              ))}
            </ul>
          </div>
          <button type="button" aria-label="Uyarıları kapat" onClick={() => setNotices([])}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {document && (
        // Gömülü editör tablo çizgisini ve liste numarasını kendisi göstermez. Araç çubuğu sayfa başlığının altında sabit kalır;
        // tek satır olduğu için telefonda da kalır (globals.css orada yapışan çubukları kapatır, !sticky bunu geri açar).
        <div className="[&_[data-simple-toolbar]]:!sticky [&_[data-simple-toolbar]]:top-[76px] [&_.ProseMirror_td]:border [&_.ProseMirror_td]:border-slate-300 [&_.ProseMirror_td]:px-2 [&_.ProseMirror_td]:py-1 [&_.ProseMirror_td]:align-top [&_.ProseMirror_th]:border [&_.ProseMirror_th]:border-slate-300 [&_.ProseMirror_th]:px-2 [&_.ProseMirror_th]:py-1 [&_.ProseMirror_ol]:list-decimal [&_.ProseMirror_ol]:pl-7 [&_.ProseMirror_ul:not([data-type=taskList])]:list-disc [&_.ProseMirror_ul]:pl-7">
          <style>{EDITOR_STYLE}</style>
          <EditorUnified
            key={document.key}
            documentId="udf-workspace"
            parentManaged
            simple
            enableLegacyEvents={false}
            layout="embedded"
            initialContent={document.content}
            readOnly={signed || Boolean(scanStop)}
            onParentSave={saveDraft}
            onReady={handleReady}
            onChange={handleChange}
            onPageMetaChange={handlePageMeta}
            pageHeader={letterhead.header ? <PagePart html={letterhead.header} className="mb-6" /> : undefined}
            pageFooter={letterhead.footer ? <PagePart html={letterhead.footer} /> : undefined}
          />
        </div>
      )}
      <p className="text-xs text-[var(--secondary)]">
        UDF, Word ve tarama açma, PDF’e çevirme cihazınızda yapılır. PDF okuma kopyasıdır, imzalı evrakın yerini tutmaz.
        {accountOn && ' Düzenlediğiniz belgelerin taslağı hesabınızda saklanır, “Taslaklarım”dan silebilirsiniz.'}
      </p>

      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-40 grid place-items-start justify-center rounded-2xl border-2 border-dashed border-[var(--primary)] bg-white/80 pt-24 text-lg font-medium text-slate-800">
          UDF, Word, PDF veya görseli buraya bırakın
        </div>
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
            {accountSaved
              ? 'Açık belge kapanacak. Taslağı hesabınızda, “Taslaklarım”dan yeniden açabilirsiniz.'
              : 'Açık belgedeki değişiklikler kapanacak. İndirmediyseniz kaybolur.'}
          </p>
        </ConfirmDialog>
      )}
      {tool === 'drafts' && (
        <DraftsDialog
          openId={sync.current?.id ?? null}
          close={() => setTool(null)}
          onOpen={(stored, oldVersion) => {
            setTool(null);
            replaceDocument(() => {
              setNotices([]);
              setError('');
              show({ name: stored.name, content: stored.content, signedOriginal: null, edited: true }, stored, oldVersion);
              setStatus(oldVersion ? 'Eski sürüm açıldı, önceki hâli de sürümlerde durur' : 'Taslak açıldı');
            });
          }}
          onDeleted={(id) => {
            sync.forget(id);
            const local = readDraft(draftKey);
            if (local?.account?.id === id) writeDraft(draftKey, { ...local, account: undefined });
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
            applyContent(applyLetterhead(currentContent(), next), next.header || next.footer ? 'Antet belgeye uygulandı' : 'Antet kaldırıldı');
          }}
        />
      )}
      {tool === 'fill' && (
        <FillDialog
          initialCaseId={caseId}
          close={() => setTool(null)}
          onFill={(filledCaseId, fields) => {
            const { content, filled } = fillTemplate(currentContent(), fields);
            setCaseId(filledCaseId);
            setTool(null);
            if (filled) applyContent(content, `${filled} alan dolduruldu`);
            else setStatus('Doldurulacak alan bulunamadı');
          }}
        />
      )}
      {tool === 'mask' && (
        <MaskDialog
          name={name}
          content={currentContent()}
          close={() => setTool(null)}
          onDone={(message) => {
            setTool(null);
            setStatus(message);
          }}
        />
      )}
      {tool === 'compare' && <CompareDialog name={name} content={currentContent()} close={() => setTool(null)} />}
      {tool === 'batch' && <BatchPdfDialog canUseCases={canSaveToCase} initialCaseId={caseId} close={() => setTool(null)} />}
      {tool === 'bulk' && <BulkUploadWithCase initialCaseId={caseId} close={() => setTool(null)} onUploaded={setCaseId} />}
      {savingToCase && (
        <SaveUdfToCase
          initialCaseId={caseId}
          build={buildUdfFile}
          close={() => setSavingToCase(false)}
          onSaved={(savedCaseId, warnings) => {
            setCaseId(savedCaseId);
            setSavingToCase(false);
            setNotices(warnings);
            setStatus('Davaya kaydedildi');
          }}
        />
      )}
    </div>
  );
}
