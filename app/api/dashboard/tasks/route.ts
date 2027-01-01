import { markedTitle, TRASHED_TASK } from '@/lib/dashboard/task-trash';
import { canAccessCase } from '@/lib/dashboard/access';
import { readAllRows, readCaseRows } from '@/lib/dashboard/read-all';
import { syncTaskReminderTimelineEvents } from '@/lib/dashboard/calendar-sync';
import { z } from 'zod';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { createAdminClient } from '@/utils/supabase/admin';

type BaseTaskRow = {
  id: string;
  case_id: string | null;
  title: string;
  description: string | null;
  status: 'open' | 'in_progress' | 'done';
  priority: 'low' | 'normal' | 'high';
  assigned_to: string | null;
  due_at: string | null;
  created_at: string;
  updated_at: string;
};

type ExtendedTaskRow = BaseTaskRow & {
  task_type?: string | null;
  deadline_type?: string | null;
  risk_level?: string | null;
  confidentiality_level?: string | null;
  metadata?: Record<string, unknown> | null;
};

export async function GET() {
  const access = await requireInternalOfficeUser();
  if (!access.ok) {
    return Response.json({ error: access.message }, { status: access.status });
  }

  const admin = createAdminClient();

  let visibleCaseIds: string[] = [];
  {
    // Older cases may have only a lawyer_id. Follow the same ownership rule as canAccessCase.
    const caseScope = await readAllRows((from, to) => {
      const owned = admin.from('cases').select('id');
      return (access.role === 'lawyer' ? owned.eq('lawyer_id', access.userId) : owned.eq('bureau_id', access.bureauId))
        .order('id')
        .range(from, to);
    });
    if (caseScope.error) {
      return Response.json({ error: 'Dosya erişim alanı doğrulanamadı.' }, { status: 500 });
    }

    visibleCaseIds = caseScope.rows.map((item) => String(item.id));
  }

  let usedLegacySelect = false;
  const extendedSelect =
    'id, case_id, title, description, status, priority, assigned_to, due_at, created_at, updated_at, task_type, deadline_type, risk_level, confidentiality_level, metadata';
  const legacySelect =
    'id, case_id, title, description, status, priority, assigned_to, due_at, created_at, updated_at';

  const queryExtended = async (options: { caseIds?: string[]; personalOnly?: boolean }) => {
    const read = (caseIds: string[] | null, from: number, to: number) => {
      const query = admin
        .from('office_tasks')
        .select(extendedSelect)
        .not('title', 'like', TRASHED_TASK)
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, to);
      if (caseIds) query.in('case_id', caseIds);
      if (options.personalOnly) {
        if (access.role === 'assistant') query.is('case_id', null);
        query.or(`assigned_to.eq.${access.userId},created_by.eq.${access.userId}`);
      }
      return query;
    };
    const result = await (options.caseIds
      ? readCaseRows(options.caseIds, read)
      : readAllRows((from, to) => read(null, from, to)));
    return result.error ? null : (result.rows as unknown as ExtendedTaskRow[]);
  };

  const queryLegacy = async (options: { caseIds?: string[]; personalOnly?: boolean }) => {
    const read = (caseIds: string[] | null, from: number, to: number) => {
      const query = admin
        .from('office_tasks')
        .select(legacySelect)
        .not('title', 'like', TRASHED_TASK)
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, to);
      if (caseIds) query.in('case_id', caseIds);
      if (options.personalOnly) {
        if (access.role === 'assistant') query.is('case_id', null);
        query.or(`assigned_to.eq.${access.userId},created_by.eq.${access.userId}`);
      }
      return query;
    };
    const result = await (options.caseIds
      ? readCaseRows(options.caseIds, read)
      : readAllRows((from, to) => read(null, from, to)));
    return result.error ? null : (result.rows as unknown as ExtendedTaskRow[]);
  };

  const loadRows = async (options: { caseIds?: string[]; personalOnly?: boolean }) => {
    const extendedRows = await queryExtended(options);
    if (extendedRows) {
      return extendedRows;
    }
    const legacyRows = await queryLegacy(options);
    if (legacyRows) {
      usedLegacySelect = true;
      return legacyRows;
    }
    return null;
  };

  const mergedRows = new Map<string, ExtendedTaskRow>();
  {
    const [caseRows, personalRows] = await Promise.all([
      visibleCaseIds.length > 0
        ? loadRows({ caseIds: visibleCaseIds })
        : Promise.resolve([] as ExtendedTaskRow[] | null),
      loadRows({ personalOnly: true }),
    ]);

    if (caseRows === null || personalRows === null) {
      return Response.json({ error: 'Görevler alınamadı.' }, { status: 500 });
    }

    for (const row of [...(caseRows ?? []), ...(personalRows ?? [])]) {
      mergedRows.set(row.id, row);
    }
  }
  const rows = [...mergedRows.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));

  const caseIds = [...new Set(rows.map((row) => row.case_id).filter((id): id is string => Boolean(id)))];
  const assigneeIds = [
    ...new Set(rows.map((row) => row.assigned_to).filter((id): id is string => Boolean(id))),
  ];

  const [caseResult, assigneeResult] = await Promise.all([
    readCaseRows(caseIds, (ids, from, to) =>
      admin.from('cases').select('id, title, tags, case_code, file_no').in('id', ids).order('id').range(from, to)),
    assigneeIds.length
      ? admin.from('profiles').select('id, full_name').in('id', assigneeIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (caseResult.error) {
    return Response.json({ error: 'Görev dosya bilgileri alınamadı.' }, { status: 500 });
  }

  if (assigneeResult.error) {
    return Response.json({ error: 'Görev sorumlusu bilgileri alınamadı.' }, { status: 500 });
  }

  const taskCases = caseResult.rows as Array<{ id: string; title: string; tags: string[] | null; case_code: string | null; file_no: string | null }>;
  const caseById = new Map(taskCases.map((item) => [item.id, item]));
  const assigneeNameById = new Map((assigneeResult.data ?? []).map((item) => [item.id, item.full_name]));

  // Çöp kutusundaki dosyanın görevleri listelenmez; dosya geri yüklenince döner.
  const trashed = new Set(
    taskCases.filter((item) => item.tags?.includes('__lex_trash__')).map((item) => item.id),
  );

  return Response.json({
    items: rows.filter((row) => !row.case_id || !trashed.has(row.case_id)).map((row) => ({
      id: row.id,
      caseId: row.case_id,
      caseTitle: caseById.get(row.case_id ?? '')?.title ?? null,
      caseCode: caseById.get(row.case_id ?? '')?.case_code ?? null,
      caseFileNo: caseById.get(row.case_id ?? '')?.file_no ?? null,
      title: row.title,
      description: row.description,
      status: row.status,
      priority: row.priority,
      assignedTo: row.assigned_to,
      assignedName: row.assigned_to ? (assigneeNameById.get(row.assigned_to) ?? null) : null,
      dueAt: row.due_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      taskType: usedLegacySelect ? 'follow_up' : (row.task_type ?? 'follow_up'),
      deadlineType: usedLegacySelect ? 'due_date' : (row.deadline_type ?? 'due_date'),
      riskLevel: usedLegacySelect ? 'medium' : (row.risk_level ?? 'medium'),
      confidentiality: usedLegacySelect ? 'team' : (row.confidentiality_level ?? 'team'),
      metadata: usedLegacySelect ? {} : (row.metadata ?? {}),
    })),
  });
}

const personalTask = z.object({
  caseId: z.null().optional(),
  title: z.string().trim().min(3).max(180),
  description: z.string().trim().max(4000).optional(),
  priority: z.enum(['low', 'normal', 'high']).default('normal'),
  dueAt: z.string().datetime().optional(),
  assignedTo: z.never().optional(),
});

export async function POST(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) return Response.json({ error: access.message }, { status: access.status });
  const body = personalTask.safeParse(await request.json().catch(() => null));
  if (!body.success)
    return Response.json({ error: 'Görev başlığını ve tarihi kontrol edin.' }, { status: 400 });
  const { title, description, priority, dueAt } = body.data;
  const { data, error } = await createAdminClient()
    .from('office_tasks')
    .insert({
      case_id: null,
      title,
      description: description || null,
      priority,
      due_at: dueAt ?? null,
      created_by: access.userId,
      assigned_to: access.userId,
      status: 'open',
    })
    .select('id')
    .single();
  if (error || !data) return Response.json({ error: 'Kişisel görev kaydedilemedi.' }, { status: 500 });
  return Response.json({ id: data.id }, { status: 201 });
}

// Öncelik burada varsayılan almaz: gönderilmeyen alan olduğu gibi kalmalı.
const personalUpdate = z
  .object({
    id: z.string().uuid(),
    title: personalTask.shape.title.optional(),
    dueAt: z.string().datetime().nullable().optional(),
    priority: z.enum(['low', 'normal', 'high']).optional(),
  })
  .strict()
  .refine((value) => value.title !== undefined || value.dueAt !== undefined || value.priority !== undefined);

export async function PATCH(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) return Response.json({ error: access.message }, { status: access.status });
  const body = z
    .union([
      z.object({ id: z.string().uuid(), done: z.boolean() }).strict(),
      z.object({ id: z.string().uuid(), status: z.enum(['open', 'in_progress', 'done']) }).strict(),
      personalUpdate,
    ])
    .safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'Geçersiz görev.' }, { status: 400 });
  const status = 'done' in body.data ? (body.data.done ? 'done' : 'open') : 'status' in body.data ? body.data.status : null;
  const edits: Partial<z.infer<typeof personalUpdate>> = status ? {} : (body.data as z.infer<typeof personalUpdate>);
  const update = createAdminClient()
    .from('office_tasks')
    .update({
      ...(status && { status }),
      ...(edits.title !== undefined && { title: edits.title }),
      ...(edits.dueAt !== undefined && { due_at: edits.dueAt }),
      ...(edits.priority !== undefined && { priority: edits.priority }),
      updated_at: new Date().toISOString(),
    })
    .eq('id', body.data.id)
    .is('case_id', null)
    .not('title', 'like', TRASHED_TASK);
  // Sohbet mesajından açılan görevde oluşturan ve sorumlu farklı kişiler olabilir:
  // ikisi de durumunu değiştirebilir, içeriğini yalnızca oluşturan değiştirir.
  const { data, error } = await (status
    ? update.or(`assigned_to.eq.${access.userId},created_by.eq.${access.userId}`)
    : update.eq('created_by', access.userId)
  )
    // PostgREST, or() içindeki sütunlar da seçilmezse güncellemeyi reddeder; not() için de başlık seçilir.
    .select('id, title, assigned_to, created_by')
    .maybeSingle();
  if (error || !data)
    return Response.json({ error: error ? 'Kişisel görev güncellenemedi.' : 'Görev bulunamadı. Başkasının oluşturduğu görevi yalnız o kişi düzenleyebilir.' }, { status: error ? 500 : 404 });
  return Response.json({ id: data.id });
}

