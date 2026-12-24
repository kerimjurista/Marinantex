import type { SupabaseClient } from '@supabase/supabase-js';
import type { InternalOfficeRole } from '@/lib/office/team-access';
import { trashedEvents } from './calendar-trash';
import { resolveAccessibleClientIds, resolveInternalUserBureauScope } from './client-access';
import { purgeDocument, TRASH_COLUMNS, type TrashRow } from './document-trash';
import { trashedTasks } from './task-trash';
import { daysLeft, trashCutoff } from './trash-days';

export const CASE_TRASH_TAG = '__lex_trash__';
export const TRASH_KINDS = ['documents', 'cases', 'clients', 'tasks', 'events'] as const;
export type TrashKind = (typeof TRASH_KINDS)[number];

export type TrashItem = {
  id: string;
  name: string;
  detail: string;
  deletedAt: string;
  /** Yalnız belgelerde vardır; ötekiler süreyle silinmez. */
  daysLeft?: number;
  purging?: boolean;
  /** Belgenin dosyası. */
  caseId?: string;
  /** Dosyayı geri alırken eşzamanlı değişikliği yakalar. */
  updatedAt?: string;
};

type Actor = { userId: string; role: InternalOfficeRole };
type Outcome = 'ok' | 'missing' | 'failed' | 'locked' | 'shared';

/** Avukat kendi dosyalarını, asistan bürosundaki avukatların dosyalarını görür. */
async function lawyers(admin: SupabaseClient, { userId, role }: Actor): Promise<string[]> {
  if (role === 'lawyer') return [userId];
  return (await resolveInternalUserBureauScope(admin, userId))?.bureauProfileIds ?? [];
}

export async function listTrash(admin: SupabaseClient, actor: Actor, kind: TrashKind): Promise<TrashItem[]> {
  if (kind === 'clients') return trashedClients(admin, actor);
  if (kind === 'tasks') return (await trashedTasks(admin, actor.userId)).map(({ title, ...task }) => ({ ...task, name: title }));
  const owners = await lawyers(admin, actor);
  if (!owners.length) return [];
  if (kind === 'events') return trashedEvents(admin, owners, actor.role);

  if (kind === 'cases') {
    const { data, error } = await admin.from('cases')
      .select('id, title, case_code, file_no, client_display_name, updated_at')
      .in('lawyer_id', owners).contains('tags', [CASE_TRASH_TAG])
      .order('updated_at', { ascending: false }).limit(500);
    if (error) throw new Error('Çöp kutusu okunamadı.');
    return data.map((row) => ({
      id: row.id,
      name: row.title,
      detail: [row.case_code, row.file_no, row.client_display_name].filter(Boolean).join(' · '),
      // Çöp kutusundaki dosya düzenlenemez; son değişikliği çöpe taşınmasıdır.
      deletedAt: row.updated_at,
      updatedAt: row.updated_at,
    }));
  }

  const { data, error } = await admin.from('case_documents')
    .select(TRASH_COLUMNS + ', cases!inner(title, lawyer_id)')
    .in('cases.lawyer_id', owners).gt('deleted_at', trashCutoff())
    .order('deleted_at', { ascending: false }).limit(500);
  if (error) throw new Error('Çöp kutusu okunamadı.');
  return (data as unknown as Array<TrashRow & { cases: { title: string } }>)
    .filter((row) => !row.metadata?.pending)
    .map((row) => ({
      id: row.id,
      name: row.file_name,
      detail: row.cases.title,
      deletedAt: row.deleted_at,
      daysLeft: daysLeft(row.deleted_at),
      purging: row.metadata?.purging === true,
      caseId: row.case_id,
    }));
}

async function trashedClients(admin: SupabaseClient, { userId }: Actor): Promise<TrashItem[]> {
  const scope = await resolveInternalUserBureauScope(admin, userId);
  if (!scope) return [];
  const { data, error } = await admin.from('clients')
    .select('id, full_name, email, file_no, deleted_at')
    .not('deleted_at', 'is', null).order('deleted_at', { ascending: false }).limit(1000);
  if (error) throw new Error('Çöp kutusu okunamadı.');
  const allowed = await resolveAccessibleClientIds(admin, { clientIds: data.map((row) => row.id), ...scope, trashed: true });
  return data.filter((row) => allowed.has(row.id)).map((row) => ({
    id: row.id,
    name: row.full_name,
    detail: [row.email, row.file_no].filter(Boolean).join(' · '),
    deletedAt: row.deleted_at,
  }));
}

/** Müvekkili çöp kutusunda olan davetleri ayıklar. Müvekkil geri alınınca davet yeniden görünür. */
export async function withoutTrashedClients<T extends { id: string; invited_client_id?: string | null }>(admin: SupabaseClient, invites: T[]): Promise<T[]> {
  if (!invites.length) return invites;
  const linked = [...new Set(invites.flatMap((invite) => invite.invited_client_id ?? []))];
  const loose = invites.filter((invite) => !invite.invited_client_id).map((invite) => invite.id);
  const trashed = (column: string, ids: string[]) =>
    ids.length ? admin.from('clients').select('id, source_invite_id').in(column, ids).not('deleted_at', 'is', null) : { data: [], error: null };
  const results = await Promise.all([trashed('id', linked), trashed('source_invite_id', loose)]);
  if (results.some(({ error }) => error)) throw new Error('Davet listesi alınamadı.');
  const hidden = new Set(results.flatMap(({ data }) => (data ?? []).flatMap((row) => [row.id, row.source_invite_id])));
  // Boş alanlar birbirine eşit sayılmasın: bağlantısı olmayan davet yalnız kendi kimliğiyle aranır.
  return invites.filter((invite) => !hidden.has(invite.id) && !(invite.invited_client_id && hidden.has(invite.invited_client_id)));
}

