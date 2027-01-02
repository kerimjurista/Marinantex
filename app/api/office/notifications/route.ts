import { TRASHED_TASK } from '@/lib/dashboard/task-trash';
import type { OfficeNotification } from '@/lib/office/notifications';
import { bureauCaseFilter, resolveInternalUserBureauScope } from '@/lib/dashboard/client-access';
import { siteNotifications } from '@/lib/site/notifications.server';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { createAdminClient } from '@/utils/supabase/admin';

const DAYS = 14;
const LIMIT = 30;

const short = (text: string) => (text.length > 120 ? `${text.slice(0, 117)}...` : text);

/** Bildirimler ayrı tutulmaz; kayıtlı mesaj, görev ve belgelerden okunur, bu yüzden sunucu değişince kaybolmaz. */
export async function GET() {
  const access = await requireInternalOfficeUser();
  if (!access.ok) {
    return Response.json({ error: access.message }, { status: access.status });
  }

  const admin = createAdminClient();
  const since = new Date(Date.now() - DAYS * 86400000).toISOString();
  const [scope, memberships] = await Promise.all([
    resolveInternalUserBureauScope(admin, access.userId),
    admin.from('office_thread_members').select('thread_id').eq('user_id', access.userId),
  ]);
  if (!scope || memberships.error) {
    return Response.json({ error: 'Bildirimler alınamadı.' }, { status: 500 });
  }

  const threadIds = memberships.data.map((row) => row.thread_id);
  const documentQuery = admin
    .from('case_documents')
    .select('id, file_name, case_id, created_at, uploaded_by, cases!inner(title, tags)')
    .gte('created_at', since)
    .is('deleted_at', null)
    .or(`uploaded_by.is.null,uploaded_by.neq.${access.userId}`);
  // Avukat sitesi tabloları henüz yoksa kalan bildirimler yine gelir.
  const siteNews = siteNotifications(admin, access.userId, since).catch(() => []);
  const [messages, tasks, documents, clientMessages] = await Promise.all([
    threadIds.length
      ? admin
          .from('office_messages')
          .select('id, thread_id, body, metadata, created_at, profiles!inner(full_name)')
          .in('thread_id', threadIds)
          .neq('sender_id', access.userId)
          .eq('is_deleted', false)
          .gte('created_at', since)
          .order('created_at', { ascending: false })
          .limit(LIMIT)
          .returns<{ id: string; thread_id: string; body: string; metadata: { origin?: string } | null; created_at: string; profiles: { full_name: string | null } }[]>()
      : { data: [], error: null },
    admin
      .from('office_tasks')
      .select('id, title, created_at')
      .eq('assigned_to', access.userId)
      .neq('created_by', access.userId)
      .not('title', 'like', TRASHED_TASK)
      .neq('status', 'done')
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(LIMIT),
    (access.role === 'lawyer'
      ? documentQuery.eq('cases.lawyer_id', access.userId)
      : documentQuery.or(bureauCaseFilter(scope), { referencedTable: 'cases' })
    )
      .order('created_at', { ascending: false })
      .limit(LIMIT)
      .returns<{ id: string; file_name: string; case_id: string; created_at: string; cases: { title: string; tags: string[] | null } }[]>(),
    admin
      .from('messages')
      .select('id, client_id, body, created_at, clients!inner(full_name)')
      .eq('metadata->>source', 'portal')
      .eq('metadata->>bureauId', scope.bureauId)
      .is('deleted_at', null)
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(LIMIT)
      .returns<{ id: string; client_id: string; body: string; created_at: string; clients: { full_name: string } }[]>(),
  ]);
  if (messages.error || tasks.error || documents.error || clientMessages.error) {
    return Response.json({ error: 'Bildirimler alınamadı.' }, { status: 500 });
  }

  const items: OfficeNotification[] = [
    ...(await siteNews),
    ...messages.data.map((row) => ({
      id: row.id,
      category: 'messages' as const,
      title: `${row.metadata?.origin === 'office_broadcast' ? 'Duyuru' : 'Mesaj'}: ${row.profiles.full_name ?? 'Ekip üyesi'}`,
      // Duyuru ve haber kayıtlarının ilk satırı yalnızca kaynağı belirten bir işarettir.
      detail: short(row.body.replace(/^\[[^\]\n]*\]\n/, '')),
      actionUrl: `/office?tab=team&threadId=${row.thread_id}`,
      createdAt: row.created_at,
    })),
    ...clientMessages.data.map((row) => ({
      id: row.id,
      category: 'messages' as const,
      title: `Müvekkil mesajı: ${row.clients.full_name}`,
      detail: short(row.body),
      actionUrl: `/dashboard/clients/${row.client_id}`,
      createdAt: row.created_at,
    })),
    ...tasks.data.map((row) => ({
      id: row.id,
      category: 'tasks' as const,
      title: 'Size görev verildi',
      detail: short(row.title),
      actionUrl: '/dashboard/tasks',
      createdAt: row.created_at,
    })),
    ...documents.data
      .filter((row) => !row.cases.tags?.includes('__lex_trash__'))
      .map((row) => ({
        id: row.id,
        category: 'documents' as const,
        title: `Yeni belge: ${row.cases.title}`,
        detail: row.file_name,
        actionUrl: `/dashboard/cases/${row.case_id}?sekme=belgeler`,
        createdAt: row.created_at,
      })),
  ];
  items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return Response.json({ userId: access.userId, items: items.slice(0, LIMIT) });
}
