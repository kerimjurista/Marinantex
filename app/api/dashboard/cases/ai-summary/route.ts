import { z } from 'zod';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { createAdminClient } from '@/utils/supabase/admin';
import { canAccessCase } from '@/lib/dashboard/access';
import { logDashboardAudit } from '@/lib/dashboard/audit';
import { MAX_SUMMARY_DOCUMENTS } from '@/lib/dashboard/case-summary';

const querySchema = z.object({
  caseId: z.string().uuid(),
});

const saveSchema = z.object({
  caseId: z.string().uuid(),
  summaryText: z.string().trim().min(20).max(20000),
  /** Özetin dayandığı belgeler. */
  documentIds: z.array(z.string().uuid()).min(1).max(MAX_SUMMARY_DOCUMENTS),
});

export async function GET(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) {
    return Response.json({ error: access.message }, { status: access.status });
  }

  const parsed = querySchema.safeParse({
    caseId: new URL(request.url).searchParams.get('caseId'),
  });

  if (!parsed.success) {
    return Response.json({ error: 'Geçersiz caseId.' }, { status: 400 });
  }

  const caseId = parsed.data.caseId;
  const admin = createAdminClient();

  const allowed = await canAccessCase(admin, {
    caseId,
    userId: access.userId,
    role: access.role,
  });

  if (!allowed) {
    return Response.json({ error: 'Bu dosyanın AI özetine erişim yetkiniz yok.' }, { status: 403 });
  }

  const summaryResult = await admin
    .from('ai_case_summaries')
    .select('id, summary_text, status, source_snapshot, last_generated_at, updated_at')
    .eq('case_id', caseId)
    .maybeSingle();

  if (summaryResult.error) {
    return Response.json({ error: 'AI dosya özeti alınamadı.' }, { status: 500 });
  }

  if (!summaryResult.data) {
    return Response.json({
      summary: {
        id: null,
        status: 'placeholder',
        summaryText: 'Henüz özet oluşturulmadı. “Özet hazırla” ile başlatabilirsiniz.',
        sourceSnapshot: {},
        lastGeneratedAt: null,
        updatedAt: null,
      },
    });
  }

  return Response.json({
    summary: {
      id: summaryResult.data.id,
      status: summaryResult.data.status,
      summaryText: summaryResult.data.summary_text,
      sourceSnapshot: summaryResult.data.source_snapshot,
      lastGeneratedAt: summaryResult.data.last_generated_at,
      updatedAt: summaryResult.data.updated_at,
    },
  });
}

export async function POST(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) {
    return Response.json({ error: access.message }, { status: access.status });
  }

  const parsed = saveSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: 'Özet kaydedilemedi. Sayfayı yenileyip tekrar deneyin.' }, { status: 400 });
  }

  const { caseId, summaryText } = parsed.data;
  const documentIds = [...new Set(parsed.data.documentIds)];
  const admin = createAdminClient();

  const allowed = await canAccessCase(admin, {
    caseId,
    userId: access.userId,
    role: access.role,
  });

  if (!allowed) {
    return Response.json({ error: 'Bu dosyada AI özet oluşturma yetkiniz yok.' }, { status: 403 });
  }

  const documentRows = await admin
    .from('case_documents')
    .select('id')
    .eq('case_id', caseId)
    .in('id', documentIds)
    .is('deleted_at', null);

  if (documentRows.error) {
    return Response.json({ error: 'Belgeler kontrol edilemedi.' }, { status: 500 });
  }
  if (documentRows.data.length !== documentIds.length) {
    return Response.json({ error: 'Seçilen belgelerden biri artık bu dosyada yok.' }, { status: 409 });
  }

  const now = new Date().toISOString();

  const upsertResult = await admin.from('ai_case_summaries').upsert(
    {
      case_id: caseId,
      summary_text: summaryText,
      status: 'ready',
      source_snapshot: { documentIds },
      last_generated_at: now,
      generated_by: access.userId,
      updated_at: now,
    },
    {
      onConflict: 'case_id',
      ignoreDuplicates: false,
    }
  ).select('id, summary_text, status, source_snapshot, last_generated_at, updated_at').single();

  if (upsertResult.error || !upsertResult.data) {
    return Response.json({ error: 'AI dosya özeti oluşturulamadı.' }, { status: 500 });
  }

  await admin.from('case_timeline_events').insert({
    case_id: caseId,
    event_type: 'user_action',
    title: 'Dosya özeti güncellendi',
    description: 'Özet, seçilen belgelerden Noblerai ile hazırlandı.',
    metadata: {
      summaryId: upsertResult.data.id,
    },
    created_by: access.userId,
  });

  await logDashboardAudit(admin, {
    actorUserId: access.userId,
    action: 'ai_case_summary_regenerated',
    entityType: 'ai_case_summary',
    entityId: upsertResult.data.id,
    metadata: {
      caseId,
    },
  });

  return Response.json({
    summary: {
      id: upsertResult.data.id,
      status: upsertResult.data.status,
      summaryText: upsertResult.data.summary_text,
      sourceSnapshot: upsertResult.data.source_snapshot,
      lastGeneratedAt: upsertResult.data.last_generated_at,
      updatedAt: upsertResult.data.updated_at,
    },
  });
}

