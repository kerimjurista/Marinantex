// Dosyanın (davanın) belgeleriyle alışveriş. Yalnızca VAR OLAN /api/dashboard/cases/documents ucu çağrılır:
// yetki, kota, tür ve boyut denetimi orada yapılır. Buradaki sınırlar kullanıcıya önceden haber vermek içindir.

import type { DocumentFacts } from '@/lib/dashboard/document-facts';
import { uploadDocumentParts, DOCUMENT_BUCKET, MAX_PDF, uploadLimit } from '@/lib/dashboard/document-parts';

const API = '/api/dashboard/cases/documents';
/** Dosya detayındaki yüklemenin kullandığı özel alan; sunucu yalnızca bu alandaki yüklemeyi onaylar. */
export { DOCUMENT_BUCKET };
export const MAX_DOCUMENT_BYTES = MAX_PDF;
const MAX_NAME = 200;

/** Belge ucunun kabul ettiği türler arasından sihirbazın üretebildikleri. */
const SAVABLE = new Set(['pdf', 'docx', 'xlsx', 'udf', 'jpg', 'png']);

export type DocumentErrorCode = 'DOC_SAVE_FAILED' | 'DOC_BAD_LINK' | 'DOC_NOT_FOUND' | 'DOC_FORBIDDEN' | 'DOC_UNAVAILABLE' | 'DOC_NETWORK';

/** Baytları yüklenmiş ama kaydı tamamlanmamış belge: yeniden denenince ikinci kayıt açılmaz. */
export interface PendingUpload {
  caseId: string;
  fileName: string;
  documentId: string;
}

export class DocumentError extends Error {
  constructor(
    readonly code: DocumentErrorCode,
    /** Sunucunun kullanıcıya dönük Türkçe açıklaması (ör. kota doldu). */
    readonly reason: string | null = null,
    readonly pending: PendingUpload | null = null,
  ) {
    super(code);
  }
}

