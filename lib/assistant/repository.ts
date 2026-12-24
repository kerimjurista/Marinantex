import {
  AssistantLanguage,
  AssistantTone,
  MemoryKind,
  MessageRole,
  TaskPriority,
  TaskStatus,
  ToolExecutionStatus,
  type Prisma,
} from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { createAdminClient } from '@/utils/supabase/admin';
import { markedTitle, TRASHED_TASK } from '@/lib/dashboard/task-trash';
import type {
  AssistantConversationSummary,
  AssistantMessageItem,
  AssistantMemoryItem,
  AssistantPreferencePayload,
  AssistantAuditLogItem,
  AssistantStyleProfile,
} from '@/types/assistant';
import type { SessionUser } from '@/lib/auth/session';
import { buildDefaultPreference } from '@/lib/assistant/defaults';

const memoryFallback = {
  preferences: new Map<string, AssistantPreferencePayload>(),
  styleProfiles: new Map<string, AssistantStyleProfile>(),
  conversations: new Map<string, { id: string; userId: string; title: string; updatedAt: string; isTemporary: boolean }>(),
  messages: new Map<string, AssistantMessageItem[]>(),
  memory: new Map<string, AssistantMemoryItem[]>(),
  tasks: new Map<string, Array<{ id: string; title: string; description: string | null; dueAt: string | null; status: string; priority: string }>>(),
  audit: new Map<string, AssistantAuditLogItem[]>(),
};

const STYLE_PROFILE_MEMORY_KEY = '__assistant_style_profile__';

type UnifiedTaskItem = {
  id: string;
  title: string;
  description: string | null;
  dueAt: string | null;
  status: TaskStatus | 'TODO' | 'IN_PROGRESS' | 'DONE' | 'BLOCKED';
  priority: TaskPriority | 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
};

type OfficeTaskRow = {
  id: string;
  title: string;
  description: string | null;
  due_at: string | null;
  status: 'open' | 'in_progress' | 'done';
  priority: 'low' | 'normal' | 'high';
  case_id: string | null;
  assigned_to: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

function mapOfficeStatusToAssistant(status: OfficeTaskRow['status']): TaskStatus {
  if (status === 'done') return TaskStatus.DONE;
  if (status === 'in_progress') return TaskStatus.IN_PROGRESS;
  return TaskStatus.TODO;
}

function mapOfficePriorityToAssistant(priority: OfficeTaskRow['priority']): TaskPriority {
  if (priority === 'high') return TaskPriority.HIGH;
  if (priority === 'low') return TaskPriority.LOW;
  return TaskPriority.MEDIUM;
}

function mapAssistantStatusToOffice(status: 'TODO' | 'IN_PROGRESS' | 'DONE' | 'BLOCKED'): 'open' | 'in_progress' | 'done' {
  if (status === 'DONE') return 'done';
  if (status === 'IN_PROGRESS' || status === 'BLOCKED') return 'in_progress';
  return 'open';
}

function mapAssistantPriorityToOffice(priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT'): 'low' | 'normal' | 'high' {
  if (priority === 'LOW') return 'low';
  if (priority === 'HIGH' || priority === 'URGENT') return 'high';
  return 'normal';
}

function mapOfficeTaskRow(row: OfficeTaskRow): UnifiedTaskItem {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    dueAt: row.due_at,
    status: mapOfficeStatusToAssistant(row.status),
    priority: mapOfficePriorityToAssistant(row.priority),
  };
}

async function listOfficeTasksForUser(user: SessionUser): Promise<UnifiedTaskItem[]> {
  if (!user.role || (user.role !== 'lawyer' && user.role !== 'assistant')) {
    return [];
  }

  try {
    const admin = createAdminClient();
    let caseIds: string[] = [];

    if (user.role === 'lawyer') {
      const caseScope = await admin.from('cases').select('id').eq('lawyer_id', user.id);
      if (caseScope.error) {
        return [];
      }
      caseIds = (caseScope.data ?? []).map((item) => item.id);
    } else if (user.bureauId) {
      const caseScope = await admin.from('cases').select('id').eq('bureau_id', user.bureauId);
      if (caseScope.error) {
        return [];
      }
      caseIds = (caseScope.data ?? []).map((item) => item.id);
    }

    const byCasePromise =
      caseIds.length > 0
        ? admin
            .from('office_tasks')
            .select('id,title,description,due_at,status,priority,case_id,assigned_to,created_by,created_at,updated_at')
            .in('case_id', caseIds)
            .not('title', 'like', TRASHED_TASK)
            .order('created_at', { ascending: false })
            .limit(320)
        : Promise.resolve({ data: [] as OfficeTaskRow[], error: null as { message?: string } | null });

    const personalPromise = admin
      .from('office_tasks')
      .select('id,title,description,due_at,status,priority,case_id,assigned_to,created_by,created_at,updated_at')
      .or(`assigned_to.eq.${user.id},created_by.eq.${user.id}`)
      .not('title', 'like', TRASHED_TASK)
      .order('created_at', { ascending: false })
      .limit(220);

    const [byCaseResult, personalResult] = await Promise.all([byCasePromise, personalPromise]);
    if (byCaseResult.error && personalResult.error) {
      return [];
    }

    const merged = new Map<string, OfficeTaskRow>();
    for (const row of (byCaseResult.data ?? []) as OfficeTaskRow[]) {
      merged.set(row.id, row);
    }
    for (const row of (personalResult.data ?? []) as OfficeTaskRow[]) {
      merged.set(row.id, row);
    }

    return [...merged.values()].map(mapOfficeTaskRow);
  } catch {
    return [];
  }
}

