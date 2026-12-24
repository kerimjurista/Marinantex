import { z } from 'zod';
import { logDashboardAudit } from '@/lib/dashboard/audit';
import { listTrash, moveClient, purgeCase, purgeClient, TRASH_KINDS } from '@/lib/dashboard/record-trash';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { createAdminClient } from '@/utils/supabase/admin';

export const maxDuration = 60;

const moveSchema = z.object({ kind: z.literal('clients'), id: z.string().uuid(), action: z.enum(['trash', 'restore']) });
const purgeSchema = z.object({ kind: z.enum(['cases', 'clients']), id: z.string().uuid() });

const reply = (data: object, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });

const PROBLEMS = {
  missing: ['Kayıt bulunamadı. Listeyi yenileyin.', 404],
  failed: ['İşlem tamamlanamadı. Biraz sonra yeniden deneyin.', 503],
  locked: ['Bu dosyada silinmesine izin verilmeyen işlem kayıtları var. Dosya çöp kutusunda kalır.', 409],
  shared: ['Bu müvekkil başka bir avukatın dosyasına da bağlı, kalıcı silinemez.', 409],
} as const;

async function lawyer() {
  const access = await requireInternalOfficeUser();
  if (!access.ok) return { denied: reply({ error: access.message }, access.status) };
  if (access.role !== 'lawyer') return { denied: reply({ error: 'Bu işlem için avukat yetkisi gerekir.' }, 403) };
  return { access };
}

export async function GET(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) return reply({ error: access.message }, access.status);
  const kind = z.enum(TRASH_KINDS).safeParse(new URL(request.url).searchParams.get('kind'));
  if (!kind.success) return reply({ error: 'Geçersiz çöp kutusu isteği.' }, 400);
  try {
    return reply({ canManage: access.role === 'lawyer', items: await listTrash(createAdminClient(), access, kind.data) });
  } catch {
    return reply({ error: 'Çöp kutusu açılamadı.' }, 500);
  }
}

/** Müvekkili çöp kutusuna taşır veya geri alır. Dosyanınki dosya ayrıntısı ucundadır. */
export async function POST(request: Request) {
  const { access, denied } = await lawyer();
  if (denied) return denied;
  const parsed = moveSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ error: 'Geçersiz çöp kutusu isteği.' }, 400);
  const admin = createAdminClient();
  const { id, action } = parsed.data;
  const outcome = await moveClient(admin, access.userId, id, action);
  if (outcome !== 'ok') return reply({ error: PROBLEMS[outcome][0] }, PROBLEMS[outcome][1]);
  await logDashboardAudit(admin, {
    actorUserId: access.userId, action: action === 'trash' ? 'client_trashed' : 'client_restored', entityType: 'client', entityId: id,
  });
  return reply({ success: true });
}

/** Çöp kutusundaki dosyayı veya müvekkili kalıcı olarak siler. */
export async function DELETE(request: Request) {
  const { access, denied } = await lawyer();
  if (denied) return denied;
  const parsed = purgeSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({ error: 'Geçersiz çöp kutusu isteği.' }, 400);
  const admin = createAdminClient();
  const { kind, id } = parsed.data;
  const outcome = await (kind === 'cases' ? purgeCase : purgeClient)(admin, access.userId, id);
  if (outcome !== 'ok') return reply({ error: PROBLEMS[outcome][0] }, PROBLEMS[outcome][1]);
  await logDashboardAudit(admin, {
    actorUserId: access.userId, action: kind === 'cases' ? 'case_purged' : 'client_purged', entityType: kind === 'cases' ? 'case' : 'client', entityId: id,
  });
  return reply({ success: true });
}
