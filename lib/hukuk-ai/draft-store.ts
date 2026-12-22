import type { guestSource } from '@/components/guest/data';
import type { Origin } from './case-documents';
import { contentHash, contentKey, draftDocx, editorContent, isImprint, plainDraft, withImprint, type Block, type Draft } from './draft';

type Guest = ReturnType<typeof guestSource>;
export type SavedCopy = { caseId: string; documentId: string; repeated: boolean };

function read<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) || 'null') as T) ?? fallback;
  } catch {
    return fallback;
  }
}

// ── Üye: belge editörü ────────────────────────────────────────────────
// Kayıt biçimi, editörün "Yeni belge" düğmesinin yazdığı biçimle aynıdır (apps/web/components/editor/editor-documents-home.tsx).
const indexKey = 'editor-unified:document-index';
const draftKey = (id: string) => 'editor-unified:draft:' + id;
const entriesKey = 'lexlieu.noblerai.editor.v1';
export type EditorEntry = { turn: string; id: string; local: boolean; name: string; caseId?: string; caseTitle?: string };
export const editorEntries = () => read<EditorEntry[]>(entriesKey, []).filter((entry) => entry?.id && entry.name);
export const editorEntry = (id: string) => editorEntries().find((entry) => entry.id === id) || null;

/** Editör açılışta aynı soruyu sorar; yanıt olumluysa belge sunucuda, değilse bu tarayıcıda tutulur. */
async function editorApi() {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || 'http://localhost:4000';
  const token = localStorage.getItem('mx_access_token');
  const tenant = localStorage.getItem('mx_tenant_id');
  const headers: Record<string, string> = {
    ...(token && { Authorization: 'Bearer ' + token }),
    ...(tenant && { 'x-tenant-id': tenant }),
  };
  const ok = await fetch(base + '/auth/me', { credentials: 'include', cache: 'no-store', headers, signal: AbortSignal.timeout(6000) })
    .then((response) => response.ok)
    .catch(() => false);
  return ok ? { base, headers } : null;
}
export async function openInEditor(draft: Draft, origin?: Origin): Promise<EditorEntry> {
  const entries = editorEntries();
  const old = entries.find((entry) => entry.turn === draft.turn);
  if (old && (!old.local || localStorage.getItem(draftKey(old.id)))) return old;
  const canonical = { type: 'tiptap_doc', schemaVersion: 1, content: editorContent(withImprint(draft)) };
  const api = await editorApi();
  let id = '';
  if (api) {
    const response = await fetch(api.base + '/documents', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...api.headers },
      body: JSON.stringify({ title: draft.name, type: 'PETITION', schemaVersion: 1, canonicalJson: canonical }),
    });
    const data = (await response.json().catch(() => null)) as { id?: string; documentId?: string; item?: { id?: string } } | null;
    id = String(data?.id || data?.documentId || data?.item?.id || '');
    if (!response.ok || !id) throw new Error('Belge oluşturulamadı. Lütfen tekrar deneyin.');
  } else {
    id = 'local-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const now = new Date().toISOString();
    const index = read<{ id: string }[]>(indexKey, []);
    try {
      localStorage.setItem(draftKey(id), JSON.stringify({ canonical, updatedAt: now }));
      localStorage.setItem(
        indexKey,
        JSON.stringify([{ id, title: draft.name, status: 'DRAFT', type: 'PETITION', updatedAt: now, createdAt: now }, ...(Array.isArray(index) ? index : [])].slice(0, 60)),
      );
    } catch {
      localStorage.removeItem(draftKey(id));
      throw new Error('Tarayıcı depolaması dolu veya kapalı. Belge oluşturulamadı.');
    }
  }
  const entry: EditorEntry = { turn: draft.turn, id, local: !api, name: draft.name, caseId: origin?.caseId, caseTitle: origin?.caseTitle };
  localStorage.setItem(entriesKey, JSON.stringify([entry, ...entries.filter((item) => item.turn !== draft.turn)].slice(0, 60)));
  return entry;
}
/** Editör başlığı ilk satırdan alır; ilk satır künyeyken listede belge adı görünsün. */
export function restoreEditorTitles() {
  const index = read<{ id: string; title?: string }[]>(indexKey, []);
  if (!Array.isArray(index)) return;
  const names = new Map(editorEntries().map((entry) => [entry.id, entry.name]));
  let changed = false;
  for (const item of index) {
    const name = names.get(item?.id);
    if (name && item.title !== name && isImprint(item.title || '')) {
      item.title = name;
      changed = true;
    }
  }
  if (changed) localStorage.setItem(indexKey, JSON.stringify(index));
}