async function hasOfficeTaskAccess(user: SessionUser, row: { case_id: string | null; assigned_to: string | null; created_by: string | null }) {
  if (row.assigned_to === user.id || row.created_by === user.id) {
    return true;
  }
  if (!row.case_id) {
    return false;
  }
  if (!user.role || (user.role !== 'lawyer' && user.role !== 'assistant')) {
    return false;
  }

  try {
    const admin = createAdminClient();
    if (user.role === 'lawyer') {
      const { data } = await admin
        .from('cases')
        .select('id')
        .eq('id', row.case_id)
        .eq('lawyer_id', user.id)
        .maybeSingle();
      return Boolean(data);
    }

    if (!user.bureauId) {
      return false;
    }

    const { data } = await admin
      .from('cases')
      .select('id')
      .eq('id', row.case_id)
      .eq('bureau_id', user.bureauId)
      .maybeSingle();
    return Boolean(data);
  } catch {
    return false;
  }
}

async function updateOfficeTaskStatusForUser(
  user: SessionUser,
  payload: { taskId: string; status: 'TODO' | 'IN_PROGRESS' | 'DONE' | 'BLOCKED' },
) {
  if (!user.role || (user.role !== 'lawyer' && user.role !== 'assistant')) {
    return null;
  }

  try {
    const admin = createAdminClient();
    const detailResult = await admin
      .from('office_tasks')
      .select('id,case_id,assigned_to,created_by')
      .eq('id', payload.taskId)
      .not('title', 'like', TRASHED_TASK)
      .maybeSingle<{ id: string; case_id: string | null; assigned_to: string | null; created_by: string | null }>();

    if (detailResult.error || !detailResult.data) {
      return null;
    }

    const allowed = await hasOfficeTaskAccess(user, detailResult.data);
    if (!allowed) {
      return null;
    }

    const updateResult = await admin
      .from('office_tasks')
      .update({
        status: mapAssistantStatusToOffice(payload.status),
        updated_at: new Date().toISOString(),
      })
      .eq('id', payload.taskId)
      .select('id,title,description,due_at,status,priority,case_id,assigned_to,created_by,created_at,updated_at')
      .maybeSingle<OfficeTaskRow>();

    if (updateResult.error || !updateResult.data) {
      return null;
    }
    return mapOfficeTaskRow(updateResult.data);
  } catch {
    return null;
  }
}

