import { z } from 'zod';
import { canAccessCase } from '@/lib/dashboard/access';
import { logDashboardAudit } from '@/lib/dashboard/audit';
import { daysLeft, purgeDocument, TRASH_COLUMNS, trashCutoff, type TrashRow } from '@/lib/dashboard/document-trash';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { createAdminClient } from '@/utils/supabase/admin';

export const maxDuration = 60;

const listSchema = z.object({ caseId: z.string().uuid() });
const restoreSchema = listSchema.extend({ documentId: z.string().uuid() });
const purgeSchema = listSchema.extend({ documentIds: z.array(z.string().uuid()).min(1).max(50) });

const reply = (data: object, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });

type Admin = ReturnType<typeof createAdminClient>;

/** Oturumu, dosya erişimini ve (değişiklikte) avukat yetkisini denetler. */
async function open<T extends { caseId: string }>(schema: z.ZodType<T>, input: unknown, lawyerOnly: boolean) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) return { denied: reply({ error: access.message }, access.status) };
  if (lawyerOnly && access.role !== 'lawyer') {
    return { denied: reply({ error: 'Bu işlem için avukat yetkisi gerekir.' }, 403) };
  }
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { denied: reply({ error: 'Geçersiz çöp kutusu isteği.' }, 400) };
  const admin = createAdminClient();
  if (!(await canAccessCase(admin, { caseId: parsed.data.caseId, userId: access.userId, role: access.role }))) {
    return { denied: reply({ error: 'Bu dosyadaki belgelere erişim yetkiniz yok.' }, 403) };
  }
  return { access, admin, input: parsed.data };
}

/** Çöp kutusundaki belgeler. Yarım kalan yüklemeler ve süresi dolanlar gösterilmez. */
async function trashed(admin: Admin, caseId: string) {
  const { data, error } = await admin.from('case_documents').select(TRASH_COLUMNS)
    .eq('case_id', caseId).gt('deleted_at', trashCutoff())
    .order('deleted_at', { ascending: false });
  if (error) return null;
  return (data as TrashRow[]).filter((row) => !row.metadata?.pending);
}

export async function GET(request: Request) {
  const context = await open(listSchema, { caseId: new URL(request.url).searchParams.get('caseId') }, false);
  if (context.denied) return context.denied;
  const rows = await trashed(context.admin, context.input.caseId);
  if (!rows) return reply({ error: 'Çöp kutusu açılamadı.' }, 500);
  return reply({
    canManage: context.access.role === 'lawyer',
    items: rows.map((row) => ({
      id: row.id,
      fileName: row.file_name,
      fileSize: Number(row.file_size),
      deletedAt: row.deleted_at,
      daysLeft: daysLeft(row.deleted_at),
      purging: row.metadata?.purging === true,
    })),
  });
}

/** Belgeyi geri alır. */
export async function POST(request: Request) {
  const context = await open(restoreSchema, await request.json().catch(() => null), true);
  if (context.denied) return context.denied;
  const { access, admin, input } = context;
  const rows = await trashed(admin, input.caseId);
  if (!rows) return reply({ error: 'Belge geri alınamadı.' }, 500);
  const row = rows.find((item) => item.id === input.documentId);
  if (!row) return reply({ error: 'Belge çöp kutusunda bulunamadı. Süresi dolmuş veya geri alınmış olabilir.' }, 404);

  const restored = await admin.from('case_documents').update({ deleted_at: null })
    .eq('id', row.id).eq('case_id', row.case_id).eq('deleted_at', row.deleted_at)
    .is('metadata->>purging', null)
    .select('id').maybeSingle();
  if (restored.error) return reply({ error: 'Belge geri alınamadı.' }, 500);
  if (!restored.data) return reply({ error: 'Bu belge kalıcı olarak siliniyor, geri alınamaz.' }, 409);

  await admin.from('case_timeline_events').insert({
    case_id: row.case_id,
    event_type: 'user_action',
    title: 'Belge çöp kutusundan geri alındı',
    description: row.file_name,
    metadata: { documentId: row.id },
    created_by: access.userId,
  });
  await logDashboardAudit(admin, {
    actorUserId: access.userId,
    action: 'case_document_restored',
    entityType: 'case_document',
    entityId: row.id,
    metadata: { caseId: row.case_id },
  });
  return reply({ success: true });
}

/** Seçilen belgeleri kalıcı olarak siler. */
export async function DELETE(request: Request) {
  const context = await open(purgeSchema, await request.json().catch(() => null), true);
  if (context.denied) return context.denied;
  const { access, admin, input } = context;
  const rows = await trashed(admin, input.caseId);
  if (!rows) return reply({ error: 'Belgeler silinemedi.' }, 500);

  const wanted = new Set(input.documentIds);
  const selected = rows.filter((row) => wanted.has(row.id));
  if (!selected.length) return reply({ error: 'Belge çöp kutusunda bulunamadı.' }, 404);
  let deleted = 0;
  for (const row of selected) {
    if (!(await purgeDocument(admin, row, access.userId))) continue;
    deleted++;
    await logDashboardAudit(admin, {
      actorUserId: access.userId,
      action: 'case_document_purged',
      entityType: 'case_document',
      entityId: row.id,
      metadata: { caseId: row.case_id },
    });
  }
  const failed = selected.length - deleted;
  if (!failed) return reply({ deleted, failed });
  return reply({ deleted, failed, error: 'Bazı belgeler şu anda silinemedi. Biraz sonra yeniden deneyin.' }, 503);
}
