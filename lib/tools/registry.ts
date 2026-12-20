import { calendarExtractTasksTool, calendarTool } from '@/lib/tools/calendar-tool';
import { fileSearchTool } from '@/lib/tools/files-tool';
import { mailSummaryTool } from '@/lib/tools/mail-tool';
import { officeSummaryTool } from '@/lib/tools/office-summary-tool';
import { appNavigateTool } from '@/lib/tools/navigation-tool';
import { sendClientMessageTool } from '@/lib/tools/client-message-tool';
import { supportHandoffTool } from '@/lib/tools/support-tool';
import {
  blockTaskTool,
  completeTaskTool,
  createTaskTool,
  deleteTaskTool,
  listOverdueTasksTool,
  listPriorityTasksTool,
  listTodayTasksTool,
  listUpcomingTasksTool,
  reopenTaskTool,
  rescheduleTaskTool,
  startTaskTool,
  undoBulkTasksTool,
} from '@/lib/tools/tasks-tool';
import type { AssistantTool, ToolContext } from '@/lib/tools/types';

const registry = new Map<string, AssistantTool>([
  [appNavigateTool.name, appNavigateTool],
  [officeSummaryTool.name, officeSummaryTool],
  [mailSummaryTool.name, mailSummaryTool],
  [calendarTool.name, calendarTool],
  [calendarExtractTasksTool.name, calendarExtractTasksTool],
  [createTaskTool.name, createTaskTool],
  [completeTaskTool.name, completeTaskTool],
  [startTaskTool.name, startTaskTool],
  [blockTaskTool.name, blockTaskTool],
  [reopenTaskTool.name, reopenTaskTool],
  [deleteTaskTool.name, deleteTaskTool],
  [rescheduleTaskTool.name, rescheduleTaskTool],
  [listOverdueTasksTool.name, listOverdueTasksTool],
  [listPriorityTasksTool.name, listPriorityTasksTool],
  [listTodayTasksTool.name, listTodayTasksTool],
  [listUpcomingTasksTool.name, listUpcomingTasksTool],
  [undoBulkTasksTool.name, undoBulkTasksTool],
  [fileSearchTool.name, fileSearchTool],
  [sendClientMessageTool.name, sendClientMessageTool],
  [supportHandoffTool.name, supportHandoffTool],
]);

export function getAllTools() {
  return [...registry.values()].map((tool) => ({
    name: tool.name,
    label: tool.label,
    description: tool.description,
    requiresConfirmation: tool.requiresConfirmation,
  }));
}

export function getTool(name: string) {
  return registry.get(name);
}

export function hasToolPermission(context: ToolContext, toolName: string) {
  // İleride rol bazlı kısıtlar burada genişletilebilir.
  if (!context.user.id) {
    return false;
  }

  if (context.user.role === 'client') {
    if (
      toolName.startsWith('tasks.') ||
      toolName === 'clients.message.send' ||
      toolName === 'support.handoff'
    ) {
      return false;
    }
  }

  const restricted = new Set(['mail.send', 'files.delete']);
  if (restricted.has(toolName)) {
    return false;
  }

  return true;
}

export function mapQuickActionToTool(key: string): { toolName: string; params: Record<string, unknown> } | null {
  if (key === 'open_mail_page') {
    return { toolName: 'app.navigate', params: { route: '/dashboard/mail', reason: 'Hızlı komut: Mail aç' } };
  }
  if (key === 'today_summary') {
    return { toolName: 'office.summary', params: {} };
  }
  if (key === 'mail_summary') {
    return { toolName: 'mail.summary', params: {} };
  }
  if (key === 'show_meetings') {
    return { toolName: 'calendar.show', params: {} };
  }
  if (key === 'extract_tasks') {
    return { toolName: 'calendar.extract_tasks', params: {} };
  }
  if (key === 'find_file') {
    return { toolName: 'files.search', params: {} };
  }
  if (key === 'new_task') {
    return { toolName: 'tasks.create', params: {} };
  }
  if (key === 'complete_task') {
    return { toolName: 'tasks.complete', params: {} };
  }
  if (key === 'overdue_tasks') {
    return { toolName: 'tasks.overdue', params: {} };
  }
  if (key === 'priority_tasks') {
    return { toolName: 'tasks.priority', params: {} };
  }
  if (key === 'upcoming_tasks') {
    return { toolName: 'tasks.upcoming', params: { days: 3 } };
  }
  if (key === 'start_task') {
    return { toolName: 'tasks.start', params: {} };
  }
  if (key === 'block_task') {
    return { toolName: 'tasks.block', params: {} };
  }
  if (key === 'reopen_task') {
    return { toolName: 'tasks.reopen', params: {} };
  }
  if (key === 'delete_task') {
    return { toolName: 'tasks.delete', params: {} };
  }
  if (key === 'send_client_message') {
    return { toolName: 'clients.message.send', params: {} };
  }
  if (key === 'context_doc_summary') {
    return { toolName: 'office.summary', params: { focus: 'document' } };
  }
  if (key === 'context_doc_tasks') {
    return { toolName: 'tasks.create', params: { title: 'Dosya bağlamından görev çıkar', source: 'context_doc' } };
  }
  if (key === 'context_mail_priority') {
    return { toolName: 'mail.summary', params: { priorityOnly: true } };
  }
  if (key === 'context_client_message') {
    return { toolName: 'clients.message.send', params: {} };
  }
  if (key === 'handoff_support') {
    return { toolName: 'support.handoff', params: { reason: 'Kullanıcı canlı destek devri talep etti.' } };
  }
  return null;
}