// ── Üye: dosyanın belgeleri ───────────────────────────────────────────
const copiesKey = 'lexlieu.noblerai.copies.v1';
const active = new Map<string, Promise<SavedCopy>>();
export async function saveToCase(caseId: string, name: string, blocks: Block[]): Promise<SavedCopy> {
  const key = caseId + ':' + (await contentHash(plainDraft(blocks)));
  // Çift tıklama aynı isteği bekler, ikinci yükleme başlamaz.
  const running = active.get(key);
  if (running) return running.then((copy) => ({ ...copy, repeated: true }));
  const task = upload(caseId, name, blocks, key).finally(() => active.delete(key));
  active.set(key, task);
  return task;
}
async function upload(caseId: string, name: string, blocks: Block[], key: string): Promise<SavedCopy> {
  const url = '/api/dashboard/cases/documents';
  const saved = read<Record<string, string>>(copiesKey, {});
  if (saved[key]) {
    const response = await fetch(url + '?caseId=' + encodeURIComponent(caseId), { cache: 'no-store' });
    const data = (await response.json().catch(() => null)) as { items?: { id: string }[] } | null;
    // Belge dosyadan silindiyse yeniden eklenebilir.
    if (!response.ok || !data?.items) throw new Error('Dosyanın belgeleri kontrol edilemedi. Lütfen tekrar deneyin.');
    if (data.items.some((item) => item.id === saved[key])) return { caseId, documentId: saved[key], repeated: true };
  }
  const form = new FormData();
  form.append('caseId', caseId);
  form.append('file', new File([await draftDocx(blocks)], name + '.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
  const response = await fetch(url, { method: 'POST', body: form });
  const data = (await response.json().catch(() => null)) as { document?: { id: string }; error?: string } | null;
  if (!response.ok || !data?.document) throw new Error(data?.error || 'Belge dosyaya kaydedilemedi. Lütfen tekrar deneyin.');
  try {
    localStorage.setItem(copiesKey, JSON.stringify(Object.fromEntries([[key, data.document.id], ...Object.entries(saved).filter(([old]) => old !== key)].slice(0, 200))));
  } catch {
    // Kayıt tamamlandı; yalnız tekrar kontrolü bu sekmeyle sınırlı kalır.
  }
  return { caseId, documentId: data.document.id, repeated: false };
}

// ── Misafir ve bireysel hesap: sekmedeki kayıtlar ─────────────────────
const storageError = 'Belge saklanamadı. Sekme depolamasını kontrol edin.';
export function openGuestDraft(guest: Guest, draft: Draft, origin?: Origin): string {
  const list = (guest.data.drafts ??= []);
  const old = list.find((item) => item.turn === draft.turn);
  if (old) return old.id;
  const item = { id: crypto.randomUUID(), turn: draft.turn, document: draft.name, note: plainDraft(withImprint(draft)), caseId: origin?.caseId };
  list.unshift(item);
  if (guest.save() === false) {
    list.shift();
    throw new Error(storageError);
  }
  return item.id;
}
export function saveGuestCopy(guest: Guest, caseId: string, name: string, text: string): SavedCopy {
  const file = guest.data.cases.find((item) => item.id === caseId);
  if (!file) throw new Error('Dosya bulunamadı. Başka bir dosya seçin.');
  const list = (file.documents ??= []);
  const old = list.find((item) => contentKey(item.note) === contentKey(text));
  if (old) return { caseId, documentId: old.id, repeated: true };
  const item = { id: crypto.randomUUID(), document: name, note: text };
  const before = file.updatedAt;
  list.unshift(item);
  file.updatedAt = new Date().toISOString();
  if (guest.save() === false) {
    list.shift();
    file.updatedAt = before;
    throw new Error(storageError);
  }
  return { caseId, documentId: item.id, repeated: false };
}