/** Görevi çöp kutusuna taşır. */
export async function DELETE(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) return Response.json({ error: access.message }, { status: access.status });
  const body = z.object({ id: z.string().uuid(), caseId: z.string().uuid().nullable() })
    .strict().safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'Geçersiz görev.' }, { status: 400 });
  const { id, caseId } = body.data;
  const admin = createAdminClient();
  if (caseId && !(await canAccessCase(admin, { caseId, userId: access.userId, role: access.role })))
    return Response.json({ error: 'Dosyaya erişilemiyor.' }, { status: 403 });
  const own = admin.from('office_tasks').select('id,title,priority,assigned_to').eq('id', id).eq('created_by', access.userId).not('title', 'like', TRASHED_TASK);
  const {data, error} = await (caseId ? own.eq('case_id', caseId) : own.is('case_id', null)).maybeSingle();
  if (error || !data) return Response.json({error:'Yalnız oluşturduğunuz görevleri silebilirsiniz.'}, {status:error?500:404});
  // Başlık bu sırada değiştiyse yeni hâlinin üstüne yazılmaz.
  const moved = await admin.from('office_tasks').update({ title: markedTitle(data.title) }).eq('id', id).eq('created_by', access.userId).eq('title', data.title).select('id').maybeSingle();
  if (moved.error || !moved.data) return Response.json({error:'Görev çöp kutusuna taşınamadı. Yeniden deneyin.'}, {status:moved.error?500:409});
  if (caseId) {
    try {
      await syncTaskReminderTimelineEvents(admin, {
        taskId: id, caseId, taskTitle:data.title, taskDescription:null, dueAt:null,
        taskType:null,deadlineType:null,riskLevel:null,confidentiality:null,priority:data.priority, assignedTo:data.assigned_to, createdBy:access.userId,
      });
    } catch {
      return Response.json({id, warning:'Görev çöp kutusuna taşındı. Takvim hatırlatmalarını kontrol edin.'});
    }
  }
  return Response.json({id});
}
