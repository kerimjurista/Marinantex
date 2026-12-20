import { z } from 'zod';
import {
  createTaskForUser,
  deleteTasksForUser,
  listTasksForUser,
  updateTaskDueAtForUser,
  updateTaskStatusForUser,
} from '@/lib/assistant/repository';
import type { AssistantTool, ToolExecutionInput } from '@/lib/tools/types';

const createTaskSchema = z.object({
  title: z.string().min(1).max(220),
  description: z.string().max(1200).optional(),
  dueAt: z.string().datetime().optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
});

export const createTaskTool: AssistantTool = {
  name: 'tasks.create',
  label: 'Yeni görev oluştur',
  description: 'Kullanıcı adına yeni görev oluşturur.',
  requiresConfirmation: false,
  async preview(input: ToolExecutionInput) {
    const fallbackTitle =
      typeof input.params.message === 'string' && input.params.message.trim().length > 1
        ? input.params.message.trim().slice(0, 80)
        : 'Yeni görev';

    const parsed = createTaskSchema.parse({
      title: String(input.params.title ?? fallbackTitle),
      description: typeof input.params.description === 'string' ? input.params.description : undefined,
      dueAt: typeof input.params.dueAt === 'string' ? input.params.dueAt : undefined,
      priority: typeof input.params.priority === 'string' ? input.params.priority.toUpperCase() : undefined,
    });

    return {
      summary: 'Görev kaydı hazırlanıyor ve veritabanına yazılacak.',
      preview: {
        title: parsed.title,
        description: parsed.description ?? null,
        dueAt: parsed.dueAt ?? null,
        priority: parsed.priority ?? 'MEDIUM',
      },
      requiresConfirmation: false,
    };
  },
  async run(input: ToolExecutionInput) {
    const fallbackTitle =
      typeof input.params.message === 'string' && input.params.message.trim().length > 1
        ? input.params.message.trim().slice(0, 80)
        : 'Yeni görev';

    const parsed = createTaskSchema.parse({
      title: String(input.params.title ?? fallbackTitle),
      description: typeof input.params.description === 'string' ? input.params.description : undefined,
      dueAt: typeof input.params.dueAt === 'string' ? input.params.dueAt : undefined,
      priority: typeof input.params.priority === 'string' ? input.params.priority.toUpperCase() : undefined,
    });

    const created = await createTaskForUser(input.context.user, {
      title: parsed.title,
      description: parsed.description,
      dueAt: parsed.dueAt ? new Date(parsed.dueAt) : null,
      priority: parsed.priority,
    });

    return {
      summary: `"${created.title}" görevi oluşturuldu.`,
      output: {
        task: created,
        undo: {
          toolName: 'tasks.undo_bulk',
          params: {
            taskIds: [created.id],
          },
          label: 'Görevi geri al',
          expiresInSec: 20,
        },
      },
    };
  },
};

export const listOverdueTasksTool: AssistantTool = {
  name: 'tasks.overdue',
  label: 'Geciken işleri listele',
  description: 'Vadesi geçen açık görevleri listeler.',
  requiresConfirmation: false,
  async preview(input: ToolExecutionInput) {
    const tasks = await listTasksForUser(input.context.user);
    const now = input.context.now.getTime();
    const overdue = tasks.filter((task) => {
      if (!task.dueAt) return false;
      const due = Date.parse(task.dueAt);
      if (!Number.isFinite(due)) return false;
      return due < now && task.status !== 'DONE';
    });

    return {
      summary: `${overdue.length} geciken görev bulundu.`,
      preview: { overdue },
      requiresConfirmation: false,
    };
  },
  async run(input: ToolExecutionInput) {
    const preview = await this.preview(input);
    return {
      summary: preview.summary,
      output: preview.preview,
    };
  },
};

