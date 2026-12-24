import type { guestSource } from '@/components/guest/data';
import { contentHash, contentKey, draftDocx, plainDraft, type Block } from './draft';

type Guest = ReturnType<typeof guestSource>;
export type SavedCopy = { caseId: string; documentId: string; repeated: boolean };

function read<T>(key: string, fallback: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) || 'null') as T) ?? fallback;
  } catch {
    return fallback;
  }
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
export function saveGuestCopy(guest: Guest, caseId: string, name: string, text: string): SavedCopy {
  const file = guest.data.cases.find((item) => item.id === caseId);
  if (!file) throw new Error('Dosya bulunamadı. Başka bir dosya seçin.');
  const list = (file.documents ??= []);
  const old = list.find((item) => contentKey(item.note) === contentKey(text));
  if (old) return { caseId, documentId: old.id, repeated: true };
  const item = { id: crypto.randomUUID(), document: name, note: text, addedAt: new Date().toISOString() };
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
