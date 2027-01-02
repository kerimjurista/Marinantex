import { z } from 'zod';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { createAdminClient } from '@/utils/supabase/admin';
import { canAccessCase } from '@/lib/dashboard/access';
import { petitionDetailsSchema } from '@/lib/dashboard/petition-details';
import { loadPetitionDetails, savePetitionDetails } from '@/lib/dashboard/petition-details.server';
import { readPersonalization } from '@/lib/personalization/settings';

const detailQuerySchema = z.object({
  caseId: z.string().uuid(),
});

export async function GET(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) {
    return Response.json({ error: access.message }, { status: access.status });
  }

  const parsed = detailQuerySchema.safeParse({
    caseId: new URL(request.url).searchParams.get('caseId'),
  });

  if (!parsed.success) {
    return Response.json({ error: 'Dosya bulunamadı. Bağlantı eksik veya hatalı olabilir.' }, { status: 400 });
  }

  const caseId = parsed.data.caseId;
  const admin = createAdminClient();

  const allowed = await canAccessCase(admin, {
    caseId,
    userId: access.userId,
    role: access.role,
  });

  if (!allowed) {
    return Response.json({ error: 'Bu dosyayı görüntüleme yetkiniz yok.' }, { status: 403 });
  }

  const caseResult = await admin
    .from('cases')
    .select(
      'id, lawyer_id, client_display_name, title, status, file_no, case_code, tags, overview_notes, overview_notes_updated_at, updated_at, created_at',
    )
    .eq('id', caseId)
    .maybeSingle();

  if (caseResult.error || !caseResult.data) {
    return Response.json({ error: 'Dosya bulunamadı.' }, { status: 404 });
  }

  const [lawyer, petitionDetails, lawyerSettings, notes] = await Promise.all([
    admin.from('profiles').select('full_name').eq('id', caseResult.data.lawyer_id).maybeSingle(),
    loadPetitionDetails(admin, caseId),
    admin.from('user_personalization').select('settings').eq('owner', caseResult.data.lawyer_id).maybeSingle(),
    admin
      .from('case_updates')
      .select('id,message,created_at')
      .eq('case_id', caseId)
      .order('created_at', { ascending: false })
      .limit(100),
  ]);
  const [caseClientsResult, aiSummaryResult] = await Promise.all([
    admin
      .from('case_clients')
      .select('id, case_id, client_id, public_ref_code, relation_note, created_at')
      .eq('case_id', caseId)
      .is('deleted_at', null),
    admin
      .from('ai_case_summaries')
      .select('id, summary_text, status, last_generated_at, updated_at')
      .eq('case_id', caseId)
      .maybeSingle(),
  ]);

  const clientLinks = caseClientsResult.error ? [] : (caseClientsResult.data ?? []);
  const clientIds = [...new Set(clientLinks.map((item) => item.client_id))];

  const clientsResult = clientIds.length
    ? await admin
        .from('clients')
        .select('id, full_name, email, phone, party_type, file_no, public_ref_code')
        .in('id', clientIds)
        .is('deleted_at', null)
    : { data: [], error: null };

  const clientsById = new Map(
    (
      (clientsResult.data ?? []) as Array<{
        id: string;
        full_name: string;
        email: string | null;
        phone: string | null;
        party_type: string | null;
        file_no: string | null;
        public_ref_code: string;
      }>
    ).map((item) => [
      item.id,
      {
        id: item.id,
        fullName: item.full_name,
        email: item.email,
        phone: item.phone,
        party: item.party_type,
        fileNo: item.file_no,
        publicRefCode: item.public_ref_code,
      },
    ]),
  );

  const linkedClients = clientLinks
    .map((item) => {
      const client = clientsById.get(item.client_id);
      if (!client) {
        return null;
      }

      return {
        ...client,
        relationId: item.id,
        relationPublicRefCode: item.public_ref_code,
        relationNote: item.relation_note,
        linkedAt: item.created_at,
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  return Response.json({
    case: {
      id: caseResult.data.id,
      title: caseResult.data.title,
      lawyer: lawyer.data?.full_name,
      // Avukatın profilindeki kartvizitte yazan adres.
      lawyerAddress: readPersonalization(lawyerSettings.data?.settings).card.address,
      petitionDetails,
      canEdit: caseResult.data.lawyer_id === access.userId,
      clientName: caseResult.data.client_display_name,
      notes: notes.data ?? null,
      status: caseResult.data.status,
      fileNo: caseResult.data.file_no,
      caseCode: caseResult.data.case_code,
      tags: caseResult.data.tags ?? [],
      overviewNotes: caseResult.data.overview_notes ?? '',
      overviewNotesUpdatedAt: caseResult.data.overview_notes_updated_at,
      updatedAt: caseResult.data.updated_at,
      createdAt: caseResult.data.created_at,
      linkedClients,
    },
    aiSummary: aiSummaryResult.error
      ? null
      : aiSummaryResult.data
        ? {
            id: aiSummaryResult.data.id,
            summaryText: aiSummaryResult.data.summary_text,
            status: aiSummaryResult.data.status,
            lastGeneratedAt: aiSummaryResult.data.last_generated_at,
            updatedAt: aiSummaryResult.data.updated_at,
          }
        : null,
  });
}

const change = z.object({ caseId: z.string().uuid(), updatedAt: z.string().datetime({ offset: true }) }).and(
  z.discriminatedUnion('action', [
    z.object({
      action: z.literal('edit'),
      title: z.string().trim().min(3).max(180),
      fileNo: z.string().trim().max(64),
      tags: z
        .array(
          z
            .string()
            .trim()
            .min(1)
            .max(30)
            .refine((t) => t !== '__lex_trash__'),
        )
        .max(8),
      petitionDetails: petitionDetailsSchema.optional(),
    }),
    z.object({ action: z.literal('trash') }),
    z.object({ action: z.literal('restore') }),
  ]),
);
export async function PATCH(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok || access.role !== 'lawyer') return Response.json({}, { status: 403 });
  const parsed = change.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({}, { status: 400 });
  const input = parsed.data,
    admin = createAdminClient();
  const own = await admin
    .from('cases')
    .select('tags,status')
    .eq('id', input.caseId)
    .eq('lawyer_id', access.userId)
    .maybeSingle();
  if (!own.data) return Response.json({}, { status: 403 });
  const tags: string[] = own.data.tags || [];
  if (tags.includes('__lex_trash__') !== (input.action === 'restore')) return Response.json({}, { status: 409 });
  const patch: { status?: string; tags: string[]; title?: string; file_no?: string | null } =
    input.action === 'edit'
      ? { title: input.title, file_no: input.fileNo || null, tags: input.tags }
      : input.action === 'trash'
        ? { status: 'archived', tags: [...tags, '__lex_trash__'] }
        : { status: 'open', tags: tags.filter((t) => t !== '__lex_trash__') };
  if (input.action === 'restore') {
    // Çöpe taşınırken yazılan durum; eski kayıtlarda yoksa dosya açık olarak döner.
    const trashed = await admin
      .from('case_timeline_events')
      .select('metadata')
      .eq('case_id', input.caseId)
      .eq('title', 'Dosya çöp kutusuna taşındı')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    const previous = z
      .enum(['open', 'in_progress', 'closed', 'archived'])
      .safeParse((trashed.data?.metadata as { previousStatus?: unknown } | null)?.previousStatus);
    if (previous.success) patch.status = previous.data;
  }
  const result = await admin
    .from('cases')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', input.caseId)
    .eq('lawyer_id', access.userId)
    .eq('updated_at', input.updatedAt)
    .select('id')
    .maybeSingle();
  if (!result.data) return Response.json({}, { status: result.error ? 500 : 409 });
  const petitionDetailsFailed = Boolean(
    input.action === 'edit' && input.petitionDetails && !(await savePetitionDetails(admin, input.caseId, access.userId, input.petitionDetails)),
  );
  await admin
    .from('case_timeline_events')
    .insert({
      case_id: input.caseId,
      event_type: 'user_action',
      created_by: access.userId,
      metadata: input.action === 'trash' ? { previousStatus: own.data.status } : {},
      title: {
        trash: 'Dosya çöp kutusuna taşındı',
        edit: 'Dosya bilgileri düzenlendi',
        restore: 'Dosya geri yüklendi',
      }[input.action],
    });
  return Response.json({ ok: true, petitionDetailsFailed });
}
