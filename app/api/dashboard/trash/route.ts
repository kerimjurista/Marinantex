import { z } from 'zod';
import { logDashboardAudit } from '@/lib/dashboard/audit';
import { listTrash, moveClient, purgeCase, purgeClient, TRASH_KINDS } from '@/lib/dashboard/record-trash';
import { purgeEvent, restoreEvent } from '@/lib/dashboard/calendar-trash';
import { purgeTask, restoreTask } from '@/lib/dashboard/task-trash';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { createAdminClient } from '@/utils/supabase/admin';

export const maxDuration = 60;

const moveSchema = z.union([
  z.object({ kind: z.literal('clients'), id: z.string().uuid(), action: z.enum(['trash', 'restore']) }),
  z.object({ kind: z.enum(['tasks', 'events']), id: z.string().uuid(), action: z.literal('restore') }),
]);
const purgeSchema = z.object({ kind: z.enum(['cases', 'clients', 'tasks', 'events']), id: z.string().uuid() });
const ENTITIES = { cases: 'case', clients: 'client', tasks: 'office_task', events: 'case_timeline_event' } as const;

const reply = (data: object, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });

const PROBLEMS = {
  missing: ['Kayıt bulunamadı. Listeyi yenileyin.', 404],
  failed: ['İşlem tamamlanamadı. Biraz sonra yeniden deneyin.', 503],
  locked: ['Bu dosyada silinmesine izin verilmeyen işlem kayıtları var. Dosya çöp kutusunda kalır.', 409],
  shared: ['Bu müvekkil başka bir avukatın dosyasına da bağlı, kalıcı silinemez.', 409],
} as const;

const LAWYER_ONLY = () => reply({ error: 'Bu işlem için avukat yetkisi gerekir.' }, 403);

export async function GET(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) return reply({ error: access.message }, access.status);
  const kind = z.enum(TRASH_KINDS).safeParse(new URL(request.url).searchParams.get('kind'));
  if (!kind.success) return reply({ error: 'Geçersiz çöp kutusu isteği.' }, 400);
  try {
    // Herkes kendi görevini yönetir. Asistan takvim kaydını silebildiği gibi geri de alabilir, kalıcı silemez.
    const canPurge = access.role === 'lawyer' || kind.data === 'tasks';
    return reply({ canPurge, canRestore: canPurge || kind.data === 'events', items: await listTrash(createAdminClient(), access, kind.data) });
  } catch {
    return reply({ error: 'Çöp kutusu açılamadı.' }, 500);
  }
}

/** Müvekkili çöp kutusuna taşır; müvekkili, görevi veya takvim kaydını geri alır. Dosyanınki dosya ayrıntısı ucundadır. */
export async function POST(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) return reply({ error: access.message }, access.status);
  const parsed = moveSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ error: 'Geçersiz çöp kutusu isteği.' }, 400);
  const { kind, id, action } = parsed.data;
  if (kind === 'clients' && access.role !== 'lawyer') return LAWYER_ONLY();
  const admin = createAdminClient();
  const task = kind === 'tasks' ? await restoreTask(admin, access.userId, id) : null;
  const outcome = task ? task.outcome : kind === 'events' ? await restoreEvent(admin, access, id) : await moveClient(admin, access.userId, id, action);
  if (outcome !== 'ok') return reply({ error: PROBLEMS[outcome][0] }, PROBLEMS[outcome][1]);
  await logDashboardAudit(admin, {
    actorUserId: access.userId, action: `${ENTITIES[kind]}_${action === 'trash' ? 'trashed' : 'restored'}`, entityType: ENTITIES[kind], entityId: id,
  });
  return reply({ success: true, warning: task?.warning });
}

/** Çöp kutusundaki kaydı kalıcı olarak siler. */
export async function DELETE(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) return reply({ error: access.message }, access.status);
  const parsed = purgeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ error: 'Geçersiz çöp kutusu isteği.' }, 400);
  const { kind, id } = parsed.data;
  if (kind !== 'tasks' && access.role !== 'lawyer') return LAWYER_ONLY();
  const admin = createAdminClient();
  const outcome = kind === 'events'
    ? await purgeEvent(admin, access, id)
    : await { cases: purgeCase, clients: purgeClient, tasks: purgeTask }[kind](admin, access.userId, id);
  if (outcome !== 'ok') return reply({ error: PROBLEMS[outcome][0] }, PROBLEMS[outcome][1]);
  await logDashboardAudit(admin, {
    actorUserId: access.userId, action: `${ENTITIES[kind]}_purged`, entityType: ENTITIES[kind], entityId: id,
  });
  return reply({ success: true });
}
