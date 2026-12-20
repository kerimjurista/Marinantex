import { z } from 'zod';
import { ToolExecutionStatus } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { requireInternalOfficeUser } from '@/lib/office/team-access';

export const runtime = 'nodejs';

const querySchema = z.object({
  days: z.coerce.number().int().min(3).max(30).optional().default(7),
  scope: z.enum(['mine', 'bureau']).optional().default('bureau'),
});

type Scope = 'mine' | 'bureau';

function toDayKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function buildDayRange(days: number) {
  const now = new Date();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));

  const keys: string[] = [];
  for (let index = 0; index < days; index += 1) {
    const day = new Date(start);
    day.setDate(start.getDate() + index);
    keys.push(toDayKey(day));
  }

  return { start, keys };
}

export async function GET(request: Request) {
  const access = await requireInternalOfficeUser();
  if (!access.ok) {
    return Response.json({ error: access.message }, { status: access.status });
  }

  const url = new URL(request.url);
  const parsed = querySchema.safeParse({
    days: url.searchParams.get('days') ?? undefined,
    scope: url.searchParams.get('scope') ?? undefined,
  });
  if (!parsed.success) {
    return Response.json({ error: 'Geçersiz analitik parametresi.' }, { status: 400 });
  }

  const { days } = parsed.data;
  const requestedScope = parsed.data.scope as Scope;

  let scope: Scope = requestedScope;
  let degraded = false;
  let degradedReason = '';

  if (scope === 'bureau' && access.role !== 'lawyer') {
    scope = 'mine';
    degraded = true;
    degradedReason = 'Büro genel görünümü sadece avukat rolüne açıktır.';
  }

  type MemberRow = {
    id: string;
    role: 'lawyer' | 'assistant';
    fullName: string;
  };

  let members: MemberRow[] = [
    {
      id: access.userId,
      role: access.role,
      fullName: 'Ben',
    },
  ];

  if (scope === 'bureau') {
    const { data: profileRows, error: profileError } = await access.supabase
      .from('profiles')
      .select('id, role, full_name')
      .eq('bureau_id', access.bureauId)
      .in('role', ['lawyer', 'assistant']);

    if (profileError) {
      scope = 'mine';
      degraded = true;
      degradedReason = 'Büro profilleri okunamadığı için kişisel görünüme geçildi.';
    } else {
      const mapped = ((profileRows ?? []) as Array<{ id?: string | null; role?: string | null; full_name?: string | null }>)
        .map((row) => ({
          id: typeof row.id === 'string' ? row.id : '',
          role: row.role === 'assistant' ? 'assistant' : row.role === 'lawyer' ? 'lawyer' : null,
          fullName: typeof row.full_name === 'string' && row.full_name.trim().length > 0 ? row.full_name.trim() : '',
        }))
        .filter((row): row is { id: string; role: 'lawyer' | 'assistant'; fullName: string } => row.id.length > 0 && row.role !== null)
        .map((row) => ({
          id: row.id,
          role: row.role,
          fullName: row.fullName.length > 0 ? row.fullName : row.role === 'lawyer' ? 'Avukat' : 'Asistan',
        }));

      if (mapped.length > 0) {
        members = mapped;
      } else {
        scope = 'mine';
        degraded = true;
        degradedReason = 'Büro kapsamındaki kullanıcılar bulunamadı.';
      }
    }
  }

  const userIds = [...new Set(members.map((item) => item.id))];
  const memberById = new Map(members.map((item) => [item.id, item]));
  const { start, keys } = buildDayRange(days);

  const analytics = await Promise.all([
    prisma.toolExecution.findMany({
      where: {
        userId: { in: userIds },
        createdAt: { gte: start },
      },
      select: {
        userId: true,
        toolName: true,
        status: true,
        createdAt: true,
      },
      take: 7000,
    }),
    prisma.auditLog.findMany({
      where: {
        userId: { in: userIds },
        category: 'assistant_feedback',
        createdAt: { gte: start },
      },
      select: {
        userId: true,
        action: true,
        createdAt: true,
      },
      take: 7000,
    }),
  ]).catch(() => null);
  if (!analytics) return Response.json({error:'İstatistik hizmeti şu anda kullanılamıyor.'}, {status:503});
  const [executions, feedbackLogs] = analytics;

  const toolStatsMap = new Map<string, { count: number; success: number; failed: number }>();
  const dailyMap = new Map<string, { toolRuns: number; failed: number; useful: number; notUseful: number }>();
  const userStatsMap = new Map<string, { toolRuns: number; failed: number; useful: number; notUseful: number }>();

  for (const key of keys) {
    dailyMap.set(key, { toolRuns: 0, failed: 0, useful: 0, notUseful: 0 });
  }

  for (const member of members) {
    userStatsMap.set(member.id, { toolRuns: 0, failed: 0, useful: 0, notUseful: 0 });
  }

  for (const execution of executions) {
    const toolStats = toolStatsMap.get(execution.toolName) ?? { count: 0, success: 0, failed: 0 };
    toolStats.count += 1;
    if (execution.status === ToolExecutionStatus.EXECUTED) {
      toolStats.success += 1;
    }
    if (execution.status === ToolExecutionStatus.FAILED) {
      toolStats.failed += 1;
    }
    toolStatsMap.set(execution.toolName, toolStats);

    const key = toDayKey(execution.createdAt);
    const day = dailyMap.get(key);
    if (day) {
      day.toolRuns += 1;
      if (execution.status === ToolExecutionStatus.FAILED) {
        day.failed += 1;
      }
    }

    const userStats = userStatsMap.get(execution.userId) ?? { toolRuns: 0, failed: 0, useful: 0, notUseful: 0 };
    userStats.toolRuns += 1;
    if (execution.status === ToolExecutionStatus.FAILED) {
      userStats.failed += 1;
    }
    userStatsMap.set(execution.userId, userStats);
  }

  for (const feedback of feedbackLogs) {
    const key = toDayKey(feedback.createdAt);
    const day = dailyMap.get(key);
    const userStats = userStatsMap.get(feedback.userId) ?? { toolRuns: 0, failed: 0, useful: 0, notUseful: 0 };

    if (feedback.action === 'useful') {
      if (day) {
        day.useful += 1;
      }
      userStats.useful += 1;
    } else if (feedback.action === 'not_useful') {
      if (day) {
        day.notUseful += 1;
      }
      userStats.notUseful += 1;
    }

    userStatsMap.set(feedback.userId, userStats);
  }

  const toolSuccess = executions.filter((item) => item.status === ToolExecutionStatus.EXECUTED).length;
  const toolFailed = executions.filter((item) => item.status === ToolExecutionStatus.FAILED).length;
  const pendingConfirmations = executions.filter((item) => item.status === ToolExecutionStatus.PREVIEW).length;
  const feedbackUseful = feedbackLogs.filter((item) => item.action === 'useful').length;
  const feedbackNotUseful = feedbackLogs.filter((item) => item.action === 'not_useful').length;

  const topTools = [...toolStatsMap.entries()]
    .sort((left, right) => right[1].count - left[1].count)
    .slice(0, 10)
    .map(([toolName, stats]) => ({
      toolName,
      count: stats.count,
      successRate: stats.count > 0 ? Math.round((stats.success / stats.count) * 100) : 0,
    }));

  const users = [...userStatsMap.entries()]
    .map(([userId, stats]) => {
      const member = memberById.get(userId);
      return {
        userId,
        displayName: member?.fullName ?? 'Kullanıcı',
        role: member?.role ?? 'assistant',
        toolRuns: stats.toolRuns,
        failed: stats.failed,
        useful: stats.useful,
        notUseful: stats.notUseful,
      };
    })
    .sort((left, right) => right.toolRuns - left.toolRuns)
    .slice(0, 12);

  const activeUsers = users.filter((item) => item.toolRuns > 0 || item.useful > 0 || item.notUseful > 0).length;

  const daily = keys.map((key) => ({
    date: key,
    toolRuns: dailyMap.get(key)?.toolRuns ?? 0,
    failed: dailyMap.get(key)?.failed ?? 0,
    useful: dailyMap.get(key)?.useful ?? 0,
    notUseful: dailyMap.get(key)?.notUseful ?? 0,
  }));

  return Response.json({
    periodDays: days,
    viewerRole: access.role,
    requestedScope,
    scope,
    degraded,
    degradedReason: degraded ? degradedReason : undefined,
    totals: {
      usersInScope: userIds.length,
      activeUsers,
      toolRuns: executions.length,
      toolSuccess,
      toolFailed,
      pendingConfirmations,
      feedbackUseful,
      feedbackNotUseful,
    },
    topTools,
    users,
    daily,
  });
}