async function updateOfficeTaskDueAtForUser(
  user: SessionUser,
  payload: { taskId: string; dueAt: Date | null },
) {
  if (!user.role || (user.role !== 'lawyer' && user.role !== 'assistant')) {
    return null;
  }

  try {
    const admin = createAdminClient();
    const detailResult = await admin
      .from('office_tasks')
      .select('id,case_id,assigned_to,created_by')
      .eq('id', payload.taskId)
      .not('title', 'like', TRASHED_TASK)
      .maybeSingle<{ id: string; case_id: string | null; assigned_to: string | null; created_by: string | null }>();

    if (detailResult.error || !detailResult.data) {
      return null;
    }

    const allowed = await hasOfficeTaskAccess(user, detailResult.data);
    if (!allowed) {
      return null;
    }

    const updateResult = await admin
      .from('office_tasks')
      .update({
        due_at: payload.dueAt ? payload.dueAt.toISOString() : null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', payload.taskId)
      .select('id,title,description,due_at,status,priority,case_id,assigned_to,created_by,created_at,updated_at')
      .maybeSingle<OfficeTaskRow>();

    if (updateResult.error || !updateResult.data) {
      return null;
    }
    return mapOfficeTaskRow(updateResult.data);
  } catch {
    return null;
  }
}

async function deleteOfficeTasksForUser(user: SessionUser, taskIds: string[]) {
  if (!user.role || (user.role !== 'lawyer' && user.role !== 'assistant')) {
    return 0;
  }

  if (taskIds.length === 0) {
    return 0;
  }

  try {
    const admin = createAdminClient();
    const rowsResult = await admin
      .from('office_tasks')
      .select('id,case_id,title,assigned_to,created_by')
      .in('id', taskIds)
      .not('title', 'like', TRASHED_TASK);

    if (rowsResult.error || !rowsResult.data || rowsResult.data.length === 0) {
      return 0;
    }

    const rows = rowsResult.data as Array<{ id: string; title: string; case_id: string | null; assigned_to: string | null; created_by: string | null }>;
    // Görev, oluşturan kişinin çöp kutusuna gider.
    let moved = 0;
    for (const row of rows) {
      if (!(await hasOfficeTaskAccess(user, row))) continue;
      const result = await admin.from('office_tasks').update({ title: markedTitle(row.title) }).eq('id', row.id).eq('title', row.title).select('id').maybeSingle();
      if (!result.error && result.data) moved += 1;
    }
    return moved;
  } catch {
    return 0;
  }
}

async function createOfficeTaskForUser(user: SessionUser, payload: {
  title: string;
  description?: string;
  dueAt?: Date | null;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
}) {
  if (!user.role || (user.role !== 'lawyer' && user.role !== 'assistant')) {
    return null;
  }

  try {
    const admin = createAdminClient();
    const nowIso = new Date().toISOString();

    const insertResult = await admin
      .from('office_tasks')
      .insert({
        title: payload.title,
        description: payload.description ?? null,
        priority: mapAssistantPriorityToOffice(payload.priority ?? 'MEDIUM'),
        assigned_to: user.id,
        created_by: user.id,
        due_at: payload.dueAt ? payload.dueAt.toISOString() : null,
        status: 'open',
        updated_at: nowIso,
      })
      .select('id,title,description,due_at,status,priority,case_id,assigned_to,created_by,created_at,updated_at')
      .maybeSingle<OfficeTaskRow>();

    if (insertResult.error || !insertResult.data) {
      return null;
    }
    return mapOfficeTaskRow(insertResult.data);
  } catch {
    return null;
  }
}

function mapToneToDb(tone: AssistantPreferencePayload['tone']) {
  if (tone === 'warm') return AssistantTone.WARM;
  if (tone === 'short') return AssistantTone.SHORT;
  if (tone === 'detailed') return AssistantTone.DETAILED;
  return AssistantTone.PROFESSIONAL;
}

function mapToneFromDb(tone: AssistantTone): AssistantPreferencePayload['tone'] {
  if (tone === AssistantTone.WARM) return 'warm';
  if (tone === AssistantTone.SHORT) return 'short';
  if (tone === AssistantTone.DETAILED) return 'detailed';
  return 'professional';
}

function mapLanguageToDb(language: AssistantPreferencePayload['language']) {
  return language === 'en' ? AssistantLanguage.EN : AssistantLanguage.TR;
}

function mapLanguageFromDb(language: AssistantLanguage): AssistantPreferencePayload['language'] {
  return language === AssistantLanguage.EN ? 'en' : 'tr';
}

function normalizeStyleProfile(value: unknown): AssistantStyleProfile {
  const candidate = (value ?? {}) as {
    preferredTone?: AssistantStyleProfile['preferredTone'];
    preferredLength?: AssistantStyleProfile['preferredLength'];
    autonomyMode?: AssistantStyleProfile['autonomyMode'];
    commandCounters?: Record<string, number>;
  };

  const preferredTone =
    candidate.preferredTone === 'warm' ||
    candidate.preferredTone === 'short' ||
    candidate.preferredTone === 'detailed'
      ? candidate.preferredTone
      : 'professional';

  const preferredLength = candidate.preferredLength === 'detailed' ? 'detailed' : 'short';
  const autonomyMode = candidate.autonomyMode === 'autopilot' ? 'autopilot' : 'assist';
  const sourceCounters = candidate.commandCounters && typeof candidate.commandCounters === 'object' ? candidate.commandCounters : {};

  const commandCounters: Record<string, number> = {};
  for (const [key, rawValue] of Object.entries(sourceCounters)) {
    if (!key || key.length > 80) {
      continue;
    }
    if (typeof rawValue !== 'number' || !Number.isFinite(rawValue)) {
      continue;
    }
    commandCounters[key] = Math.max(0, Math.min(10000, Math.floor(rawValue)));
  }

  return {
    preferredTone,
    preferredLength,
    autonomyMode,
    commandCounters,
  };
}

async function ensureUserExists(user: SessionUser) {
  await prisma.user.upsert({
    where: { id: user.id },
    update: {
      email: user.email,
      name: user.name,
    },
    create: {
      id: user.id,
      email: user.email,
      name: user.name,
    },
  });
}

function isMissingTableError(error: unknown) {
  const code = (error as { code?: string })?.code;
  return code === 'P2021' || code === 'P2022';
}

function isGenericConversationTitle(title: string) {
  const normalized = title.trim().toLocaleLowerCase('tr-TR');
  return (
    normalized === 'yeni sohbet' ||
    normalized === 'new chat' ||
    normalized === 'hızlı komut' ||
    normalized === 'hizli komut'
  );
}

function buildConversationTitleFromMessage(message: string) {
  const compact = message.replace(/\s+/g, ' ').trim();
  if (!compact) {
    return null;
  }
  return compact.slice(0, 80);
}

export async function getAssistantPreference(user: SessionUser): Promise<AssistantPreferencePayload> {
  try {
    await ensureUserExists(user);

    const preference = await prisma.assistantPreference.upsert({
      where: { userId: user.id },
      update: {},
      create: {
        userId: user.id,
        bubbleSize: 80,
      },
    });

    return {
      assistantName: preference.assistantName,
      tone: mapToneFromDb(preference.tone),
      language: mapLanguageFromDb(preference.language),
      responseLength: preference.responseLength === 'detailed' ? 'detailed' : 'short',
      proactiveLevel: preference.proactiveLevel,
      quietHoursStart: preference.quietHoursStart,
      quietHoursEnd: preference.quietHoursEnd,
      keyboardShortcut: preference.keyboardShortcut,
      bubblePositionX: preference.bubblePositionX,
      bubblePositionY: preference.bubblePositionY,
      bubbleSize: preference.bubbleSize,
      animationLevel: preference.animationLevel,
      memoryEnabled: preference.memoryEnabled,
      requireConfirmationCritical: preference.requireConfirmationCritical,
      temporaryMode: preference.temporaryMode,
    };
  } catch (error) {
    if (!isMissingTableError(error)) {
      console.error('assistant preference load error', error);
    }

    const fallback = memoryFallback.preferences.get(user.id) ?? buildDefaultPreference();
    memoryFallback.preferences.set(user.id, fallback);
    return fallback;
  }
}

export async function updateAssistantPreference(user: SessionUser, payload: AssistantPreferencePayload): Promise<AssistantPreferencePayload> {
  try {
    await ensureUserExists(user);

    const updated = await prisma.assistantPreference.upsert({
      where: { userId: user.id },
      update: {
        assistantName: payload.assistantName,
        tone: mapToneToDb(payload.tone),
        language: mapLanguageToDb(payload.language),
        responseLength: payload.responseLength,
        proactiveLevel: payload.proactiveLevel,
        quietHoursStart: payload.quietHoursStart,
        quietHoursEnd: payload.quietHoursEnd,
        keyboardShortcut: payload.keyboardShortcut,
        bubblePositionX: payload.bubblePositionX,
        bubblePositionY: payload.bubblePositionY,
        bubbleSize: payload.bubbleSize,
        animationLevel: payload.animationLevel,
        memoryEnabled: payload.memoryEnabled,
        requireConfirmationCritical: payload.requireConfirmationCritical,
        temporaryMode: payload.temporaryMode,
      },
      create: {
        userId: user.id,
        assistantName: payload.assistantName,
        tone: mapToneToDb(payload.tone),
        language: mapLanguageToDb(payload.language),
        responseLength: payload.responseLength,
        proactiveLevel: payload.proactiveLevel,
        quietHoursStart: payload.quietHoursStart,
        quietHoursEnd: payload.quietHoursEnd,
        keyboardShortcut: payload.keyboardShortcut,
        bubblePositionX: payload.bubblePositionX,
        bubblePositionY: payload.bubblePositionY,
        bubbleSize: payload.bubbleSize,
        animationLevel: payload.animationLevel,
        memoryEnabled: payload.memoryEnabled,
        requireConfirmationCritical: payload.requireConfirmationCritical,
        temporaryMode: payload.temporaryMode,
      },
    });

    return {
      ...payload,
      assistantName: updated.assistantName,
    };
  } catch (error) {
    if (!isMissingTableError(error)) {
      console.error('assistant preference update error', error);
    }

    memoryFallback.preferences.set(user.id, payload);
    return payload;
  }
}

export async function getAssistantStyleProfile(user: SessionUser): Promise<AssistantStyleProfile> {
  const fallback = memoryFallback.styleProfiles.get(user.id) ?? normalizeStyleProfile(null);

  try {
    await ensureUserExists(user);
    const row = await prisma.memoryItem.findFirst({
      where: {
        userId: user.id,
        kind: MemoryKind.PREFERENCE,
        content: STYLE_PROFILE_MEMORY_KEY,
      },
      orderBy: { updatedAt: 'desc' },
    });

    if (!row) {
      memoryFallback.styleProfiles.set(user.id, fallback);
      return fallback;
    }

    const normalized = normalizeStyleProfile(row.metadata);
    memoryFallback.styleProfiles.set(user.id, normalized);
    return normalized;
  } catch (error) {
    if (!isMissingTableError(error)) {
      console.error('assistant style profile load error', error);
    }
    return fallback;
  }
}

export async function saveAssistantStyleProfile(user: SessionUser, profile: AssistantStyleProfile): Promise<AssistantStyleProfile> {
  const normalized = normalizeStyleProfile(profile);
  memoryFallback.styleProfiles.set(user.id, normalized);

  try {
    await ensureUserExists(user);

    const existing = await prisma.memoryItem.findFirst({
      where: {
        userId: user.id,
        kind: MemoryKind.PREFERENCE,
        content: STYLE_PROFILE_MEMORY_KEY,
      },
      select: { id: true },
    });

    if (existing) {
      await prisma.memoryItem.update({
        where: { id: existing.id },
        data: {
          metadata: normalized as unknown as Prisma.InputJsonValue,
          tags: ['assistant_style_profile'],
        },
      });
      return normalized;
    }

    await prisma.memoryItem.create({
      data: {
        userId: user.id,
        kind: MemoryKind.PREFERENCE,
        content: STYLE_PROFILE_MEMORY_KEY,
        tags: ['assistant_style_profile'],
        metadata: normalized as unknown as Prisma.InputJsonValue,
      },
    });

    return normalized;
  } catch (error) {
    if (!isMissingTableError(error)) {
      console.error('assistant style profile save error', error);
    }
    return normalized;
  }
}

export async function createConversation(user: SessionUser, title: string, isTemporary: boolean): Promise<AssistantConversationSummary> {
  try {
    await ensureUserExists(user);
    const row = await prisma.conversation.create({
      data: {
        userId: user.id,
        title,
        isTemporary,
      },
    });

    return {
      id: row.id,
      title: row.title,
      isTemporary: row.isTemporary,
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch (error) {
    if (!isMissingTableError(error)) {
      console.error('conversation create error', error);
    }

    const id = crypto.randomUUID();
    const created = {
      id,
      userId: user.id,
      title,
      isTemporary,
      updatedAt: new Date().toISOString(),
    };
    memoryFallback.conversations.set(id, created);
    memoryFallback.messages.set(id, []);
    return {
      id,
      title,
      isTemporary,
      updatedAt: created.updatedAt,
    };
  }
}

export async function getConversationById(user: SessionUser, conversationId: string): Promise<AssistantConversationSummary | null> {
  try {
    const row = await prisma.conversation.findFirst({
      where: {
        id: conversationId,
        userId: user.id,
      },
    });

    if (!row) {
      return null;
    }

    return {
      id: row.id,
      title: row.title,
      isTemporary: row.isTemporary,
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch (error) {
    if (!isMissingTableError(error)) {
      console.error('conversation detail error', error);
    }

    const item = memoryFallback.conversations.get(conversationId);
    if (!item || item.userId !== user.id) {
      return null;
    }

    return {
      id: item.id,
      title: item.title,
      isTemporary: item.isTemporary,
      updatedAt: item.updatedAt,
    };
  }
}

export async function ensureConversationForUser(
  user: SessionUser,
  input: { conversationId?: string; fallbackTitle: string; isTemporary: boolean },
): Promise<AssistantConversationSummary> {
  if (input.conversationId) {
    const existing = await getConversationById(user, input.conversationId);
    if (existing) {
      return existing;
    }
  }

  return createConversation(user, input.fallbackTitle, input.isTemporary);
}

export async function renameConversationIfGeneric(user: SessionUser, conversationId: string, message: string) {
  const nextTitle = buildConversationTitleFromMessage(message);
  if (!nextTitle) {
    return;
  }

  try {
    const row = await prisma.conversation.findFirst({
      where: {
        id: conversationId,
        userId: user.id,
      },
      select: {
        id: true,
        title: true,
      },
    });

    if (!row || !isGenericConversationTitle(row.title)) {
      return;
    }

    await prisma.conversation.update({
      where: { id: row.id },
      data: {
        title: nextTitle,
      },
    });
    return;
  } catch (error) {
    if (!isMissingTableError(error)) {
      console.error('conversation rename error', error);
    }
  }

  const existing = memoryFallback.conversations.get(conversationId);
  if (!existing || existing.userId !== user.id || !isGenericConversationTitle(existing.title)) {
    return;
  }
  memoryFallback.conversations.set(conversationId, {
    ...existing,
    title: nextTitle,
    updatedAt: new Date().toISOString(),
  });
}

export async function listConversations(user: SessionUser): Promise<AssistantConversationSummary[]> {
  try {
    const rows = await prisma.conversation.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: 'desc' },
      take: 40,
    });

    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      isTemporary: row.isTemporary,
      updatedAt: row.updatedAt.toISOString(),
    }));
  } catch (error) {
    if (!isMissingTableError(error)) {
      console.error('conversation list error', error);
    }

    return [...memoryFallback.conversations.values()]
      .filter((item) => item.userId === user.id)
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
      .map((item) => ({
        id: item.id,
        title: item.title,
        isTemporary: item.isTemporary,
        updatedAt: item.updatedAt,
      }));
  }
}

