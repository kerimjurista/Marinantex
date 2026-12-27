import { createHash } from 'node:crypto';
import { localDocuments } from '@/lib/dashboard/appwrite-documents';
import { PART_BYTES, MAX_PDF } from '@/lib/dashboard/document-parts';

export function storage() {
  const store = localDocuments();
  if (!store) throw Error('Özel belge deposu kullanılamıyor.');
  return store;
}

// Scope every object to the authenticated owner. Never use a supplied storage path.
export function objectId(kind: 'answer' | 'text' | 'pdf', ...parts: string[]) {
  const h = createHash('sha256').update(JSON.stringify(['noblerai-v1',kind,...parts])).digest('hex');
  return [h.slice(0,8),h.slice(8,12),'5'+h.slice(13,16),'8'+h.slice(17,20),h.slice(20,32)].join('-');
}

type Scope = { owner: string; bureau: string; thread: string; id: string };
export function key(kind: 'text' | 'pdf', s: Scope) {
  return objectId(kind, s.owner, s.bureau, s.thread.toLowerCase(), s.id.toLowerCase());
}

export const maxPdf = MAX_PDF;
// Old references must stay readable and removable after the new upload limit.
const legacyMaxPdf = 10 * 1024 * 1024;
export function reference(content: string) {
  const match = /^noblerai:aw1:(\d{1,6}):(\d{1,8}):(pending|ready)$/.exec(content);
  if (!match || !Number(match[1]) || +match[1] > 400000 || +match[2] > legacyMaxPdf) return null;
  return { text: +match[1], size: +match[2], ready: match[3] === 'ready' };
}

export async function saveText(scope: Scope, content: string, size = 0) {
  const blob = new Blob([content]);
  const store = storage();
  const id = key('text', scope);
  await store.write(id, blob.size, 0, blob);
  return 'noblerai:aw1:' + blob.size + ':' + size + ':pending';
}

export async function readText(scope: Scope, content: string) {
  const ref = reference(content);
  if (!ref) return content;
  return (await storage().read(key('text', scope), ref.text)).text();
}

export async function writePdf(scope: Scope, content: string, index: number, blob: Blob) {
  const ref = reference(content);
  if (!ref?.size || ref.size > maxPdf || ref.ready || !Number.isSafeInteger(index) || index < 0 ||
      !blob.size || blob.size !== Math.min(PART_BYTES, ref.size - index * PART_BYTES) ||
      (!index && await blob.slice(0, 5).text() !== '%PDF-')) throw Error('Geçersiz PDF.');
  const store = storage();
  const id = key('pdf', scope);
  await store.write(id, ref.size, index, blob, 'application/pdf');
  if ((index + 1) * PART_BYTES < ref.size) return false;
  await store.verify(id, ref.size);
  return true;
}

export async function readPdf(scope: Scope, content: string, part?: number) {
  const ref = reference(content);
  if (!ref?.ready || !ref.size) throw Error('PDF bulunamadı.');
  return storage().read(key('pdf', scope), ref.size, part);
}

export async function removeAttachment(scope: Scope, content: string) {
  const ref = reference(content);
  if (!ref) return;
  const store = storage();
  if (ref.size) await store.remove(key('pdf', scope), ref.size);
  await store.remove(key('text', scope), ref.text);
}
