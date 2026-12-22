'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import type { Editor, JSONContent } from '@tiptap/react';
import { Copy, Download, FilePlus2, FileText, FolderOpen, Save, X } from 'lucide-react';
import EditorUnified, { type DocumentPageMeta } from '@/apps/web/components/editor/editor-unified';
import { copyUyapCompatible, renderUyapCompatibleHtml } from '@/apps/web/lib/editor/clipboard';
import {
  exportUdfFromEditorJson,
  importUdfFile,
  isUdfFileName,
  mapEditorJsonToDocModel,
  sanitizeBaseName,
  stripUdfExtension,
  triggerDownload,
  uniqueWarningMessages,
  type UdfPagePart,
  type UdfSource,
} from '@/apps/web/lib/editor/udf';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { SaveUdfToCase } from '@/components/tools/save-udf-to-case';

type OpenDocument = {
  /** Değişince editör yeni belgeyle baştan kurulur. */
  key: number;
  name: string;
  content: JSONContent;
  /** İmzalı dosyanın değiştirilmemiş aslı; varken belge salt okunurdur. */
  signedOriginal: File | null;
};

type Draft = { name: string; content: JSONContent; savedAt: string };

const EMPTY_CONTENT: JSONContent = {
  type: 'doc',
  content: [{ type: 'paragraph', attrs: { textAlign: 'justify' } }],
};
const NEW_NAME = 'Yeni belge';
const TIME = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Istanbul' });

