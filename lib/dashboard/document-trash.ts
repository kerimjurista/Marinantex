import type { SupabaseClient } from '@supabase/supabase-js';
import { localDocuments } from './appwrite-documents';
import { DOCUMENT_BUCKET, documentPath, externalPath } from './document-storage';

/** Silinen belge bu kadar gün çöp kutusunda bekler, sonra depodan ve veritabanından kalıcı olarak silinir. */
export const TRASH_DAYS = 15;
const DAY = 86_400_000;

export const trashCutoff = (now = Date.now()) => new Date(now - TRASH_DAYS * DAY).toISOString();

/** Son gün "1 gün" görünür; süre dolunca 0 olur. */
export function daysLeft(deletedAt: string, now = Date.now()) {
  return Math.max(0, Math.ceil((Date.parse(deletedAt) + TRASH_DAYS * DAY - now) / DAY));
}

export type TrashRow = {
  id: string;
  case_id: string;
  file_name: string;
  file_size: number;
  storage_path: string | null;
  deleted_at: string;
  metadata: { pending?: boolean; purging?: boolean } | null;
};

export const TRASH_COLUMNS = 'id, case_id, file_name, file_size, storage_path, deleted_at, metadata';

/** Dosyayı depodan silen işlevi verir. Depoya ulaşılamıyorsa hata atar; kayda henüz dokunulmamıştır. */
function storedFile(admin: SupabaseClient, row: TrashRow): () => Promise<void> {
  if (!row.storage_path) return async () => {};
  if (row.storage_path === externalPath(row.case_id, row.id)) {
    const store = localDocuments();
    if (!store) throw new Error('Belge deposu bağlı değil.');
    return () => store.remove(row.id, Number(row.file_size));
  }
  if (row.storage_path !== documentPath(row.case_id, row.id)) throw new Error('Belge konumu doğrulanamadı.');
  return async () => {
    const { error } = await admin.storage.from(DOCUMENT_BUCKET).remove([row.storage_path!]);
    if (error) throw new Error('Belge depodan silinemedi.');
  };
}

/**
 * Belgeyi depodan ve veritabanından kalıcı olarak siler; silindiyse true döner.
 * Önce kaydı işaretler: aynı anda geri alınan belgenin dosyası silinmesin. Depo hata verirse
 * kayıt işaretli kalır, belge kaybolmuş sayılmaz ve günlük temizlik yeniden dener.
 */
export async function purgeDocument(admin: SupabaseClient, row: TrashRow, userId: string | null): Promise<boolean> {
  try {
    const removeFile = storedFile(admin, row);
    const claimed = await admin.from('case_documents')
      .update({ metadata: { ...row.metadata, purging: true } })
      .eq('id', row.id).eq('case_id', row.case_id).eq('deleted_at', row.deleted_at)
      .select('id').maybeSingle();
    if (claimed.error || !claimed.data) return false;

    await removeFile();
    const removed = await admin.from('case_documents').delete()
      .eq('id', row.id).eq('case_id', row.case_id).eq('metadata->>purging', 'true')
      .not('deleted_at', 'is', null)
      .select('id').maybeSingle();
    if (removed.error || !removed.data) return false;
  } catch {
    return false;
  }

  // Yarım kalan yükleme hiçbir listede görünmemişti; geçmişe de yazılmaz.
  if (!row.metadata?.pending) {
    await admin.from('case_timeline_events').insert({
      case_id: row.case_id,
      event_type: 'user_action',
      title: userId ? 'Belge kalıcı olarak silindi' : `Belge ${TRASH_DAYS} gün dolduğu için kalıcı olarak silindi`,
      description: row.file_name,
      metadata: { documentId: row.id },
      created_by: userId,
    });
  }
  return true;
}

/**
 * Süresi dolanları ve silinmesi yarım kalanları temizler. Yarım kalan yüklemelerin de `deleted_at` değeri
 * doludur; onlar da aynı süre sonunda gider. Zaman yetmezse kalanı ertesi güne bırakır.
 */
export async function purgeExpired(admin: SupabaseClient, budgetMs = 45_000): Promise<{ purged: number; failed: number }> {
  const stopAt = Date.now() + budgetMs;
  const page = () => admin.from('case_documents').select(TRASH_COLUMNS).order('deleted_at').limit(500);
  const [expired, unfinished] = await Promise.all([
    page().lt('deleted_at', trashCutoff()),
    page().not('deleted_at', 'is', null).eq('metadata->>purging', 'true'),
  ]);
  if (expired.error || unfinished.error) throw new Error('Çöp kutusu okunamadı.');

  const rows = new Map<string, TrashRow>();
  for (const row of [...expired.data, ...unfinished.data] as TrashRow[]) rows.set(row.id, row);
  let purged = 0, failed = 0;
  for (const row of rows.values()) {
    if (Date.now() > stopAt) break;
    if (await purgeDocument(admin, row, null)) purged++;
    else failed++;
  }
  return { purged, failed };
}
