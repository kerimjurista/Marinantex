import { z } from 'zod';
import { logDashboardAudit } from '@/lib/dashboard/audit';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { createAdminClient } from '@/utils/supabase/admin';
import { bureauCaseFilter, canAccessClient, resolveInternalUserBureauScope } from '@/lib/dashboard/client-access';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) {
    return Response.json({ error: access.message }, { status: access.status });
  }

  const { id: clientId } = await context.params;
  const admin = createAdminClient();
  const allowed = await canAccessClient(admin, {
    clientId,
    userId: access.userId,
  });

  if (!allowed) {
    return Response.json({ error: 'Bu müvekkili görüntüleme yetkiniz yok.' }, { status: 403 });
  }

  const clientResult = await admin
    .from('clients')
    .select('id, full_name, email, phone, tc_identity, party_type, file_no, public_ref_code, status, profile_id, created_at, updated_at')
    .eq('id', clientId)
    .is('deleted_at', null)
    .maybeSingle();

  if (clientResult.error || !clientResult.data) {
    return Response.json({ error: 'Müvekkil bulunamadı.' }, { status: 404 });
  }

  const caseLinksResult = await admin
    .from('case_clients')
    .select('case_id')
    .eq('client_id', clientId)
    .is('deleted_at', null);

  if (caseLinksResult.error) {
    return Response.json({ error: 'Müvekkil dosya bağlantıları alınamadı.' }, { status: 500 });
  }

  const caseIds = [...new Set((caseLinksResult.data ?? []).map((item) => item.case_id))];
  // Aynı müvekkil başka bir büronun dosyasına da bağlı olabilir; o dosyalar burada görünmez.
  const scope = caseIds.length ? await resolveInternalUserBureauScope(admin, access.userId) : null;
  const linkedCasesResult = scope
    ? await admin
        .from('cases')
        .select('id, title, status, file_no, updated_at, tags')
        .in('id', caseIds)
        .or(bureauCaseFilter(scope))
        .order('updated_at', { ascending: false })
    : { data: [], error: null };

  if (linkedCasesResult.error) {
    return Response.json({ error: 'Bağlı dosyalar alınamadı.' }, { status: 500 });
  }

  return Response.json({
    canDelete: access.role === 'lawyer',
    emailAvailable: Boolean(process.env.CLIENT_EMAIL_WEBHOOK_URL?.trim()),
    client: {
      id: clientResult.data.id,
      fullName: clientResult.data.full_name,
      email: clientResult.data.email,
      phone: clientResult.data.phone,
      tcIdentity: clientResult.data.tc_identity,
      partyType: clientResult.data.party_type,
      fileNo: clientResult.data.file_no,
      publicRefCode: clientResult.data.public_ref_code,
      status: clientResult.data.status,
      profileId: clientResult.data.profile_id,
      createdAt: clientResult.data.created_at,
      updatedAt: clientResult.data.updated_at,
    },
    linkedCases: (linkedCasesResult.data ?? []).filter((item) => !item.tags?.includes('__lex_trash__')).map((item) => ({
      id: item.id,
      title: item.title,
      status: item.status,
      fileNo: item.file_no,
      updatedAt: item.updated_at,
    })),
  });
}

const updateClientSchema = z.object({
  fullName: z.string().trim().min(3).max(120),
  email: z.union([z.literal(''), z.string().trim().email().max(254)]),
  phone: z.string().trim().max(40),
  partyType: z.enum(['', 'plaintiff', 'defendant', 'consultant']),
  fileNo: z.string().trim().max(64),
  /** Formun açıldığı andaki sürüm; arada başkası değiştirdiyse üzerine yazılmaz. */
  updatedAt: z.string().min(1),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) {
    return Response.json({ error: access.message }, { status: access.status });
  }

  const parsed = updateClientSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: 'Bilgileri kontrol edin. Ad en az 3 karakter, e-posta geçerli bir adres olmalı.' }, { status: 400 });
  }

  const { id: clientId } = await context.params;
  const admin = createAdminClient();
  if (!(await canAccessClient(admin, { clientId, userId: access.userId }))) {
    return Response.json({ error: 'Bu müvekkili düzenleme yetkiniz yok.' }, { status: 403 });
  }

  const current = await admin
    .from('clients')
    .select('id, email, profile_id')
    .eq('id', clientId)
    .is('deleted_at', null)
    .maybeSingle();
  if (current.error || !current.data) {
    return Response.json({ error: 'Müvekkil bulunamadı.' }, { status: 404 });
  }

  const input = parsed.data;
  const email = input.email.toLowerCase() || null;
  const emailChanged = email !== (current.data.email?.toLowerCase() ?? null);

  if (emailChanged && current.data.profile_id) {
    return Response.json({ error: 'Müvekkil portala bu e-posta ile giriyor. Adresi buradan değiştiremezsiniz.' }, { status: 409 });
  }

  // Bekleyen davet e-posta adresine bağlıdır; adres değişince davet de yeni adrese geçer.
  let pendingInviteIds: string[] = [];
  if (emailChanged) {
    const invites = await admin
      .from('user_invites')
      .select('id')
      .eq('invited_client_id', clientId)
      .eq('target_role', 'client')
      .is('accepted_at', null);
    if (invites.error) {
      return Response.json({ error: 'Müvekkil bilgileri kaydedilemedi.' }, { status: 500 });
    }
    pendingInviteIds = (invites.data ?? []).map((invite) => invite.id);
    if (pendingInviteIds.length > 0 && !email) {
      return Response.json({ error: 'Bekleyen portal daveti olduğu için e-posta boş bırakılamaz.' }, { status: 400 });
    }
  }

  const updatedAt = new Date().toISOString();
  const saved = await admin
    .from('clients')
    .update({
      full_name: input.fullName,
      email: emailChanged ? email : current.data.email,
      phone: input.phone || null,
      party_type: input.partyType || null,
      file_no: input.fileNo || null,
      updated_at: updatedAt,
    })
    .eq('id', clientId)
    .eq('updated_at', input.updatedAt)
    .is('deleted_at', null)
    .select('id')
    .maybeSingle();

  if (saved.error) {
    return saved.error.code === '23505'
      ? Response.json({ error: 'Bu e-posta başka bir müvekkilde kayıtlı.' }, { status: 409 })
      : Response.json({ error: 'Müvekkil bilgileri kaydedilemedi.' }, { status: 500 });
  }
  if (!saved.data) {
    return Response.json({ error: 'Kayıt bu sırada değişti. Sayfayı yenileyip yeniden deneyin.' }, { status: 409 });
  }

  if (pendingInviteIds.length > 0 && email) {
    const moved = await admin.from('user_invites').update({ email }).in('id', pendingInviteIds);
    if (moved.error) {
      // Davet eski adreste kaldıysa müvekkil kaydı da eski adresine döner; ikisi ayrışmaz.
      await admin.from('clients').update({ email: current.data.email }).eq('id', clientId);
      return moved.error.code === '23505'
        ? Response.json({ error: 'Bu e-posta için bekleyen başka bir davet var. E-posta değiştirilmedi.' }, { status: 409 })
        : Response.json({ error: 'E-posta değiştirilemedi. Diğer bilgiler kaydedildi.' }, { status: 500 });
    }
  }

  await logDashboardAudit(admin, {
    action: 'client_updated',
    entityType: 'client',
    entityId: clientId,
    actorUserId: access.userId,
    metadata: { emailChanged },
  });

  return Response.json({ ok: true });
}
