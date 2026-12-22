import type { JSONContent } from '@tiptap/react';
import { importUdfFile, isUdfFileName, stripUdfExtension, uniqueWarningMessages } from '@/apps/web/lib/editor/udf';
import { importDocxFile, isWordFileName } from '@/apps/web/lib/editor/docx/readDocx';
import type { PdfAttachment } from '@/apps/web/lib/editor/udf/renderPdf';
import { readUdfSignatures, type UdfSignature } from '@/apps/web/lib/editor/udf/readSignatures';

export const OPENABLE_FILES = '.udf,.zip,.docx,.doc';

export type OpenedFile = { name: string; content: JSONContent; warnings: string[]; signed: boolean; signatures?: UdfSignature[] };

export function isOpenableFile(name: string): boolean {
  return isUdfFileName(name) || isWordFileName(name);
}

/** UDF veya Word dosyasını editörün belge yapısına çevirir. */
export async function openDocumentFile(file: File): Promise<OpenedFile> {
  if (isWordFileName(file.name)) {
    const { editorJson, warnings } = await importDocxFile(file);
    return { name: file.name.normalize('NFC').replace(/\.docx?$/i, ''), content: editorJson, warnings, signed: false };
  }
  const { editorJson, parserWarnings, docModel, signed } = await importUdfFile(file);
  return {
    name: stripUdfExtension(file.name.normalize('NFC')),
    content: editorJson,
    warnings: [...parserWarnings, ...uniqueWarningMessages(docModel.warnings)],
    signed,
    signatures: signed ? await readUdfSignatures(new Uint8Array(await file.arrayBuffer())) : [],
  };
}

export async function fetchCaseDocument(caseId: string, documentId: string): Promise<File> {
  const query = new URLSearchParams({ caseId, documentId });
  const response = await fetch(`/api/dashboard/cases/documents/download?${query}`, { cache: 'no-store' });
  if (!response.ok) throw new Error('Belge dosyadan alınamadı. Yetkinizi ve bağlantınızı kontrol edin.');
  const encodedName = /filename="([^"]*)"/.exec(response.headers.get('Content-Disposition') ?? '')?.[1];
  return new File([await response.blob()], encodedName ? decodeURIComponent(encodedName) : 'belge.udf');
}

export async function createPdf(content: JSONContent, title: string, attachments?: PdfAttachment[], covers?: boolean): Promise<{ blob: Blob; warnings: string[] }> {
  const [{ createUdfPdf }, { mapEditorJsonToDocModel }] = await Promise.all([
    import('@/apps/web/lib/editor/udf/renderPdf'),
    import('@/apps/web/lib/editor/udf'),
  ]);
  const model = mapEditorJsonToDocModel(content);
  return { blob: await createUdfPdf(model, title, attachments, covers), warnings: uniqueWarningMessages(model.warnings) };
}

export async function createWord(content: JSONContent, title: string): Promise<{ blob: Blob; warnings: string[] }> {
  const [{ createWordFile }, { mapEditorJsonToDocModel }] = await Promise.all([import('@/lib/udf/word'), import('@/apps/web/lib/editor/udf')]);
  const model = mapEditorJsonToDocModel(content);
  return { blob: await createWordFile(model, title), warnings: uniqueWarningMessages(model.warnings) };
}

/** PDF'i yazdırma penceresinde açar. Tarayıcı bunu sayfa içinden yapamıyorsa `false` döner. */
export async function printPdf(pdf: Blob): Promise<boolean> {
  // Telefonlar gizli çerçevedeki PDF'in yerine bütün sayfayı yazdırır.
  if (!navigator.pdfViewerEnabled || window.matchMedia('(pointer: coarse)').matches) return false;
  const url = URL.createObjectURL(pdf);
  const frame = window.document.createElement('iframe');
  frame.title = 'Yazdırılacak belge';
  frame.dataset.printFrame = '';
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0;pointer-events:none';
  window.document.querySelectorAll('iframe[data-print-frame]').forEach((old) => old.remove());
  try {
    await new Promise<void>((resolve, reject) => {
      frame.onload = () => resolve();
      // PDF'i göstermek yerine indiren tarayıcıda çerçeve hiç yüklenmez.
      window.setTimeout(() => reject(new Error('PDF açılamadı.')), 8000);
      frame.src = url;
      window.document.body.append(frame);
    });
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    // Yazdırma penceresi açıkken çerçeve kaldırılırsa çıktı boş kalır.
    window.setTimeout(() => {
      frame.remove();
      URL.revokeObjectURL(url);
    }, 10 * 60_000);
    return true;
  } catch {
    frame.remove();
    URL.revokeObjectURL(url);
    return false;
  }
}
