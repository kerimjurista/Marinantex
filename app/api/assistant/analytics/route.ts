import { z } from 'zod';
import { ToolExecutionStatus } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import { getSessionUser } from '@/lib/auth/session';

export const runtime = 'nodejs';

const querySchema = z.object({
  days: z.coerce.number().int().min(3).max(30).optional().default(7),
});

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
    const item = new Date(start);
    item.setDate(start.getDate() + index);
    keys.push(toDayKey(item));
  }

  return {
    now,
    start,
    keys,
  };
}

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return Response.json({ error: 'Oturum doğrulanamadı.' }, { status: 401 });
  }

  const url = new URL(request.url);
  const parsed = querySchema.safeParse({
    days: url.searchParams.get('days') ?? undefined,
  });
  if (!parsed.success) {
    return Response.json({ error: 'Geçersiz analitik parametresi.' }, { status: 400 });
  }

  const periodDays = parsed.data.days;
  const { start, keys } = buildDayRange(periodDays);

  const [executions, feedbackLogs] = await Promise.all([
    prisma.toolExecution.findMany({
      where: {
        userId: user.id,
        createdAt: {
          gte: start,
        },
      },
      select: {
        toolName: true,
        status: true,
        createdAt: true,
      },
      take: 3000,
    }),
    prisma.auditLog.findMany({
      where: {
        userId: user.id,
        category: 'assistant_feedback',
        createdAt: {
          gte: start,
        },
      },
      select: {
        action: true,
        createdAt: true,
      },
      take: 3000,
    }),
  ]);

  const toolCountMap = new Map<string, number>();
  for (const execution of executions) {
    toolCountMap.set(execution.toolName, (toolCountMap.get(execution.toolName) ?? 0) + 1);
  }

  const dailyMap = new Map<string, { toolRuns: number; failed: number; useful: number; notUseful: number }>();
  for (const key of keys) {
    dailyMap.set(key, { toolRuns: 0, failed: 0, useful: 0, notUseful: 0 });
  }

  for (const execution of executions) {
    const key = toDayKey(execution.createdAt);
    const slot = dailyMap.get(key);
    if (!slot) {
      continue;
    }
    slot.toolRuns += 1;
    if (execution.status === ToolExecutionStatus.FAILED) {
      slot.failed += 1;
    }
  }

  for (const feedback of feedbackLogs) {
    const key = toDayKey(feedback.createdAt);
    const slot = dailyMap.get(key);
    if (!slot) {
      continue;
    }
    if (feedback.action === 'useful') {
      slot.useful += 1;
    } else if (feedback.action === 'not_useful') {
      slot.notUseful += 1;
    }
  }

  const toolSuccess = executions.filter((item) => item.status === ToolExecutionStatus.EXECUTED).length;
  const toolFailed = executions.filter((item) => item.status === ToolExecutionStatus.FAILED).length;
  const pendingConfirmations = executions.filter((item) => item.status === ToolExecutionStatus.PREVIEW).length;
  const feedbackUseful = feedbackLogs.filter((item) => item.action === 'useful').length;
  const feedbackNotUseful = feedbackLogs.filter((item) => item.action === 'not_useful').length;

  const topTools = [...toolCountMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([toolName, count]) => ({
      toolName,
      count,
    }));

  const daily = keys.map((key) => ({
    date: key,
    toolRuns: dailyMap.get(key)?.toolRuns ?? 0,
    failed: dailyMap.get(key)?.failed ?? 0,
    useful: dailyMap.get(key)?.useful ?? 0,
    notUseful: dailyMap.get(key)?.notUseful ?? 0,
  }));

  return Response.json({
    periodDays,
    totals: {
      toolRuns: executions.length,
      toolSuccess,
      toolFailed,
      pendingConfirmations,
      feedbackUseful,
      feedbackNotUseful,
    },
    topTools,
    daily,
  });
}