export const listTodayTasksTool: AssistantTool = {
  name: 'tasks.today',
  label: 'Bugünkü görevleri listele',
  description: 'Bugün için planlanan görevleri listeler.',
  requiresConfirmation: false,
  async preview(input: ToolExecutionInput) {
    const tasks = await listTasksForUser(input.context.user);
    const dayStart = new Date(input.context.now);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);

    const today = tasks.filter((task) => {
      if (!task.dueAt) return false;
      const due = Date.parse(task.dueAt);
      return Number.isFinite(due) && due >= dayStart.getTime() && due < dayEnd.getTime();
    });

    return {
      summary: `${today.length} görev bugün için planlı.`,
      preview: { tasks: today },
      requiresConfirmation: false,
    };
  },
  async run(input: ToolExecutionInput) {
    const preview = await this.preview(input);
    return {
      summary: preview.summary,
      output: preview.preview,
    };
  },
};

const undoBulkSchema = z.object({
  taskIds: z.array(z.string().uuid()).min(1).max(20),
});

const taskCompleteSchema = z.object({
  taskId: z.string().uuid().optional(),
  query: z.string().min(1).max(220).optional(),
});

const priorityListSchema = z.object({
  limit: z.number().int().min(1).max(50).optional(),
});

const upcomingListSchema = z.object({
  limit: z.number().int().min(1).max(50).optional(),
  days: z.number().int().min(1).max(30).optional(),
});

const taskDeleteSchema = z.object({
  taskId: z.string().uuid().optional(),
  query: z.string().min(1).max(220).optional(),
});

const taskRescheduleSchema = z.object({
  taskId: z.string().uuid().optional(),
  query: z.string().min(1).max(220).optional(),
  dueAt: z.string().datetime().optional(),
});