export async function getConversationMessages(user: SessionUser, conversationId: string): Promise<AssistantMessageItem[]> {
  try {
    const rows = await prisma.message.findMany({
      where: {
        conversationId,
        conversation: { userId: user.id },
      },
      orderBy: { createdAt: 'asc' },
      take: 200,
    });

    return rows.map((row) => ({
      id: row.id,
      role: row.role.toLowerCase() as 'user' | 'assistant' | 'system',
      content: row.content,
      createdAt: row.createdAt.toISOString(),
      metadata: (row.metadata as Record<string, unknown> | null | undefined) ?? null,
    }));
  } catch (error) {
    if (!isMissingTableError(error)) {
      console.error('conversation messages error', error);
    }

    return memoryFallback.messages.get(conversationId) ?? [];
  }
}

export async function appendMessage(input: {
  user: SessionUser;
  conversationId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  metadata?: Prisma.InputJsonValue;
}): Promise<AssistantMessageItem> {
  try {
    const role = input.role === 'assistant' ? MessageRole.ASSISTANT : input.role === 'system' ? MessageRole.SYSTEM : MessageRole.USER;
    const row = await prisma.message.create({
      data: {
        conversationId: input.conversationId,
        userId: input.role === 'assistant' ? null : input.user.id,
        role,
        content: input.content,
        metadata: input.metadata,
      },
    });

    await prisma.conversation.update({
      where: { id: input.conversationId },
      data: { lastMessageAt: row.createdAt },
    });

    return {
      id: row.id,
      role: input.role,
      content: row.content,
      createdAt: row.createdAt.toISOString(),
      metadata: (row.metadata as Record<string, unknown> | null | undefined) ?? null,
    };
  } catch (error) {
    if (!isMissingTableError(error)) {
      console.error('append message error', error);
    }

    const item: AssistantMessageItem = {
      id: crypto.randomUUID(),
      role: input.role,
      content: input.content,
      createdAt: new Date().toISOString(),
      metadata: (input.metadata as Record<string, unknown> | undefined) ?? null,
    };
    const list = memoryFallback.messages.get(input.conversationId) ?? [];
    list.push(item);
    memoryFallback.messages.set(input.conversationId, list);
    const conv = memoryFallback.conversations.get(input.conversationId);
    if (conv) {
      conv.updatedAt = item.createdAt;
      memoryFallback.conversations.set(input.conversationId, conv);
    }
    return item;
  }
}