async function ownsClient(admin: SupabaseClient, userId: string, clientId: string, trashed: boolean) {
  const scope = await resolveInternalUserBureauScope(admin, userId);
  if (!scope) return false;
  return (await resolveAccessibleClientIds(admin, { clientIds: [clientId], ...scope, trashed })).has(clientId);
}

/** Müvekkili çöp kutusuna taşır veya geri alır. Dosyalarıyla bağlantısı silinmez, geri alınınca yerine gelir. */
export async function moveClient(admin: SupabaseClient, userId: string, clientId: string, action: 'trash' | 'restore'): Promise<Outcome> {
  const restoring = action === 'restore';
  if (!(await ownsClient(admin, userId, clientId, restoring))) return 'missing';
  const change = admin.from('clients').update({ deleted_at: restoring ? null : new Date().toISOString() }).eq('id', clientId);
  const { data, error } = await (restoring ? change.not('deleted_at', 'is', null) : change.is('deleted_at', null)).select('id').maybeSingle();
  return error ? 'failed' : data ? 'ok' : 'missing';
}

/** Çöp kutusundaki müvekkili davetleri ve dosya bağlantılarıyla veritabanından siler. Dosyalara dokunmaz. */
export async function purgeClient(admin: SupabaseClient, userId: string, clientId: string): Promise<Outcome> {
  if (!(await ownsClient(admin, userId, clientId, true))) return 'missing';
  const links = await admin.from('case_clients').select('case_id').eq('client_id', clientId).is('deleted_at', null);
  if (links.error) return 'failed';
  if (links.data.length) {
    const others = await admin.from('cases').select('id').in('id', links.data.map((row) => row.case_id)).neq('lawyer_id', userId).limit(1);
    if (others.error) return 'failed';
    // Ortak müvekkilin kaydını, dosyası olan başka bir avukatın haberi olmadan yok etmez.
    if (others.data.length) return 'shared';
  }
  // Davet kaydında da müvekkilin adı, e-postası ve telefonu durur.
  const source = await admin.from('clients').select('source_invite_id').eq('id', clientId).maybeSingle();
  if (source.error) return 'failed';
  const invites = await admin.from('user_invites').delete().eq('invited_client_id', clientId);
  if (invites.error) return 'failed';
  if (source.data?.source_invite_id) {
    const first = await admin.from('user_invites').delete().eq('id', source.data.source_invite_id);
    if (first.error) return 'failed';
  }
  const { data, error } = await admin.from('clients').delete().eq('id', clientId).not('deleted_at', 'is', null).select('id').maybeSingle();
  return error ? 'failed' : data ? 'ok' : 'missing';
}

/**
 * Çöp kutusundaki dosyayı belgeleri, görevleri, notları ve duruşmalarıyla kalıcı olarak siler.
 * Önce depodaki belgeler gider; biri silinemezse dosya çöp kutusunda kalır ve işlem yeniden denenebilir.
 */
export async function purgeCase(admin: SupabaseClient, userId: string, caseId: string): Promise<Outcome> {
  const trashed = () => admin.from('cases').select('id').eq('id', caseId).eq('lawyer_id', userId).contains('tags', [CASE_TRASH_TAG]).maybeSingle();
  const found = await trashed();
  if (found.error) return 'failed';
  if (!found.data) return 'missing';

  // Veritabanı bu kayıtların silinmesini yasaklar. Belgelere dokunmadan önce bakılır.
  const ledger = await admin.from('case_ledgers').select('case_id').eq('case_id', caseId).limit(1);
  if (ledger.error && !['42P01', 'PGRST205'].includes(ledger.error.code)) return 'failed';
  if (ledger.data?.length) return 'locked';

  const now = new Date().toISOString();
  const hidden = await admin.from('case_documents').update({ deleted_at: now }).eq('case_id', caseId).is('deleted_at', null);
  if (hidden.error) return 'failed';
  const documents = await admin.from('case_documents').select(TRASH_COLUMNS).eq('case_id', caseId).limit(500);
  if (documents.error) return 'failed';
  for (const row of documents.data as TrashRow[]) if (!(await purgeDocument(admin, row, userId))) return 'failed';
  const left = await admin.from('case_documents').select('id').eq('case_id', caseId).limit(1);
  if (left.error || left.data.length) return 'failed';

  // Görevler dosyayla birlikte silinmez, dosyasız kalırdı.
  const tasks = await admin.from('office_tasks').delete().eq('case_id', caseId);
  if (tasks.error) return 'failed';
  // Not, duruşma, zaman çizelgesi ve müvekkil bağlantıları veritabanında dosyaya bağlıdır, birlikte silinir.
  const { data, error } = await admin.from('cases').delete()
    .eq('id', caseId).eq('lawyer_id', userId).contains('tags', [CASE_TRASH_TAG]).select('id').maybeSingle();
  return error || !data ? 'failed' : 'ok';
}
