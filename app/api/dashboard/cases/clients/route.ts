import { z } from 'zod';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { createAdminClient } from '@/utils/supabase/admin';
import { canAccessCase } from '@/lib/dashboard/access';
import { resolveAccessibleClientIds, resolveInternalUserBureauScope } from '@/lib/dashboard/client-access';
import { logDashboardAudit } from '@/lib/dashboard/audit';

const linkSchema = z.object({
  caseId: z.string().uuid(),
  clientIds: z.array(z.string().uuid()).min(1).max(20),
  relationNote: z.string().trim().max(240).optional(),
});

const unlinkSchema = z.object({
  caseId: z.string().uuid(),
  clientId: z.string().uuid(),
});

export async function POST(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) {
    return Response.json({ error: access.message }, { status: access.status });
  }

  const parsed = linkSchema.safeParse(await request.json());
  if (!parsed.success) {
    return Response.json({ error: 'Geçersiz ilişki verisi.' }, { status: 400 });
  }

  const payload = parsed.data;
  const admin = createAdminClient();

  const allowed = await canAccessCase(admin, {
    caseId: payload.caseId,
    userId: access.userId,
    role: access.role,
  });

  if (!allowed) {
    return Response.json({ error: 'Bu dosyada müvekkil eşleme yetkiniz yok.' }, { status: 403 });
  }

  const clientIds = [...new Set(payload.clientIds)];
  const scope = await resolveInternalUserBureauScope(admin, access.userId);
  const accessibleIds = scope ? await resolveAccessibleClientIds(admin, { clientIds, ...scope }) : new Set<string>();

  if (accessibleIds.size !== clientIds.length) {
    return Response.json({ error: 'Seçilen müvekkillerden bazıları bulunamadı.' }, { status: 400 });
  }

  const insertRows = clientIds.map((clientId) => ({
    case_id: payload.caseId,
    client_id: clientId,
    relation_note: payload.relationNote ?? null,
    created_by: access.userId,
    deleted_at: null,
  }));

  const upsertResult = await admin.from('case_clients').upsert(insertRows, {
    onConflict: 'case_id,client_id',
    ignoreDuplicates: false,
  });

  if (upsertResult.error) {
    return Response.json({ error: 'Müvekkil eşleşmesi kaydedilemedi.' }, { status: 500 });
  }

  await admin.from('case_timeline_events').insert({
    case_id: payload.caseId,
    event_type: 'user_action',
    title: 'Müvekkil eşleştirmesi güncellendi',
    description: `${clientIds.length} müvekkil dosyaya bağlandı.`,
    metadata: {
      clientIds,
      relationNote: payload.relationNote ?? null,
    },
    created_by: access.userId,
  });

  await logDashboardAudit(admin, {
    actorUserId: access.userId,
    action: 'case_client_linked',
    entityType: 'case',
    entityId: payload.caseId,
    metadata: {
      clientIds,
    },
  });

  return Response.json({ linkedCount: clientIds.length });
}

export async function DELETE(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) {
    return Response.json({ error: access.message }, { status: access.status });
  }

  const parsed = unlinkSchema.safeParse(await request.json());
  if (!parsed.success) {
    return Response.json({ error: 'Geçersiz ilişki kaldırma verisi.' }, { status: 400 });
  }

  const payload = parsed.data;
  const admin = createAdminClient();

  const allowed = await canAccessCase(admin, {
    caseId: payload.caseId,
    userId: access.userId,
    role: access.role,
  });

  if (!allowed) {
    return Response.json({ error: 'Bu dosyada müvekkil eşleme yetkiniz yok.' }, { status: 403 });
  }

  const updateResult = await admin
    .from('case_clients')
    .update({ deleted_at: new Date().toISOString() })
    .eq('case_id', payload.caseId)
    .eq('client_id', payload.clientId)
    .is('deleted_at', null);

  if (updateResult.error) {
    return Response.json({ error: 'Müvekkil eşleşmesi kaldırılamadı.' }, { status: 500 });
  }

  // Dosyadaki doğrudan hesap bağı da kalkmazsa müvekkil dosyayı portalda görmeye devam eder.
  const client = await admin.from('clients').select('profile_id').eq('id', payload.clientId).maybeSingle();
  const detached = client.error || !client.data?.profile_id
    ? client
    : await admin.from('cases').update({ client_id: null }).eq('id', payload.caseId).eq('client_id', client.data.profile_id);
  if (detached.error) {
    return Response.json({ error: 'Müvekkilin portal erişimi kaldırılamadı. Tekrar deneyin.' }, { status: 500 });
  }

  await admin.from('case_timeline_events').insert({
    case_id: payload.caseId,
    event_type: 'user_action',
    title: 'Müvekkil eşleşmesi kaldırıldı',
    description: 'Dosya ile müvekkil bağlantısı kaldırıldı.',
    metadata: {
      clientId: payload.clientId,
    },
    created_by: access.userId,
  });

  await logDashboardAudit(admin, {
    actorUserId: access.userId,
    action: 'case_client_unlinked',
    entityType: 'case',
    entityId: payload.caseId,
    metadata: {
      clientId: payload.clientId,
    },
  });

  return Response.json({ success: true });
}

