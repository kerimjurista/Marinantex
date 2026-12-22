import type { JSONContent } from '@tiptap/react';
import { importUdfFile, isUdfFileName, stripUdfExtension, uniqueWarningMessages } from '@/apps/web/lib/editor/udf';
import { importDocxFile, isWordFileName } from '@/apps/web/lib/editor/docx/readDocx';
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
    return { name: file.name.replace(/\.docx?$/i, ''), content: editorJson, warnings, signed: false };
  }
  const { editorJson, parserWarnings, docModel, signed } = await importUdfFile(file);
  return {
    name: stripUdfExtension(file.name),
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

export async function createPdf(content: JSONContent, title: string): Promise<{ blob: Blob; warnings: string[] }> {
  const [{ createUdfPdf }, { mapEditorJsonToDocModel }] = await Promise.all([
    import('@/apps/web/lib/editor/udf/renderPdf'),
    import('@/apps/web/lib/editor/udf'),
  ]);
  const model = mapEditorJsonToDocModel(content);
  return { blob: await createUdfPdf(model, title), warnings: uniqueWarningMessages(model.warnings) };
}