export async function listQuickActions() {
  try {
    const rows = await prisma.quickAction.findMany({
      where: { enabled: true },
      orderBy: [{ sortOrder: 'asc' }, { label: 'asc' }],
    });

    return rows.map((row) => ({
      key: row.key,
      label: row.label,
      description: row.description,
      prompt: row.prompt,
      icon: row.icon,
      requiresConfirmation: row.requiresConfirmation,
    }));
  } catch {
    return [
      {
        key: 'today_summary',
        label: 'Bugünü özetle',
        description: 'Takvim ve görev özeti çıkarır.',
        prompt: 'Bugünkü takvimimi ve görevlerimi özetle.',
        icon: 'CalendarDays',
        requiresConfirmation: false,
      },
      {
        key: 'mail_summary',
        label: 'Mailleri özetle',
        description: 'Öncelikli e-postaları özetler.',
        prompt: 'Bugünkü mailleri önem sırasına göre özetle.',
        icon: 'Mail',
        requiresConfirmation: false,
      },
      {
        key: 'new_task',
        label: 'Yeni görev oluştur',
        description: 'Yeni görev açar.',
        prompt: 'Yeni görev oluştur.',
        icon: 'Plus',
        requiresConfirmation: false,
      },
      {
        key: 'priority_tasks',
        label: 'Öncelikli görevler',
        description: 'Yüksek öncelikli açık görevleri listeler.',
        prompt: 'Öncelikli görevlerimi göster.',
        icon: 'AlertOctagon',
        requiresConfirmation: false,
      },
      {
        key: 'upcoming_tasks',
        label: 'Yaklaşan görevler',
        description: 'Önümüzdeki 3 gündeki görevleri listeler.',
        prompt: 'Yaklaşan görevlerimi göster.',
        icon: 'Clock3',
        requiresConfirmation: false,
      },
      {
        key: 'complete_task',
        label: 'Görevi tamamla',
        description: 'Seçili görevi tamamlandı olarak işaretler.',
        prompt: 'Görevi tamamla "Dilekçe taslağı".',
        icon: 'CheckCircle2',
        requiresConfirmation: true,
      },
      {
        key: 'handoff_support',
        label: 'Canlıya devret',
        description: 'Konuyu kısa özetle canlı destek ekranına aktarır.',
        prompt: 'Canlı desteğe aktar.',
        icon: 'LifeBuoy',
        requiresConfirmation: false,
      },
    ];
  }
}

