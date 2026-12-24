import { HIDDEN_FROM_CLIENT, isSentByOther } from '@/lib/portal/document-visibility';
import { detectHearingScheduledAt, isHearingLike } from '@/lib/portal/hearing-calendar';
import { isTimelineEventForClient } from '@/lib/portal/timeline-visibility';
import type { PortalCase, PortalClientContext } from '@/lib/portal/access';
import { createAdminClient } from '@/utils/supabase/admin';
import { formatDateTimeTR, todayKey } from '@/lib/date';

// Buradaki sorgular satır kurallarını atlar: yalnızca `listPortalCases` sonucundaki dosyalarla çağrılır.

interface EventRow {
  id: string;
  case_id: string;
  event_type: string;
  title: string;
  description: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

async function clientEvents(caseIds: string[]): Promise<EventRow[]> {
  if (caseIds.length === 0) return [];
  const result = await createAdminClient()
    .from('case_timeline_events')
    .select('id, case_id, event_type, title, description, metadata, created_at')
    .in('case_id', caseIds)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(600)
    .returns<EventRow[]>();
  if (result.error) throw new Error('Dosya kayıtları alınamadı.');
  return result.data.filter(isTimelineEventForClient);
}

/** Bugün ve sonrasındaki duruşmalar; ertelenen veya tamamlanan kayıtlar gösterilmez. */
export async function loadHearings(cases: PortalCase[], now = new Date()) {
  const titles = new Map(cases.map((item) => [item.id, item.title]));
  return (await clientEvents([...titles.keys()]))
    .flatMap((item) => {
      const scheduledAt = detectHearingScheduledAt(item.metadata);
      if (!scheduledAt || todayKey(scheduledAt) < todayKey(now)) return [];
      if (!isHearingLike({ eventType: item.event_type, title: item.title, metadata: item.metadata })) return [];
      if (['postponed', 'completed'].includes(String(item.metadata?.workflowStatus))) return [];
      const place = item.metadata?.courtName ?? item.metadata?.location;
      return {
        id: item.id,
        caseId: item.case_id,
        caseTitle: titles.get(item.case_id) ?? 'Dosya',
        title: item.title,
        scheduledAt,
        location: typeof place === 'string' && place ? place : null,
      };
    })
    .sort((left, right) => left.scheduledAt.localeCompare(right.scheduledAt));
}
export type PortalHearing = Awaited<ReturnType<typeof loadHearings>>[number];

export async function loadDocuments(caseId: string, userId: string) {
  const result = await createAdminClient()
    .from('case_documents')
    .select('id, file_name, file_size, created_at, uploaded_by, metadata')
    .eq('case_id', caseId)
    .is('deleted_at', null)
    .not('metadata', 'cs', HIDDEN_FROM_CLIENT)
    .order('created_at', { ascending: false })
    .limit(500);
  if (result.error) throw new Error('Belgeler alınamadı.');
  return result.data.filter((item) => !isSentByOther(item, userId)).map((item) => ({
    id: item.id as string,
    fileName: item.file_name as string,
    fileSize: Number(item.file_size),
    createdAt: item.created_at as string,
  }));
}

/** Dosyadaki gelişmeler; belge kayıtları yalnızca müvekkile açık ve silinmemiş belgeler için görünür. */
export async function loadTimeline(caseId: string, visibleDocumentIds: string[]) {
  const visible = new Set(visibleDocumentIds);
  const [events, updates] = await Promise.all([
    clientEvents([caseId]),
    createAdminClient()
      .from('case_updates')
      .select('id, message, date')
      .eq('case_id', caseId)
      .eq('is_public_to_client', true)
      .order('date', { ascending: false })
      .limit(200),
  ]);
  if (updates.error) throw new Error('Dosya güncellemeleri alınamadı.');
  return [
    ...events
      .filter((item) => !item.metadata?.documentId || visible.has(String(item.metadata.documentId)))
      .map((item) => {
        const scheduledAt = detectHearingScheduledAt(item.metadata);
        const description = [scheduledAt && `Tarih: ${formatDateTimeTR(scheduledAt)}`, item.description].filter(Boolean).join('\n');
        return { id: item.id, title: item.metadata?.fromClient ? 'Belge büronuza gönderildi' : item.title, description, at: item.created_at };
      }),
    ...updates.data.map((item) => ({
      id: item.id as string,
      title: 'Büronuzdan not',
      description: item.message as string,
      at: item.date as string,
    })),
  ].sort((left, right) => Date.parse(right.at) - Date.parse(left.at));
}

export async function loadMessages(context: PortalClientContext, cases: PortalCase[]) {
  const result = await createAdminClient()
    .from('messages')
    .select('id, body, case_id, sender_user_id, created_at')
    .eq('client_id', context.clientId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(200);
  if (result.error) throw new Error('Mesajlar alınamadı.');
  const titles = new Map(cases.map((item) => [item.id, item.title]));
  return result.data.reverse().map((item) => ({
    id: item.id as string,
    body: item.body as string,
    caseTitle: titles.get(item.case_id as string) ?? null,
    own: item.sender_user_id === context.userId,
    createdAt: item.created_at as string,
  }));
}