export interface DocumentSource {
  caseId: string;
  documentId: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Adresteki ?dosya=&belge= çifti. null: belge istenmemiş; 'invalid': bağlantı eksik ya da bozuk. */
export function parseDocumentSource(params: { get(name: string): string | null }): DocumentSource | 'invalid' | null {
  const caseId = params.get('dosya');
  const documentId = params.get('belge');
  if (caseId === null && documentId === null) return null;
  return caseId && documentId && UUID.test(caseId) && UUID.test(documentId) ? { caseId, documentId } : 'invalid';
}

export type SaveBlocker = 'type' | 'size';

export function saveBlocker(output: { extension: string; size: number }): SaveBlocker | null {
  if (!SAVABLE.has(output.extension)) return 'type';
  return output.size > uploadLimit(output.extension) ? 'size' : null;
}

/** "sozlesme.pdf" + "birleştirilmiş" -> "sozlesme (birleştirilmiş)" */
export function suggestDocumentName(originalName: string, operation: string): string {
  const base = originalName.replace(/\.[^.]+$/, '').trim();
  return cleanDocumentName(base ? `${base} (${operation})` : operation);
}

export function cleanDocumentName(name: string): string {
  return name.replace(/[\u0000-\u001f/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME).trim();
}

/** Uzantı kullanıcıya bırakılmaz; yazdıysa ikinci kez eklenmez. */
export function documentFileName(name: string, extension: string): string {
  const suffix = `.${extension}`;
  const clean = cleanDocumentName(name);
  return (clean.toLowerCase().endsWith(suffix) ? clean.slice(0, -suffix.length).trim() : clean) + suffix;
}

async function json(response: Response): Promise<Record<string, unknown>> {
  const body: unknown = await response.json().catch(() => null);
  return body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
}

const text = (value: unknown) => (typeof value === 'string' && value ? value : null);

function post(body: object): Promise<Response> {
  return fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

/** Tek istekte yükleme: baytlar ve kayıt birlikte gider. */
async function postWhole(caseId: string, fileName: string, blob: Blob, mimeType: string, found?: DocumentFacts): Promise<string> {
  const form = new FormData();
  form.set('caseId', caseId);
  form.set('file', new File([blob], fileName, { type: mimeType }));
  if (found) form.set('found', JSON.stringify(found));
  const response = await fetch(API, { method: 'POST', body: form });
  const body = await json(response);
  const id = text((body.document as { id?: unknown } | undefined)?.id);
  if (!response.ok || !id) throw new DocumentError('DOC_SAVE_FAILED', text(body.error));
  return id;
}

interface ListedDocument {
  id: string;
  fileName: string;
  mimeType: string;
}

async function listDocuments(caseId: string, signal?: AbortSignal): Promise<ListedDocument[]> {
  const response = await fetch(`${API}?caseId=${encodeURIComponent(caseId)}`, { cache: 'no-store', signal });
  if (response.status === 401 || response.status === 403) throw new DocumentError('DOC_FORBIDDEN');
  if (!response.ok) throw new DocumentError('DOC_UNAVAILABLE');
  const { items } = await json(response);
  return Array.isArray(items) ? (items as ListedDocument[]) : [];
}

/** Baytları tarayıcıdan doğrudan özel depolama alanına yükler (sunucusuz işlevlerin gövde sınırına takılmaz). */
async function uploadToStorage(path: string, token: string, blob: Blob): Promise<boolean> {
  const { createClient } = await import('@/utils/supabase/client');
  const { error } = await createClient().storage.from(DOCUMENT_BUCKET).uploadToSignedUrl(path, token, blob, { cacheControl: '0' });
  return !error;
}

/**
 * Çıktıyı seçilen dosyanın belgelerine kaydeder ve belge kimliğini döndürür.
 * Son adımın yanıtı kaybolursa hata `pending` taşır; aynı istek onunla yinelenirse yalnızca son adım tekrarlanır.
 */
export async function saveDocument(
  input: { caseId: string; fileName: string; blob: Blob; mimeType: string; pending?: PendingUpload | null; found?: DocumentFacts },
  upload: typeof uploadToStorage = uploadToStorage,
): Promise<string> {
  const { caseId, fileName, blob, mimeType, found } = input;
  let pending = input.pending?.caseId === caseId && input.pending.fileName === fileName ? input.pending : null;
  try {
    if (!pending) {
      if (blob.size > uploadLimit(fileName.split('.').pop() || '')) {
        throw new DocumentError('DOC_SAVE_FAILED', 'PDF için 5 MB, diğer belgeler için 10 MB sınırı geçerlidir.');
      }
      const prepared = await post({ action: 'prepare', caseId, fileName, mimeType, size: blob.size, found });
      const ticket = await json(prepared);
      const documentId = text(ticket.documentId);
      const path = text(ticket.path);
      const token = text(ticket.token);
      // Uygulamanın yayındaki belge ucu iki adımlı yüklemeyi bilmez ve açıklamasız sunucu hatası verir;
      // dosyayı tek istekte bekler.
      if (!prepared.ok && prepared.status >= 500 && !text(ticket.error)) return await postWhole(caseId, fileName, blob, mimeType, found);
      if (!prepared.ok || !documentId) throw new DocumentError('DOC_SAVE_FAILED', text(ticket.error));
      const uploaded = ticket.provider === 'appwrite'
        ? await uploadDocumentParts(caseId, documentId, blob)
        : path && token && await upload(path, token, blob.slice(0, blob.size, text(ticket.mimeType) ?? mimeType));
      if (!uploaded) {
        throw new DocumentError('DOC_SAVE_FAILED');
      }
      pending = { caseId, fileName, documentId };
    }
    const { documentId } = pending;
    const finished = await post({ action: 'finish', caseId, documentId });
    if (finished.ok) return documentId;
    // Önceki denemenin yanıtı yolda kaybolmuş olabilir: belge listedeyse kayıt zaten tamamdır.
    if ((await listDocuments(caseId)).some((item) => item.id === documentId)) return documentId;
    // 409: bu yükleme tamamlanamaz, sonraki deneme baştan başlar.
    throw new DocumentError('DOC_SAVE_FAILED', text((await json(finished)).error), finished.status === 409 ? null : pending);
  } catch (error) {
    if (error instanceof DocumentError && error.code === 'DOC_SAVE_FAILED') throw error;
    throw new DocumentError('DOC_SAVE_FAILED', null, pending);
  }
}

/** Kayıtlı belgeyi mevcut indirme ucundan tarayıcıya alır. */
export async function loadDocument({ caseId, documentId }: DocumentSource, signal?: AbortSignal): Promise<File> {
  try {
    const entry = (await listDocuments(caseId, signal)).find((item) => item.id === documentId.toLowerCase());
    if (!entry) throw new DocumentError('DOC_NOT_FOUND');
    const query = `caseId=${encodeURIComponent(caseId)}&documentId=${encodeURIComponent(documentId)}`;
    const response = await fetch(`${API}/download?${query}`, { cache: 'no-store', signal });
    if (response.status === 401 || response.status === 403) throw new DocumentError('DOC_FORBIDDEN');
    if (response.status === 404) throw new DocumentError('DOC_NOT_FOUND');
    if (!response.ok) throw new DocumentError('DOC_UNAVAILABLE');
    return new File([await response.blob()], entry.fileName, { type: entry.mimeType });
  } catch (error) {
    if (error instanceof DocumentError || signal?.aborted) throw error;
    throw new DocumentError('DOC_NETWORK');
  }
}
