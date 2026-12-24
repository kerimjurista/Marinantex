import type { SupabaseClient } from '@supabase/supabase-js';
import type { Thread } from './context';

/**
 * Sohbet tablolarında silinme alanı yoktur. Çöpteki sohbetin ekleri arasında bu adla bir işaret satırı durur;
 * satırın tarihi silinme anıdır. İşaret sohbete bağlıdır, sohbet kalıcı silinince veritabanında onunla gider.
 */
const MARK = '__lex_trash__';
type Scope = { owner: string; bureau: string };
export type TrashedThread = Thread & { deletedAt: string };

const documents = (db: SupabaseClient, personal: boolean) => db.from(personal ? 'hai_personal_documents' : 'hai_documents');

/** Sohbetleri listede kalanlar ve çöptekiler olarak ayırır. */
export async function splitTrash(db: SupabaseClient, personal: boolean, scope: Scope, load: PromiseLike<{ data: Thread[] }>) {
  const [threads, marks] = await Promise.all([
    load,
    documents(db, personal).select('thread,created_at').match({ ...scope, name: MARK }).throwOnError(),
  ]);
  const deleted = new Map((marks.data ?? []).map((row) => [row.thread as string, row.created_at as string]));
  return {
    threads: threads.data.filter((thread) => !deleted.has(thread.id)),
    trash: threads.data
      .flatMap((thread): TrashedThread[] => (deleted.has(thread.id) ? [{ ...thread, deletedAt: deleted.get(thread.id)! }] : []))
      .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt)),
  };
}

export async function inTrash(db: SupabaseClient, personal: boolean, scope: Scope, thread: string) {
  const { data } = await documents(db, personal).select('id').match({ ...scope, thread, name: MARK }).limit(1).throwOnError();
  return !!data?.length;
}

export async function trashThread(db: SupabaseClient, personal: boolean, scope: Scope, thread: string) {
  // Satırın kimliği sohbetin kimliğidir: aynı anda iki kez silinirse ikinci işaret oluşmaz.
  const { error } = await documents(db, personal).insert({ ...scope, id: thread, thread, name: MARK, content: '-' });
  if (error && error.code !== '23505') throw error;
}

export async function restoreThread(db: SupabaseClient, personal: boolean, scope: Scope, thread: string) {
  await documents(db, personal).delete().match({ ...scope, thread, name: MARK }).throwOnError();
}