/** Editör yalnızca gövdeyi döndürür; sayfa ayarları ve açılan dosyanın anteti geri eklenir. */
function withPageData(content: JSONContent, pageMeta: DocumentPageMeta | null | undefined, opened?: JSONContent): JSONContent {
  const udfSource = (opened as { udfSource?: UdfSource } | undefined)?.udfSource;
  return { ...content, pageMeta: pageMeta ?? null, ...(udfSource ? { udfSource } : {}) } as JSONContent;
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

/** Antet ve altbilgi gövdeden ayrı tutulur. Metinler HTML üretilirken kaçışlanır. */
function pagePartHtml(part: UdfPagePart): string {
  const filled = part.blocks.some((block) => block.kind !== 'paragraph' || block.inlines.length > 0);
  return filled ? renderUyapCompatibleHtml({ schemaVersion: 1, blocks: part.blocks, warnings: [] }) : '';
}

async function fetchCaseDocument(caseId: string, documentId: string): Promise<File> {
  const query = new URLSearchParams({ caseId, documentId });
  const response = await fetch(`/api/dashboard/cases/documents/download?${query}`, { cache: 'no-store' });
  if (!response.ok) throw new Error('Belge dosyadan alınamadı. Yetkinizi ve bağlantınızı kontrol edin.');
  const encodedName = /filename="([^"]*)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1];
  return new File([await response.blob()], encodedName ? decodeURIComponent(encodedName) : 'belge.udf');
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
  const [savingToCase, setSavingToCase] = useState(false);
  const [caseId, setCaseId] = useState('');
  const editorRef = useRef<Editor | null>(null);
  const contentRef = useRef<JSONContent>(EMPTY_CONTENT);
  /** Editör ilk ayarları bildirene kadar undefined; varsayılan ayarlar null olarak gelir. */
  const pageMetaRef = useRef<DocumentPageMeta | null | undefined>(undefined);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const draftTimer = useRef<number | null>(null);
  const nameRef = useRef(name);
  nameRef.current = name;
  const changedRef = useRef(false);

  const show = useCallback((next: Omit<OpenDocument, 'key'>) => {
    if (draftTimer.current) window.clearTimeout(draftTimer.current);
    editorRef.current = null;
    contentRef.current = next.content;
    pageMetaRef.current = undefined;
    changedRef.current = false;
    setName(next.name);
    setStatus('');
    setDocument((previous) => ({ ...next, key: (previous?.key ?? 0) + 1 }));
  }, []);

  const openFile = useCallback(
    async (file: File) => {
      setError('');
      setBusy(true);
      try {
        const imported = await importUdfFile(file);
        show({
          name: stripUdfExtension(file.name),
          content: imported.editorJson,
          signedOriginal: imported.signed ? file : null,
        });
        setNotices([...imported.parserWarnings, ...uniqueWarningMessages(imported.docModel.warnings)]);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'UDF dosyası açılamadı.');
      } finally {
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
    show({ name: draft?.name ?? NEW_NAME, content: draft?.content ?? EMPTY_CONTENT, signedOriginal: null });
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

  useEffect(
    () => () => {
      if (draftTimer.current) window.clearTimeout(draftTimer.current);
    },
    [],
  );

  function currentContent(): JSONContent {
    return withPageData(contentRef.current, pageMetaRef.current, document?.content);
  }

  const saveDraft = useCallback(() => {
    if (draftTimer.current) window.clearTimeout(draftTimer.current);
    draftTimer.current = window.setTimeout(() => {
      const savedAt = new Date();
      const draft: Draft = {
        name: nameRef.current,
        content: withPageData(contentRef.current, pageMetaRef.current, document?.content),
        savedAt: savedAt.toISOString(),
      };
      try {
        window.localStorage.setItem(draftKey, JSON.stringify(draft));
        setStatus(`Taslak bu tarayıcıda ${TIME.format(savedAt)} itibarıyla kayıtlı`);
      } catch {
        setStatus('Taslak kaydedilemedi. Belgeyi UDF olarak indirin.');
      }
    }, 800);
  }, [document, draftKey]);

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

  function downloadUdf() {
    setError('');
    try {
      const { file, warnings } = buildUdfFile();
      triggerDownload(file.name, file);
      setNotices(warnings);
      setStatus('UDF indirildi');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'UDF oluşturulamadı.');
    }
  }

  async function downloadPdf() {
    setError('');
    setBusy(true);
    try {
      const { createUdfPdf } = await import('@/apps/web/lib/editor/udf/renderPdf');
      const model = mapEditorJsonToDocModel(currentContent());
      triggerDownload(`${sanitizeBaseName(name)}.pdf`, await createUdfPdf(model, name));
      setNotices(uniqueWarningMessages(model.warnings));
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
    if (result.ok) setStatus(result.mode === 'html' ? 'Biçimiyle birlikte kopyalandı' : 'Düz metin olarak kopyalandı');
    else setError('Kopyalanamadı. Tarayıcının pano iznini kontrol edin.');
  }

  function makeEditableCopy() {
    if (!document) return;
    show({ name: `${name} (kopya)`, content: document.content, signedOriginal: null });
    setNotices(['Bu kopya imzasızdır. UYAP’a göndermeden önce yeniden imzalayın.']);
  }

  function handleDrop(event: DragEvent) {
    setDragging(false);
    const file = Array.from(event.dataTransfer.files).find((item) => isUdfFileName(item.name));
    if (!file) return;
    event.preventDefault();
    event.stopPropagation();
    replaceDocument(() => void openFile(file));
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
        className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4"
      >
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-0 flex-1 basis-56 space-y-1 text-sm">
            <span>Belge adı</span>
            <Input
              value={name}
              maxLength={160}
              onChange={(event) => {
                setName(event.target.value);
                if (!signed) saveDraft();
              }}
            />
          </label>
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
            Yeni belge
          </Button>
          <Button variant="outline" disabled={busy} onClick={() => fileInputRef.current?.click()}>
            <FolderOpen className="h-4 w-4" />
            UDF aç
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".udf,.zip"
            aria-label="Açılacak UDF dosyası"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) replaceDocument(() => void openFile(file));
            }}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={busy || !document} onClick={downloadUdf}>
            <Download className="h-4 w-4" />
            UDF indir
          </Button>
          <Button variant="outline" disabled={busy || !document} onClick={() => void downloadPdf()}>
            <FileText className="h-4 w-4" />
            PDF indir
          </Button>
          <Button variant="outline" disabled={busy || !document} onClick={() => void copyForUyap()}>
            <Copy className="h-4 w-4" />
            UYAP için kopyala
          </Button>
          {canSaveToCase && (
            <Button variant="outline" disabled={busy || !document} onClick={() => setSavingToCase(true)}>
              <Save className="h-4 w-4" />
              Davaya kaydet
            </Button>
          )}
          <span role="status" className="text-sm text-[var(--secondary)]">
            {busy ? 'Hazırlanıyor...' : status}
          </span>
        </div>
        <p className="text-xs text-[var(--secondary)]">
          UDF açma ve PDF’e çevirme cihazınızda yapılır. PDF okuma kopyasıdır, imzalı evrakın yerini tutmaz.
        </p>
      </section>

      {error && (
        <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}
      {signed && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <p>Bu belge elektronik imzalı. Aslı bozulmasın diye salt okunur açıldı.</p>
          <Button variant="outline" size="sm" onClick={makeEditableCopy}>
            Düzenlemek için kopya oluştur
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

      {(letterhead.header || letterhead.footer) && (
        <details className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">
          <summary className="cursor-pointer font-medium">Dosyanın anteti ve altbilgisi</summary>
          <p className="mt-2 text-[var(--secondary)]">
            Belgeyle birlikte korunur, UDF ve PDF çıktısına eklenir. Buradan değiştirilemez.
          </p>
          {[letterhead.header, letterhead.footer].filter(Boolean).map((html, index) => (
            <div
              key={index}
              className="mt-3 overflow-x-auto rounded-lg border bg-white p-4 text-black"
              dangerouslySetInnerHTML={{ __html: html }}
            />
          ))}
        </details>
      )}

      {document && (
        // Gömülü editörde tablo çizgisi görünmez; ince çizgi hücre sınırlarını gösterir.
        <div className="[&_.ProseMirror_td]:border [&_.ProseMirror_td]:border-slate-300 [&_.ProseMirror_td]:px-2 [&_.ProseMirror_td]:py-1 [&_.ProseMirror_td]:align-top [&_.ProseMirror_th]:border [&_.ProseMirror_th]:border-slate-300 [&_.ProseMirror_th]:px-2 [&_.ProseMirror_th]:py-1">
          <EditorUnified
            key={document.key}
            documentId="udf-workspace"
            parentManaged
            enableLegacyEvents={false}
            layout="embedded"
            initialContent={document.content}
            readOnly={signed}
            onParentSave={saveDraft}
            onReady={handleReady}
            onChange={handleChange}
            onPageMetaChange={handlePageMeta}
          />
        </div>
      )}

      {dragging && (
        <div className="pointer-events-none absolute inset-0 z-40 grid place-items-start justify-center rounded-2xl border-2 border-dashed border-[var(--primary)] bg-white/80 pt-24 text-lg font-medium text-slate-800">
          UDF dosyasını buraya bırakın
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
          <p>Açık belgedeki değişiklikler kapanacak. İndirmediyseniz kaybolur.</p>
        </ConfirmDialog>
      )}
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