export async function listMemoryItems(user: SessionUser): Promise<AssistantMemoryItem[]> {
  try {
    const rows = await prisma.memoryItem.findMany({
      where: { userId: user.id },
      orderBy: { updatedAt: 'desc' },
      take: 120,
    });

    return rows.map((row) => ({
      id: row.id,
      kind: row.kind,
      content: row.content,
      tags: row.tags,
      updatedAt: row.updatedAt.toISOString(),
    }));
  } catch (error) {
    if (!isMissingTableError(error)) {
      console.error('list memory error', error);
    }

    return memoryFallback.memory.get(user.id) ?? [];
  }
}

export async function createMemoryItem(user: SessionUser, data: { kind: 'NOTE' | 'PREFERENCE' | 'FACT'; content: string; tags: string[] }): Promise<AssistantMemoryItem> {
  try {
    await ensureUserExists(user);

    const row = await prisma.memoryItem.create({
      data: {
        userId: user.id,
        kind: data.kind as MemoryKind,
        content: data.content,
        tags: data.tags,
      },
    });

    return {
      id: row.id,
      kind: row.kind,
      content: row.content,
      tags: row.tags,
      updatedAt: row.updatedAt.toISOString(),
    };
  } catch (error) {
    if (!isMissingTableError(error)) {
      console.error('create memory error', error);
    }

    const item: AssistantMemoryItem = {
      id: crypto.randomUUID(),
      kind: data.kind,
      content: data.content,
      tags: data.tags,
      updatedAt: new Date().toISOString(),
    };
    const list = memoryFallback.memory.get(user.id) ?? [];
    list.unshift(item);
    memoryFallback.memory.set(user.id, list);
    return item;
  }
}