function normalizeText(value: string) {
  return value
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getCompletionCandidates(
  tasks: Array<{ id: string; title: string; status: string }>,
  query?: string,
) {
  const openTasks = tasks.filter((task) => task.status !== 'DONE');
  if (!query || query.trim().length === 0) {
    return openTasks.slice(0, 5);
  }

  const normalizedQuery = normalizeText(query);
  return openTasks.filter((task) => normalizeText(task.title).includes(normalizedQuery)).slice(0, 5);
}

function getTaskCandidates(
  tasks: Array<{ id: string; title: string; status: string }>,
  options: { taskId?: string; query?: string; includeDone?: boolean; limit?: number },
) {
  const source = options.includeDone ? tasks : tasks.filter((task) => task.status !== 'DONE');
  if (options.taskId) {
    return source.filter((task) => task.id === options.taskId).slice(0, 1);
  }

  const query = options.query?.trim();
  if (!query) {
    return source.slice(0, options.limit ?? 5);
  }

  const normalizedQuery = normalizeText(query);
  return source
    .filter((task) => normalizeText(task.title).includes(normalizedQuery))
    .slice(0, options.limit ?? 5);
}

export const undoBulkTasksTool: AssistantTool = {
  name: 'tasks.undo_bulk',
  label: 'Görev işlemini geri al',
  description: 'Asistanın oluşturduğu görevleri geri alır.',
  requiresConfirmation: false,
  async preview(input: ToolExecutionInput) {
    const parsed = undoBulkSchema.parse({
      taskIds: Array.isArray(input.params.taskIds) ? input.params.taskIds : [],
    });
    return {
      summary: `${parsed.taskIds.length} görev geri alınmaya hazırlanıyor.`,
      preview: {
        taskIds: parsed.taskIds,
      },
      requiresConfirmation: false,
    };
  },
  async run(input: ToolExecutionInput) {
    const parsed = undoBulkSchema.parse({
      taskIds: Array.isArray(input.params.taskIds) ? input.params.taskIds : [],
    });
    const deletedCount = await deleteTasksForUser(input.context.user, parsed.taskIds);
    return {
      summary: `${deletedCount} görev geri alındı.`,
      output: {
        deletedCount,
      },
    };
  },
};

export const listPriorityTasksTool: AssistantTool = {
  name: 'tasks.priority',
  label: 'Öncelikli görevleri listele',
  description: 'Açık ve yüksek öncelikli görevleri listeler.',
  requiresConfirmation: false,
  async preview(input: ToolExecutionInput) {
    const parsed = priorityListSchema.parse({
      limit: typeof input.params.limit === 'number' ? input.params.limit : undefined,
    });

    const tasks = await listTasksForUser(input.context.user);
    const limit = parsed.limit ?? 8;
    const priorityTasks = tasks
      .filter((task) => task.status !== 'DONE' && (task.priority === 'HIGH' || task.priority === 'URGENT'))
      .slice(0, limit);

    return {
      summary: `${priorityTasks.length} öncelikli görev bulundu.`,
      preview: { tasks: priorityTasks },
      requiresConfirmation: false,
    };
  },
  async run(input: ToolExecutionInput) {
    const preview = await this.preview(input);
    return {
      summary: preview.summary,
      output: preview.preview,
    };
  },
};

export const completeTaskTool: AssistantTool = {
  name: 'tasks.complete',
  label: 'Görevi tamamla',
  description: 'Görevi tamamlandı olarak işaretler.',
  requiresConfirmation: true,
  async preview(input: ToolExecutionInput) {
    const parsed = taskCompleteSchema.parse({
      taskId: typeof input.params.taskId === 'string' ? input.params.taskId : undefined,
      query: typeof input.params.query === 'string' ? input.params.query : undefined,
    });

    const tasks = await listTasksForUser(input.context.user);
    const candidates = parsed.taskId
      ? tasks.filter((task) => task.id === parsed.taskId && task.status !== 'DONE').slice(0, 1)
      : getCompletionCandidates(tasks, parsed.query);

    if (candidates.length === 0) {
      return {
        summary: 'Tamamlanacak uygun görev bulunamadı.',
        preview: { candidates: [] },
        requiresConfirmation: true,
      };
    }

    return {
      summary: `"${candidates[0].title}" görevi tamamlandı olarak işaretlenecek.`,
      preview: { candidates },
      requiresConfirmation: true,
    };
  },
  async run(input: ToolExecutionInput) {
    const parsed = taskCompleteSchema.parse({
      taskId: typeof input.params.taskId === 'string' ? input.params.taskId : undefined,
      query: typeof input.params.query === 'string' ? input.params.query : undefined,
    });

    const tasks = await listTasksForUser(input.context.user);
    const candidates = parsed.taskId
      ? tasks.filter((task) => task.id === parsed.taskId && task.status !== 'DONE').slice(0, 1)
      : getCompletionCandidates(tasks, parsed.query);

    const target = candidates[0];
    if (!target) {
      throw new Error('Tamamlanacak görev bulunamadı.');
    }

    const updated = await updateTaskStatusForUser(input.context.user, {
      taskId: target.id,
      status: 'DONE',
    });

    if (!updated) {
      throw new Error('Görev durumu güncellenemedi.');
    }

    return {
      summary: `"${updated.title}" görevi tamamlandı olarak işaretlendi.`,
      output: {
        task: updated,
      },
    };
  },
};

function buildStatusChangeTool(config: {
  name: 'tasks.start' | 'tasks.block' | 'tasks.reopen';
  label: string;
  description: string;
  status: 'IN_PROGRESS' | 'BLOCKED' | 'TODO';
  summaryVerb: string;
}) {
  const tool: AssistantTool = {
    name: config.name,
    label: config.label,
    description: config.description,
    requiresConfirmation: false,
    async preview(input: ToolExecutionInput) {
      const parsed = taskCompleteSchema.parse({
        taskId: typeof input.params.taskId === 'string' ? input.params.taskId : undefined,
        query: typeof input.params.query === 'string' ? input.params.query : undefined,
      });

      const tasks = await listTasksForUser(input.context.user);
      const candidates = getTaskCandidates(tasks, {
        taskId: parsed.taskId,
        query: parsed.query,
        includeDone: true,
        limit: 5,
      });

      if (candidates.length === 0) {
        return {
          summary: 'Güncellenecek görev bulunamadı.',
          preview: { candidates: [] },
          requiresConfirmation: false,
        };
      }

      return {
        summary: `"${candidates[0].title}" görevi ${config.summaryVerb}.`,
        preview: { candidates },
        requiresConfirmation: false,
      };
    },
    async run(input: ToolExecutionInput) {
      const parsed = taskCompleteSchema.parse({
        taskId: typeof input.params.taskId === 'string' ? input.params.taskId : undefined,
        query: typeof input.params.query === 'string' ? input.params.query : undefined,
      });

      const tasks = await listTasksForUser(input.context.user);
      const target = getTaskCandidates(tasks, {
        taskId: parsed.taskId,
        query: parsed.query,
        includeDone: true,
        limit: 1,
      })[0];
      if (!target) {
        throw new Error('Güncellenecek görev bulunamadı.');
      }

      const updated = await updateTaskStatusForUser(input.context.user, {
        taskId: target.id,
        status: config.status,
      });
      if (!updated) {
        throw new Error('Görev durumu güncellenemedi.');
      }

      return {
        summary: `"${updated.title}" görevi ${config.summaryVerb}.`,
        output: {
          task: updated,
        },
      };
    },
  };

  return tool;
}

export const startTaskTool = buildStatusChangeTool({
  name: 'tasks.start',
  label: 'Görevi başlat',
  description: 'Görevi çalışılıyor olarak günceller.',
  status: 'IN_PROGRESS',
  summaryVerb: 'başlatıldı',
});

export const blockTaskTool = buildStatusChangeTool({
  name: 'tasks.block',
  label: 'Görevi engelle',
  description: 'Görevi engelli durumuna çeker.',
  status: 'BLOCKED',
  summaryVerb: 'engelli duruma alındı',
});

export const reopenTaskTool = buildStatusChangeTool({
  name: 'tasks.reopen',
  label: 'Görevi yeniden aç',
  description: 'Görevi tekrar yapılacaklara alır.',
  status: 'TODO',
  summaryVerb: 'yeniden açıldı',
});

export const listUpcomingTasksTool: AssistantTool = {
  name: 'tasks.upcoming',
  label: 'Yaklaşan görevleri listele',
  description: 'Önümüzdeki günlerdeki görevleri listeler.',
  requiresConfirmation: false,
  async preview(input: ToolExecutionInput) {
    const parsed = upcomingListSchema.parse({
      limit: typeof input.params.limit === 'number' ? input.params.limit : undefined,
      days: typeof input.params.days === 'number' ? input.params.days : undefined,
    });

    const tasks = await listTasksForUser(input.context.user);
    const now = input.context.now.getTime();
    const dayRange = (parsed.days ?? 3) * 24 * 60 * 60 * 1000;
    const end = now + dayRange;
    const limit = parsed.limit ?? 10;

    const upcoming = tasks
      .filter((task) => task.status !== 'DONE' && task.dueAt)
      .filter((task) => {
        const due = Date.parse(task.dueAt as string);
        return Number.isFinite(due) && due >= now && due <= end;
      })
      .sort((a, b) => {
        const dueA = Date.parse(a.dueAt as string);
        const dueB = Date.parse(b.dueAt as string);
        return dueA - dueB;
      })
      .slice(0, limit);

    return {
      summary: `${upcoming.length} yaklaşan görev bulundu.`,
      preview: {
        days: parsed.days ?? 3,
        tasks: upcoming,
      },
      requiresConfirmation: false,
    };
  },
  async run(input: ToolExecutionInput) {
    const preview = await this.preview(input);
    return {
      summary: preview.summary,
      output: preview.preview,
    };
  },
};

export const deleteTaskTool: AssistantTool = {
  name: 'tasks.delete',
  label: 'Görevi sil',
  description: 'Görevi sistemden siler.',
  requiresConfirmation: true,
  async preview(input: ToolExecutionInput) {
    const parsed = taskDeleteSchema.parse({
      taskId: typeof input.params.taskId === 'string' ? input.params.taskId : undefined,
      query: typeof input.params.query === 'string' ? input.params.query : undefined,
    });

    const tasks = await listTasksForUser(input.context.user);
    const target = getTaskCandidates(tasks, {
      taskId: parsed.taskId,
      query: parsed.query,
      includeDone: true,
      limit: 1,
    })[0];

    if (!target) {
      return {
        summary: 'Silinecek görev bulunamadı.',
        preview: { candidates: [] },
        requiresConfirmation: true,
      };
    }

    return {
      summary: `"${target.title}" görevi silinmek üzere hazır.`,
      preview: { task: target },
      requiresConfirmation: true,
    };
  },
  async run(input: ToolExecutionInput) {
    const parsed = taskDeleteSchema.parse({
      taskId: typeof input.params.taskId === 'string' ? input.params.taskId : undefined,
      query: typeof input.params.query === 'string' ? input.params.query : undefined,
    });

    const tasks = await listTasksForUser(input.context.user);
    const target = getTaskCandidates(tasks, {
      taskId: parsed.taskId,
      query: parsed.query,
      includeDone: true,
      limit: 1,
    })[0];

    if (!target) {
      throw new Error('Silinecek görev bulunamadı.');
    }

    const deletedCount = await deleteTasksForUser(input.context.user, [target.id]);
    if (deletedCount === 0) {
      throw new Error('Görev silinemedi.');
    }

    return {
      summary: `"${target.title}" görevi silindi.`,
      output: {
        deletedCount,
        deletedTaskId: target.id,
      },
    };
  },
};

export const rescheduleTaskTool: AssistantTool = {
  name: 'tasks.reschedule',
  label: 'Görevi yeniden planla',
  description: 'Görevin tarihini günceller.',
  requiresConfirmation: true,
  async preview(input: ToolExecutionInput) {
    const parsed = taskRescheduleSchema.parse({
      taskId: typeof input.params.taskId === 'string' ? input.params.taskId : undefined,
      query: typeof input.params.query === 'string' ? input.params.query : undefined,
      dueAt: typeof input.params.dueAt === 'string' ? input.params.dueAt : undefined,
    });

    if (!parsed.dueAt) {
      return {
        summary: 'Yeni tarih bilgisi gerekli. Örn: 2026-04-05T09:00:00.000Z',
        preview: { missing: 'dueAt' },
        requiresConfirmation: true,
      };
    }

    const tasks = await listTasksForUser(input.context.user);
    const target = getTaskCandidates(tasks, {
      taskId: parsed.taskId,
      query: parsed.query,
      includeDone: true,
      limit: 1,
    })[0];

    if (!target) {
      return {
        summary: 'Tarihi güncellenecek görev bulunamadı.',
        preview: { candidates: [] },
        requiresConfirmation: true,
      };
    }

    return {
      summary: `"${target.title}" görevi ${new Date(parsed.dueAt).toLocaleString('tr-TR')} tarihine taşınacak.`,
      preview: {
        task: target,
        nextDueAt: parsed.dueAt,
      },
      requiresConfirmation: true,
    };
  },
  async run(input: ToolExecutionInput) {
    const parsed = taskRescheduleSchema.parse({
      taskId: typeof input.params.taskId === 'string' ? input.params.taskId : undefined,
      query: typeof input.params.query === 'string' ? input.params.query : undefined,
      dueAt: typeof input.params.dueAt === 'string' ? input.params.dueAt : undefined,
    });

    if (!parsed.dueAt) {
      throw new Error('Yeni tarih bilgisi eksik.');
    }

    const tasks = await listTasksForUser(input.context.user);
    const target = getTaskCandidates(tasks, {
      taskId: parsed.taskId,
      query: parsed.query,
      includeDone: true,
      limit: 1,
    })[0];

    if (!target) {
      throw new Error('Tarihi güncellenecek görev bulunamadı.');
    }

    const updated = await updateTaskDueAtForUser(input.context.user, {
      taskId: target.id,
      dueAt: new Date(parsed.dueAt),
    });

    if (!updated) {
      throw new Error('Görev tarihi güncellenemedi.');
    }

    return {
      summary: `"${updated.title}" görevi ${new Date(parsed.dueAt).toLocaleString('tr-TR')} tarihine taşındı.`,
      output: {
        task: updated,
      },
    };
  },
};
