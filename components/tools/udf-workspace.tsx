'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import type { Editor, JSONContent } from '@tiptap/react';
import { Copy, Download, EyeOff, FilePlus2, Files, FileText, FolderOpen, GitCompare, ListChecks, PanelTop, Save, WandSparkles, X } from 'lucide-react';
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
  type UdfSource,
} from '@/apps/web/lib/editor/udf';
import { checkDocument } from '@/apps/web/lib/editor/review/checkDocument';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { SaveUdfToCase } from '@/components/tools/save-udf-to-case';
import { BatchPdfDialog } from '@/components/tools/udf/batch-pdf-dialog';
import { CompareDialog } from '@/components/tools/udf/compare-dialog';
import { OPENABLE_FILES, createPdf, fetchCaseDocument, isOpenableFile, openDocumentFile } from '@/components/tools/udf/files';
import { FillDialog } from '@/components/tools/udf/fill-dialog';
import { LetterheadDialog } from '@/components/tools/udf/letterhead-dialog';
import { MaskDialog } from '@/components/tools/udf/mask-dialog';
import { DOCUMENT_TEMPLATES, fillTemplate } from '@/lib/udf/templates';

type OpenDocument = {
  /** Değişince editör yeni belgeyle baştan kurulur. */
  key: number;
  name: string;
  content: JSONContent;
  /** İmzalı dosyanın değiştirilmemiş aslı; varken belge salt okunurdur. */
  signedOriginal: File | null;
  /** İçerik bir araçla değiştirildi; taslağa kaydedilmesi gerekir. */
  edited?: boolean;
};

type Tool = 'letterhead' | 'fill' | 'mask' | 'compare' | 'batch';

type Draft = { name: string; content: JSONContent; savedAt: string };

const EMPTY_CONTENT: JSONContent = {
  type: 'doc',
  content: [{ type: 'paragraph', attrs: { textAlign: 'justify' } }],
};
/** "1)" biçimli listeler; Tailwind @counter-style yazamaz. */
const LIST_STYLE = `@counter-style udf-parenthesis { system: extends decimal; suffix: ") "; }
.ProseMirror ol[data-list-parenthesis="true"] { list-style-type: udf-parenthesis !important; }`;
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
        const opened = await openDocumentFile(file);
        show({ name: opened.name, content: opened.content, signedOriginal: opened.signed ? file : null });
        setNotices(opened.warnings);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Dosya açılamadı.');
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
    // Taslak imzayı taşıyamaz; imzalı belge sessizce imzasız bir kopyaya dönüşmesin.
    if (document?.signedOriginal) {
      setStatus('İmzalı belgenin taslağı tutulmaz, aslı değişmedi');
      return;
    }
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

  useEffect(() => {
    if (!document?.edited) return;
    changedRef.current = true;
    saveDraft();
  }, [document, saveDraft]);

  /** Bir aracın değiştirdiği içerikle editörü yeniden kurar. */
  function applyContent(content: JSONContent, message: string) {
    show({ name, content, signedOriginal: null, edited: true });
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
    const file = Array.from(event.dataTransfer.files).find((item) => isOpenableFile(item.name));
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
            UDF veya Word aç
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept={OPENABLE_FILES}
            aria-label="Açılacak UDF veya Word dosyası"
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
        <div role="group" aria-label="Belge araçları" className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
          <select
            aria-label="Şablondan başla"
            value=""
            disabled={busy || !document}
            onChange={(event) => openTemplate(event.target.value)}
            className="h-9 rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
          >
            <option value="">Şablondan başla</option>
            {DOCUMENT_TEMPLATES.map((template) => (
              <option key={template.id} value={template.id}>
                {template.name}
              </option>
            ))}
          </select>
          {canSaveToCase && (
            <Button size="sm" variant="outline" disabled={busy || !document || signed} onClick={() => setTool('fill')}>
              <WandSparkles className="h-4 w-4" />
              Davadan doldur
            </Button>
          )}
          <Button size="sm" variant="outline" disabled={busy || !document || signed} onClick={() => setTool('letterhead')}>
            <PanelTop className="h-4 w-4" />
            Antet
          </Button>
          <Button size="sm" variant="outline" disabled={busy || !document} onClick={review}>
            <ListChecks className="h-4 w-4" />
            Kontrol et
          </Button>
          <Button size="sm" variant="outline" disabled={busy || !document} onClick={() => setTool('mask')}>
            <EyeOff className="h-4 w-4" />
            Bilgi gizle
          </Button>
          <Button size="sm" variant="outline" disabled={busy || !document} onClick={() => setTool('compare')}>
            <GitCompare className="h-4 w-4" />
            Karşılaştır
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setTool('batch')}>
            <Files className="h-4 w-4" />
            Toplu PDF
          </Button>
        </div>
        <p className="text-xs text-[var(--secondary)]">
          UDF ve Word açma, PDF’e çevirme cihazınızda yapılır. PDF okuma kopyasıdır, imzalı evrakın yerini tutmaz.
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
          <summary className="cursor-pointer font-medium">Belgenin anteti ve altbilgisi</summary>
          <p className="mt-2 text-[var(--secondary)]">
            Belgeyle birlikte korunur, UDF ve PDF çıktısına eklenir. “Antet” düğmesinden değiştirebilirsiniz.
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
        // Gömülü editör tablo çizgisini ve liste numarasını kendisi göstermez.
        <div className="[&_.ProseMirror_td]:border [&_.ProseMirror_td]:border-slate-300 [&_.ProseMirror_td]:px-2 [&_.ProseMirror_td]:py-1 [&_.ProseMirror_td]:align-top [&_.ProseMirror_th]:border [&_.ProseMirror_th]:border-slate-300 [&_.ProseMirror_th]:px-2 [&_.ProseMirror_th]:py-1 [&_.ProseMirror_ol]:list-decimal [&_.ProseMirror_ol]:pl-7 [&_.ProseMirror_ul:not([data-type=taskList])]:list-disc [&_.ProseMirror_ul]:pl-7">
          <style>{LIST_STYLE}</style>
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
          UDF veya Word dosyasını buraya bırakın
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
      {tool === 'letterhead' && (
        <LetterheadDialog
          owner={owner}
          current={readLetterhead(currentContent())}
          close={() => setTool(null)}
          onApply={(next) => {
            setTool(null);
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