export async function deleteMemoryItem(user: SessionUser, id: string) {
  try {
    await prisma.memoryItem.deleteMany({
      where: { id, userId: user.id },
    });
  } catch (error) {
    if (!isMissingTableError(error)) {
      console.error('delete memory error', error);
    }

    const list = memoryFallback.memory.get(user.id) ?? [];
    memoryFallback.memory.set(
      user.id,
      list.filter((item) => item.id !== id),
    );
  }
}

export async function createTaskForUser(user: SessionUser, payload: {
  title: string;
  description?: string;
  dueAt?: Date | null;
  priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
}) {
  const priority = payload.priority ?? 'MEDIUM';

  const officeCreated = await createOfficeTaskForUser(user, payload);
  if (officeCreated) {
    return officeCreated;
  }

  try {
    await ensureUserExists(user);

    const row = await prisma.task.create({
      data: {
        userId: user.id,
        title: payload.title,
        description: payload.description,
        dueAt: payload.dueAt,
        priority: priority as TaskPriority,
        status: TaskStatus.TODO,
      },
    });

    return {
      id: row.id,
      title: row.title,
      description: row.description,
      dueAt: row.dueAt?.toISOString() ?? null,
      status: row.status,
      priority: row.priority,
    };
  } catch (error) {
    if (!isMissingTableError(error)) {
      console.error('create task error', error);
    }

    const item = {
      id: crypto.randomUUID(),
      title: payload.title,
      description: payload.description ?? null,
      dueAt: payload.dueAt?.toISOString() ?? null,
      status: TaskStatus.TODO,
      priority: priority,
    };
    const list = memoryFallback.tasks.get(user.id) ?? [];
    list.unshift(item);
    memoryFallback.tasks.set(user.id, list);
    return item;
  }
}

export async function listTasksForUser(user: SessionUser) {
  const officeTasks = await listOfficeTasksForUser(user);

  try {
    const rows = await prisma.task.findMany({
      where: { userId: user.id },
      orderBy: [{ dueAt: 'asc' }, { createdAt: 'desc' }],
      take: 120,
    });

    const prismaTasks = rows.map((row) => ({
      id: row.id,
      title: row.title,
      description: row.description,
      dueAt: row.dueAt?.toISOString() ?? null,
      status: row.status,
      priority: row.priority,
    }));

    const merged = new Map<string, UnifiedTaskItem>();
    for (const task of officeTasks) {
      merged.set(task.id, task);
    }
    for (const task of prismaTasks) {
      merged.set(task.id, task);
    }

    return [...merged.values()];
  } catch (error) {
    if (!isMissingTableError(error)) {
      console.error('list tasks error', error);
    }

    const fallback = memoryFallback.tasks.get(user.id) ?? [];
    const merged = new Map<string, UnifiedTaskItem>();
    for (const task of officeTasks) {
      merged.set(task.id, task);
    }
    for (const task of fallback) {
      merged.set(task.id, task as UnifiedTaskItem);
    }
    return [...merged.values()];
  }
}

export async function deleteTasksForUser(user: SessionUser, taskIds: string[]) {
  const uniqueIds = [...new Set(taskIds.filter((id) => typeof id === 'string' && id.length > 0))];
  if (uniqueIds.length === 0) {
    return 0;
  }

  const officeDeletedCount = await deleteOfficeTasksForUser(user, uniqueIds);

  try {
    const result = await prisma.task.deleteMany({
      where: {
        userId: user.id,
        id: { in: uniqueIds },
      },
    });
    return result.count + officeDeletedCount;
  } catch (error) {
    if (!isMissingTableError(error)) {
      console.error('delete tasks error', error);
    }

    const list = memoryFallback.tasks.get(user.id) ?? [];
    const before = list.length;
    const next = list.filter((item) => !uniqueIds.includes(item.id));
    memoryFallback.tasks.set(user.id, next);
    return before - next.length + officeDeletedCount;
  }
}

