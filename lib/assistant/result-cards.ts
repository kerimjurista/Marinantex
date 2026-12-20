import type { AssistantResultCard, AssistantResultTaskItem } from '@/types/assistant';

function normalizeTaskItem(value: unknown): AssistantResultTaskItem | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.id !== 'string' || typeof candidate.title !== 'string') {
    return null;
  }

  return {
    id: candidate.id,
    title: candidate.title,
    status: typeof candidate.status === 'string' ? candidate.status : undefined,
    priority: typeof candidate.priority === 'string' ? candidate.priority : undefined,
    dueAt: typeof candidate.dueAt === 'string' || candidate.dueAt === null ? candidate.dueAt : undefined,
  };
}

function normalizeTaskArray(value: unknown) {
  if (!Array.isArray(value)) {
    return [] as AssistantResultTaskItem[];
  }
  return value.map(normalizeTaskItem).filter((item): item is AssistantResultTaskItem => Boolean(item)).slice(0, 8);
}

export function extractAssistantResultCardsFromOutput(output: unknown): AssistantResultCard[] {
  if (typeof output !== 'object' || output === null) {
    return [];
  }

  const root = output as Record<string, unknown>;
  const cards: AssistantResultCard[] = [];

  const tasks = normalizeTaskArray(root.tasks);
  if (tasks.length > 0) {
    cards.push({
      type: 'task_list',
      title: 'Görevler',
      tasks,
    });
  }

  const overdue = normalizeTaskArray(root.overdue);
  if (overdue.length > 0) {
    cards.push({
      type: 'task_list',
      title: 'Geciken Görevler',
      tasks: overdue,
    });
  }

  const task = normalizeTaskItem(root.task);
  if (task) {
    cards.push({
      type: 'task_list',
      title: 'Oluşturulan Görev',
      tasks: [task],
    });
  }

  return cards.slice(0, 3);
}