export async function updateTaskStatusForUser(
  user: SessionUser,
  payload: { taskId: string; status: 'TODO' | 'IN_PROGRESS' | 'DONE' | 'BLOCKED' },
) {
  try {
    await prisma.task.updateMany({
      where: {
        userId: user.id,
        id: payload.taskId,
      },
      data: {
        status: payload.status as TaskStatus,
      },
    });

    const row = await prisma.task.findFirst({
      where: {
        userId: user.id,
        id: payload.taskId,
      },
    });

    if (!row) {
      const officeUpdated = await updateOfficeTaskStatusForUser(user, payload);
      if (officeUpdated) {
        return officeUpdated;
      }
      return null;
    }

    return {
      id: row.id,
      title: row.title,
      description: row.description,
      dueAt: row.dueAt?.toISOString() ?? null,
      status: row.status,
      priority: row.priority,
    };
  } catch (error) {
    if (!isMissingTableError(error)) {
      console.error('update task status error', error);
    }

    const officeUpdated = await updateOfficeTaskStatusForUser(user, payload);
    if (officeUpdated) {
      return officeUpdated;
    }

    const list = memoryFallback.tasks.get(user.id) ?? [];
    const index = list.findIndex((item) => item.id === payload.taskId);
    if (index < 0) {
      return null;
    }

    const next = [...list];
    next[index] = {
      ...next[index],
      status: payload.status,
    };
    memoryFallback.tasks.set(user.id, next);
    return next[index];
  }
}

export async function updateTaskDueAtForUser(
  user: SessionUser,
  payload: { taskId: string; dueAt: Date | null },
) {
  try {
    await prisma.task.updateMany({
      where: {
        userId: user.id,
        id: payload.taskId,
      },
      data: {
        dueAt: payload.dueAt,
      },
    });

    const row = await prisma.task.findFirst({
      where: {
        userId: user.id,
        id: payload.taskId,
      },
    });

    if (!row) {
      const officeUpdated = await updateOfficeTaskDueAtForUser(user, payload);
      if (officeUpdated) {
        return officeUpdated;
      }
      return null;
    }

    return {
      id: row.id,
      title: row.title,
      description: row.description,
      dueAt: row.dueAt?.toISOString() ?? null,
      status: row.status,
      priority: row.priority,
    };
  } catch (error) {
    if (!isMissingTableError(error)) {
      console.error('update task dueAt error', error);
    }

    const officeUpdated = await updateOfficeTaskDueAtForUser(user, payload);
    if (officeUpdated) {
      return officeUpdated;
    }

    const list = memoryFallback.tasks.get(user.id) ?? [];
    const index = list.findIndex((item) => item.id === payload.taskId);
    if (index < 0) {
      return null;
    }

    const next = [...list];
    next[index] = {
      ...next[index],
      dueAt: payload.dueAt?.toISOString() ?? null,
    };
    memoryFallback.tasks.set(user.id, next);
    return next[index];
  }
}

export async function createToolExecutionLog(input: {
  user: SessionUser;
  conversationId?: string;
  toolName: string;
  params: Prisma.InputJsonValue;
  preview?: Prisma.InputJsonValue;
  requiresConfirmation: boolean;
}) {
  try {
    const row = await prisma.toolExecution.create({
      data: {
        userId: input.user.id,
        conversationId: input.conversationId,
        toolName: input.toolName,
        input: input.params,
        preview: input.preview,
        requiresConfirmation: input.requiresConfirmation,
        status: input.requiresConfirmation ? ToolExecutionStatus.PREVIEW : ToolExecutionStatus.EXECUTED,
      },
    });

    return row.id;
  } catch {
    return crypto.randomUUID();
  }
}

export async function finalizeToolExecution(input: {
  executionId: string;
  userId?: string;
  success: boolean;
  output?: Prisma.InputJsonValue;
  confirmed?: boolean;
}) {
  try {
    if (input.userId) {
      await prisma.toolExecution.updateMany({
        where: {
          id: input.executionId,
          userId: input.userId,
        },
        data: {
          confirmed: input.confirmed ?? false,
          status: input.success ? ToolExecutionStatus.EXECUTED : ToolExecutionStatus.FAILED,
          output: input.output,
          executedAt: new Date(),
        },
      });
      return;
    }

    await prisma.toolExecution.update({
      where: { id: input.executionId },
      data: {
        confirmed: input.confirmed ?? false,
        status: input.success ? ToolExecutionStatus.EXECUTED : ToolExecutionStatus.FAILED,
        output: input.output,
        executedAt: new Date(),
      },
    });
  } catch {
    // fallback no-op
  }
}

export async function writeAuditLog(input: {
  user: SessionUser;
  category: string;
  action: string;
  summary: string;
  entityType?: string;
  entityId?: string;
  details?: Prisma.InputJsonValue;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        userId: input.user.id,
        category: input.category,
        action: input.action,
        summary: input.summary,
        entityType: input.entityType,
        entityId: input.entityId,
        details: input.details,
      },
    });
  } catch {
    const entry: AssistantAuditLogItem = {
      id: crypto.randomUUID(),
      category: input.category,
      action: input.action,
      summary: input.summary,
      createdAt: new Date().toISOString(),
    };
    const list = memoryFallback.audit.get(input.user.id) ?? [];
    list.unshift(entry);
    memoryFallback.audit.set(input.user.id, list);
  }
}

export async function listAuditLogs(user: SessionUser): Promise<AssistantAuditLogItem[]> {
  try {
    const rows = await prisma.auditLog.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return rows.map((row) => ({
      id: row.id,
      category: row.category,
      action: row.action,
      summary: row.summary,
      createdAt: row.createdAt.toISOString(),
    }));
  } catch {
    return memoryFallback.audit.get(user.id) ?? [];
  }
}
