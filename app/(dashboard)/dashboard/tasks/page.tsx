'use client';
import {OfficeRecord} from '@/components/dashboard/office-file';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useGuest, WorkspaceLink as Link } from '@/components/guest/context';
import type { Route } from 'next';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDateTR, istanbulDate } from '@/lib/date';
import { fetchDashboardCases } from '@/lib/queries';

type TaskType =
  | 'follow_up'
  | 'petition_drafting'
  | 'contract_review'
  | 'precedent_research'
  | 'hearing_preparation'
  | 'client_meeting'
  | 'service_tracking'
  | 'uyap_control';

type TaskDeadlineType =
  | 'due_date'
  | 'objection_deadline'
  | 'response_deadline'
  | 'hearing_date'
  | 'service_control';
type TaskRiskLevel = 'low' | 'medium' | 'critical';
type TaskConfidentiality = 'team' | 'restricted';
type TaskEntryMode = 'quick' | 'smart';

type TaskDocumentItem = {
  id: string;
  publicRefCode: string;
  fileName: string;
};

type TaskListItem = {
  id: string;
  caseId: string | null;
  caseTitle: string | null;
  title: string;
  description: string | null;
  status: 'open' | 'in_progress' | 'done';
  priority: 'low' | 'normal' | 'high';
  assignedTo: string | null;
  assignedName: string | null;
  dueAt: string | null;
  createdAt: string;
  updatedAt: string;
  taskType: TaskType;
  deadlineType: TaskDeadlineType;
  riskLevel: TaskRiskLevel;
  confidentiality: TaskConfidentiality;
};

type TeamMemberItem = {
  id: string;
  fullName: string | null;
  role: 'lawyer' | 'assistant';
  isCurrentUser: boolean;
};

type TaskAiAssistPayload = {
  subtasks: string[];
  missingFields: string[];
  reminderSuggestion: string;
  templateSuggestion: string;
  suggestedPriority: 'low' | 'normal' | 'high';
  suggestedRiskLevel: TaskRiskLevel;
  suggestedDeadlineType: TaskDeadlineType;
  model?: {
    provider: string;
    id: string;
  };
};

const TASK_TYPE_OPTIONS: Array<{ value: TaskType; label: string }> = [
  { value: 'follow_up', label: '' },
  { value: 'petition_drafting', label: 'Dilekçe Hazırlama' },
  { value: 'contract_review', label: 'Sözleşme İnceleme' },
  { value: 'precedent_research', label: 'İçtihat Araştırması' },
  { value: 'hearing_preparation', label: 'Duruşma Hazırlığı' },
  { value: 'client_meeting', label: 'Müvekkil Görüşmesi' },
  { value: 'service_tracking', label: 'Tebligat Takibi' },
  { value: 'uyap_control', label: 'UYAP / Mahkeme Kontrolü' },
];

const TASK_DEADLINE_TYPE_OPTIONS: Array<{ value: TaskDeadlineType; label: string }> = [
  { value: 'due_date', label: 'Genel Son Tarih' },
  { value: 'objection_deadline', label: 'İtiraz Süresi' },
  { value: 'response_deadline', label: 'Cevap Süresi' },
  { value: 'hearing_date', label: 'Duruşma Tarihi' },
  { value: 'service_control', label: 'Tebligat Kontrol Tarihi' },
];

function getStatusLabel(status: TaskListItem['status']) {
  if (status === 'open') return 'Açık';
  if (status === 'in_progress') return 'Devam Ediyor';
  return 'Tamamlandı';
}

function getStatusVariant(status: TaskListItem['status']): 'blue' | 'orange' | 'muted' {
  if (status === 'open') return 'blue';
  if (status === 'in_progress') return 'orange';
  return 'muted';
}

function getPriorityLabel(priority: TaskListItem['priority']) {
  if (priority === 'high') return 'Acil';
  if (priority === 'low') return 'Düşük';
  return 'Normal';
}

function getPriorityVariant(priority: TaskListItem['priority']): 'critical' | 'blue' | 'success' {
  if (priority === 'high') return 'critical';
  if (priority === 'low') return 'success';
  return 'blue';
}

function isTaskOverdue(task: TaskListItem) {
  if (task.status === 'done' || !task.dueAt) return false;
  const dueAtTs = new Date(task.dueAt).getTime();
  if (!Number.isFinite(dueAtTs)) return false;
  return dueAtTs < Date.now();
}

async function fetchDashboardTasks(
  request: (url: string, init?: RequestInit) => Promise<Response>,
): Promise<{ items: TaskListItem[] }> {
  const response = await request('/api/dashboard/tasks', { cache: 'no-store' });
  const payload = (await response.json()) as { items?: TaskListItem[]; error?: string };
  if (!response.ok) {
    throw new Error(payload.error ?? 'Görevler alınamadı.');
  }
  return {
    items: payload.items ?? [],
  };
}

function DashboardTasksPageContent() {
  const guest = useGuest();
  const request = guest?.request ?? fetch;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const safePathname = pathname ?? '/dashboard/tasks';
  const handledQuickTaskSearchRef = useRef<string | null>(null);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TaskListItem['status']>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskListItem['priority']>('all');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [entryMode, setEntryMode] = useState<TaskEntryMode>('quick');
  const [modalOpen, setModalOpen] = useState(false);
  const [change, setChange] = useState<{task: TaskListItem; remove: boolean; title:string} | null>(null);
  const [changeError,setChangeError] = useState('');
  const [updating, setUpdating] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [taskCaseId, setTaskCaseId] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [taskPriority, setTaskPriority] = useState<'low' | 'normal' | 'high'>('normal');
  const [taskType, setTaskType] = useState<TaskType>('follow_up');
  const [taskDeadlineType, setTaskDeadlineType] = useState<TaskDeadlineType>('due_date');
  const [taskRiskLevel, setTaskRiskLevel] = useState<TaskRiskLevel>('medium');
  const [taskConfidentiality, setTaskConfidentiality] = useState<TaskConfidentiality>('team');
  const [taskCourt, setTaskCourt] = useState('');
  const [taskCourtFileNo, setTaskCourtFileNo] = useState('');
  const [taskOpponent, setTaskOpponent] = useState('');
  const [taskReferenceInput, setTaskReferenceInput] = useState('');
  const [taskAttachmentNotes, setTaskAttachmentNotes] = useState('');
  const [taskDueAt, setTaskDueAt] = useState('');
  const [taskAssignedTo, setTaskAssignedTo] = useState('');

  const [taskAiSubtasks, setTaskAiSubtasks] = useState<string[]>([]);
  const [taskAiMissingFields, setTaskAiMissingFields] = useState<string[]>([]);
  const [taskAiReminder, setTaskAiReminder] = useState('');
  const [taskAiTemplate, setTaskAiTemplate] = useState('');
  const [taskAiModel, setTaskAiModel] = useState<{ provider: string; id: string } | null>(null);
  const [isGeneratingTaskAssist, setIsGeneratingTaskAssist] = useState(false);

  const [taskDocuments, setTaskDocuments] = useState<TaskDocumentItem[]>([]);
  const [selectedTaskDocumentIds, setSelectedTaskDocumentIds] = useState<string[]>([]);
  const [isTaskDocumentsLoading, setIsTaskDocumentsLoading] = useState(false);

  const {
    data: tasksData,
    isLoading: isTasksLoading,
    isError: isTasksError,
    error: tasksError,
    refetch: refetchTasks,
  } = useQuery<{ items: TaskListItem[] }, Error>({
    queryKey: ['dashboard', 'tasks'],
    queryFn: () => fetchDashboardTasks(request),
  });

  const { data: teamMembers = [] } = useQuery<TeamMemberItem[], Error>({
    queryKey: ['dashboard', 'tasks', 'team-members'],
    queryFn: async () => {
      const response = await request('/api/office/team/members', { cache: 'no-store' });
      const payload = (await response.json()) as { members?: TeamMemberItem[]; error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? 'Ekip üyeleri alınamadı.');
      }
      return payload.members ?? [];
    },
    staleTime: 1000 * 60 * 5,
  });

  const { data: casesData } = useQuery<Awaited<ReturnType<typeof fetchDashboardCases>>, Error>({
    queryKey: ['dashboard', 'tasks', 'cases'],
    queryFn: () =>
      (guest?.list ?? fetchDashboardCases)({
        page: 1,
        pageSize: 100,
        quickView: 'all',
        statusFilter: 'all',
        sortBy: 'updated_desc',
      }),
    staleTime: 1000 * 60 * 2,
  });

  const tasks = useMemo(() => tasksData?.items ?? [], [tasksData]);
  const caseOptions = casesData?.items ?? [];

  const filteredTasks = useMemo(
    () =>
      tasks.filter((task) => {
        if (statusFilter !== 'all' && task.status !== statusFilter) {
          return false;
        }
        if (priorityFilter !== 'all' && task.priority !== priorityFilter) {
          return false;
        }
        if (overdueOnly && !isTaskOverdue(task)) {
          return false;
        }
        if (!query.trim()) {
          return true;
        }

        const haystack = [
          task.title,
          task.description ?? '',
          task.caseTitle ?? '',
          task.assignedName ?? '',
          task.taskType,
          task.deadlineType,
        ]
          .join(' ')
          .toLocaleLowerCase('tr');

        return haystack.includes(query.trim().toLocaleLowerCase('tr'));
      }),
    [overdueOnly, priorityFilter, query, statusFilter, tasks],
  );

  const stats = useMemo(
    () => ({
      total: tasks.length,
      open: tasks.filter((task) => task.status === 'open').length,
      inProgress: tasks.filter((task) => task.status === 'in_progress').length,
      done: tasks.filter((task) => task.status === 'done').length,
      highPriority: tasks.filter((task) => task.priority === 'high').length,
      normalPriority: tasks.filter((task) => task.priority === 'normal').length,
      lowPriority: tasks.filter((task) => task.priority === 'low').length,
      overdue: tasks.filter((task) => isTaskOverdue(task)).length,
    }),
    [tasks],
  );

  function getPreferredTaskAssigneeId(): string {
    const currentUser = teamMembers.find((member) => member.isCurrentUser);
    return currentUser?.id ?? '';
  }

  function resetTaskDraft(options?: { assigneeId?: string; mode?: TaskEntryMode }) {
    setEntryMode(options?.mode ?? 'quick');
    documentRequest.current++;
    setIsTaskDocumentsLoading(false);
    setTaskCaseId('');
    setTaskTitle('');
    setTaskDescription('');
    setTaskPriority('normal');
    setTaskType('follow_up');
    setTaskDeadlineType('due_date');
    setTaskRiskLevel('medium');
    setTaskConfidentiality('team');
    setTaskCourt('');
    setTaskCourtFileNo('');
    setTaskOpponent('');
    setTaskReferenceInput('');
    setTaskAttachmentNotes('');
    setTaskAiSubtasks([]);
    setTaskAiMissingFields([]);
    setTaskAiReminder('');
    setTaskAiTemplate('');
    setTaskAiModel(null);
    setTaskDocuments([]);
    setSelectedTaskDocumentIds([]);
    setTaskDueAt('');
    setTaskAssignedTo(options?.assigneeId ?? '');
  }

  function openCreateModal(mode: TaskEntryMode = 'smart') {
    resetTaskDraft({ assigneeId: getPreferredTaskAssigneeId(), mode });
    setStatusMessage(null);
    setModalOpen(true);
  }

  useEffect(() => {
    const params = searchParams ?? new URLSearchParams();
    const shouldOpenTaskModal = params.get('openTask') === '1';
    if (!shouldOpenTaskModal) {
      handledQuickTaskSearchRef.current = null;
      return;
    }

    const currentSearch = params.toString();
    if (handledQuickTaskSearchRef.current === currentSearch) {
      return;
    }
    handledQuickTaskSearchRef.current = currentSearch;

    openCreateModal('quick');
    if(params.get('from')==='noblerai'){
      setTaskTitle('Noblerai · Süreyi resmî kaynaktan kontrol et');
      setStatusMessage('Başlangıç gününü ve süreyi doğrulayın. Takvim için dosya ve tarih seçin.');
    }
    if (params.get('caseId')) setTaskCaseId(params.get('caseId')!);

    const nextParams = new URLSearchParams(currentSearch);
    nextParams.delete('openTask');
    nextParams.delete('caseId');
    const nextSearch = nextParams.toString();
    if (!guest)
      router.replace((nextSearch ? `${safePathname}?${nextSearch}` : safePathname) as Route, {
        scroll: false,
      });
  }, [safePathname, router, searchParams, guest]);

  useEffect(() => {
    if (teamMembers.length === 0 || taskAssignedTo) {
      return;
    }
    setTaskAssignedTo(getPreferredTaskAssigneeId());
  }, [teamMembers, taskAssignedTo]);

  const documentRequest = useRef(0);
  async function loadTaskCaseDocuments(caseId: string) {
    const version = ++documentRequest.current;
    if (!caseId) {
      setTaskDocuments([]);
      setSelectedTaskDocumentIds([]);
      return;
    }

    setIsTaskDocumentsLoading(true);
    try {
      const response = await request(`/api/dashboard/cases/documents?caseId=${encodeURIComponent(caseId)}`, {
        cache: 'no-store',
      });
      const payload = (await response.json()) as { items?: TaskDocumentItem[]; error?: string };
      if (version !== documentRequest.current) return;
      if (!response.ok) {
        setTaskDocuments([]);
        setSelectedTaskDocumentIds([]);
        setStatusMessage(payload.error ?? 'Görev belgeleri alınamadı.');
        return;
      }

      setTaskDocuments(payload.items ?? []);
      setSelectedTaskDocumentIds((previous) =>
        previous.filter((id) => (payload.items ?? []).some((item) => item.id === id)),
      );
    } catch {
      if (version !== documentRequest.current) return;
      setTaskDocuments([]);
      setSelectedTaskDocumentIds([]);
      setStatusMessage('Görev belgeleri yüklenirken hata oluştu.');
    } finally {
      if (version === documentRequest.current) setIsTaskDocumentsLoading(false);
    }
  }

  async function requestTaskAiAssist() {
    if (taskTitle.trim().length < 3) {
      setStatusMessage('AI önerisi için görev başlığı en az 3 karakter olmalı.');
      return;
    }

    setIsGeneratingTaskAssist(true);
    setStatusMessage(null);

    try {
      const response = await request('/api/dashboard/cases/tasks/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caseId: taskCaseId || undefined,
          title: taskTitle.trim(),
          description: taskDescription.trim() || undefined,
          taskType,
          deadlineType: taskDeadlineType,
          dueAt: taskDueAt ? istanbulDate(taskDueAt).toISOString() : undefined,
        }),
      });

      const payload = (await response.json()) as { suggestion?: TaskAiAssistPayload; error?: string };
      if (!response.ok || !payload.suggestion) {
        setStatusMessage(payload.error ?? 'AI görev önerisi alınamadı.');
        return;
      }

      const suggestion = payload.suggestion;
      setTaskAiSubtasks(suggestion.subtasks ?? []);
      setTaskAiMissingFields(suggestion.missingFields ?? []);
      setTaskAiReminder(suggestion.reminderSuggestion ?? '');
      setTaskAiTemplate(suggestion.templateSuggestion ?? '');
      setTaskAiModel(suggestion.model ?? null);
      setTaskPriority(suggestion.suggestedPriority ?? 'normal');
      setTaskRiskLevel(suggestion.suggestedRiskLevel ?? 'medium');
      setTaskDeadlineType(suggestion.suggestedDeadlineType ?? 'due_date');
      setEntryMode('smart');
    } catch {
      setStatusMessage('AI önerisi alınırken hata oluştu.');
    } finally {
      setIsGeneratingTaskAssist(false);
    }
  }

  async function changeTask(){
    if(!change || updating)return;
    const {task,remove}=change;
    const title=change.title.trim();
    if(!remove && title.length<3){setChangeError('En az üç karakter yazın.');return;}
    setUpdating(task.id);
    setChangeError('');
    try{
      let warning='';
      if(guest){
        const entry=guest.data.events.find(e=>e.id===task.id && e.source==='task_deadline');
        if(!entry)throw Error();
        if(remove)guest.data.events=guest.data.events.filter(e=>e!==entry);
        else entry.title=title;
        guest.save();
      }else{
        const calendar=!remove && task.caseId;
        const response=await request(calendar?'/api/dashboard/calendar':'/api/dashboard/tasks',{
          method:remove?'DELETE':'PATCH',headers:{'Content-Type':'application/json'},
          body:JSON.stringify(remove?{id:task.id,caseId:task.caseId}:calendar?
            {itemId:task.id,caseId:task.caseId,source:'task_deadline',title}:{id:task.id,title})
        });
        const payload=await response.json();
        if(!response.ok){setChangeError(payload.error || 'İşlem tamamlanamadı.');return;}
        warning=payload.warning;
      }
      setChange(null);
      setStatusMessage(warning || (remove?'Görev silindi.':'Görev güncellendi.'));
      await refetchTasks();
    }catch{setChangeError('Görev değiştirilemedi. Tekrar deneyin.');}
    finally{setUpdating('');}
  }

  async function submitTask() {
    if (taskTitle.trim().length < 3) {
      setStatusMessage('Görev başlığı en az 3 karakter olmalı.');
      return;
    }

    if (isSubmitting) return;
    setIsSubmitting(true);
    setStatusMessage(null);

    try {
      const response = await request(
        taskCaseId || guest ? '/api/dashboard/cases/tasks' : '/api/dashboard/tasks',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            caseId: taskCaseId || null,
            title: taskTitle.trim(),
            description: taskDescription.trim() || undefined,
            priority: taskPriority,
            dueAt: taskDueAt ? istanbulDate(taskDueAt).toISOString() : undefined,
            assignedTo: taskCaseId ? taskAssignedTo || undefined : undefined,
            taskType,
            deadlineType: taskDeadlineType,
            riskLevel: taskRiskLevel,
            confidentiality: taskConfidentiality,
            court: taskCourt.trim() || undefined,
            fileNo: taskCourtFileNo.trim() || undefined,
            opponent: taskOpponent.trim() || undefined,
            references: taskReferenceInput
              .split('\n')
              .map((line) => line.trim())
              .filter(Boolean),
            selectedDocumentIds: selectedTaskDocumentIds,
            attachmentNotes: taskAttachmentNotes.trim() || undefined,
            aiContext:
              taskAiSubtasks.length > 0 || taskAiMissingFields.length > 0 || taskAiReminder || taskAiTemplate
                ? {
                    subtasks: taskAiSubtasks,
                    missingFields: taskAiMissingFields,
                    reminderSuggestion: taskAiReminder || undefined,
                    templateSuggestion: taskAiTemplate || undefined,
                    model: taskAiModel ?? undefined,
                  }
                : undefined,
          }),
        },
      );

      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        setStatusMessage(payload.error ?? 'Görev oluşturulamadı.');
        return;
      }

      setQuery('');
      setStatusFilter('all');
      setOverdueOnly(false);
      setPriorityFilter('all');
      setStatusMessage('Görev oluşturuldu.');
      setModalOpen(false);
      resetTaskDraft({ assigneeId: getPreferredTaskAssigneeId(), mode: 'quick' });
      await refetchTasks();
    } catch {
      setStatusMessage('Görev oluşturulurken hata oluştu.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="space-y-4 text-[var(--text)] font-sans"
      style={{ fontFamily: 'Inter, system-ui, Avenir, Helvetica, Arial, sans-serif' }}
    >
      <Card className="border-slate-200 shadow-sm">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Görev takibi</CardTitle>
              <p className="text-sm text-slate-500">
                Kişisel görevlerinizi ve dosyalarınıza bağlı işleri takip edin.
              </p>
            </div>
            <Button
              type="button"
              onClick={() => openCreateModal('quick')}
              className="h-11 rounded-xl bg-gradient-to-r from-blue-600 to-slate-900 px-4 text-sm font-semibold text-white shadow-sm hover:from-blue-700 hover:to-slate-950"
            >
              + Görev Ekle
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm">
              <p className="text-xs text-slate-500">Toplam Görev</p>
              <p className="text-xl font-semibold text-slate-900">{isTasksLoading ? '...' : stats.total}</p>
            </div>
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-sm">
              <p className="text-xs text-blue-700">Açık</p>
              <p className="text-xl font-semibold text-blue-900">{isTasksLoading ? '...' : stats.open}</p>
            </div>
            <div className="rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-sm">
              <p className="text-xs text-orange-700">Devam Ediyor</p>
              <p className="text-xl font-semibold text-orange-900">
                {isTasksLoading ? '...' : stats.inProgress}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
              <p className="text-xs text-slate-600">Tamamlandı</p>
              <p className="text-xl font-semibold text-slate-900">{isTasksLoading ? '...' : stats.done}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <button
              type="button"
              onClick={() => setOverdueOnly((prev) => !prev)}
              className={`rounded-xl border px-3 py-2 text-left text-sm transition ${
                overdueOnly
                  ? 'border-red-400 bg-red-100 ring-2 ring-red-200'
                  : 'border-red-300 bg-red-50 hover:bg-red-100'
              }`}
              aria-pressed={overdueOnly}
            >
              <p className="text-xs text-red-700">Geciken</p>
              <p className="text-xl font-semibold text-red-900">{isTasksLoading ? '...' : stats.overdue}</p>
            </button>
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm">
              <p className="text-xs text-red-700">Acil</p>
              <p className="text-xl font-semibold text-red-900">
                {isTasksLoading ? '...' : stats.highPriority}
              </p>
            </div>
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-sm">
              <p className="text-xs text-blue-700">Normal</p>
              <p className="text-xl font-semibold text-blue-900">
                {isTasksLoading ? '...' : stats.normalPriority}
              </p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm">
              <p className="text-xs text-emerald-700">Düşük</p>
              <p className="text-xl font-semibold text-emerald-900">
                {isTasksLoading ? '...' : stats.lowPriority}
              </p>
            </div>
          </div>

          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_170px_170px]">
            <Input
              placeholder="Görev, dosya veya sorumlu adına göre ara"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />

            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as 'all' | TaskListItem['status'])}
              className="h-10 rounded-md border border-input bg-white px-3 text-sm"
            >
              <option value="all">Tüm durumlar</option>
              <option value="open">Açık</option>
              <option value="in_progress">Devam Ediyor</option>
              <option value="done">Tamamlandı</option>
            </select>

            <select
              value={priorityFilter}
              onChange={(event) => setPriorityFilter(event.target.value as 'all' | TaskListItem['priority'])}
              className="h-10 rounded-md border border-input bg-white px-3 text-sm"
            >
              <option value="all">Tüm öncelikler</option>
              <option value="high">Acil</option>
              <option value="normal">Normal</option>
              <option value="low">Düşük</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={overdueOnly ? 'destructive' : 'outline'}
              onClick={() => setOverdueOnly((prev) => !prev)}
            >
              {overdueOnly ? 'Geciken Filtresi Açık' : 'Sadece Geciken'}
              {!isTasksLoading ? ` (${stats.overdue})` : ''}
            </Button>
            {overdueOnly ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => setOverdueOnly(false)}>
                Filtreyi Kapat
              </Button>
            ) : null}
          </div>

          {statusMessage ? <p role="status" className="text-xs text-slate-600">{statusMessage}</p> : null}

          {isTasksLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : isTasksError ? (
            <p className="text-sm text-orange-600">
              {tasksError instanceof Error ? tasksError.message : 'Görev listesi alınamadı.'}
            </p>
          ) : (
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-50 text-left">
                  <tr>
                    <th className="px-4 py-3">Görev</th>
                    <th className="px-4 py-3">Dosya</th>
                    <th className="px-4 py-3">Durum</th>
                    <th className="px-4 py-3">Öncelik</th>
                    <th className="px-4 py-3">Sorumlu</th>
                    <th className="px-4 py-3">Süre türü</th>
                    <th className="px-4 py-3">Son Tarih</th><th className="px-4 py-3">İşlemler</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTasks.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-sm text-slate-500">
                        Filtreye uygun görev bulunamadı. <button type="button" className="underline" onClick={()=>openCreateModal('quick')}>Görev ekle</button>
                      </td>
                    </tr>
                  ) : (
                    filteredTasks.map((task) => {
                      const taskOverdue = isTaskOverdue(task);
                      return (
                        <tr
                          key={task.id}
                          className={`border-t border-border ${taskOverdue ? 'bg-red-50/40 hover:bg-red-50/70' : 'hover:bg-slate-50/60'}`}
                        >
                          <td className="px-4 py-3">
                            <p className="font-medium text-slate-900">{task.title}</p>
                            {task.description ? (
                              <p className="mt-1 line-clamp-2 text-xs text-slate-500">{task.description}</p>
                            ) : null}
                          </td>
                          <td className="px-4 py-3">
                            {task.caseId && task.caseTitle ? (
                              <Link
                                href={`/dashboard/cases/${task.caseId}` as Route}
                                className="text-blue-600 hover:underline"
                              >
                                {task.caseTitle}
                              </Link>
                            ) : (
                              <span className="text-slate-500">Kişisel görev</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {!guest && !task.caseId && (
                              <input
                                type="checkbox"
                                className="mr-2 h-4 w-4 align-middle accent-[#1a4447]"
                                aria-label={task.title + ' tamamlandı'}
                                checked={task.status === 'done'}
                                disabled={!!updating}
                                onChange={async (event) => {
                                  const done = event.target.checked;
                                  setUpdating(task.id);
                                  try {
                                    const res = await request('/api/dashboard/tasks', {
                                      method: 'PATCH',
                                      headers: { 'Content-Type': 'application/json' },
                                      body: JSON.stringify({ id: task.id, done }),
                                    });
                                    if (!res.ok) throw Error();
                                    setStatusMessage(done ? 'Görev tamamlandı.' : 'Görev yeniden açıldı.');
                                    await refetchTasks();
                                  } catch {
                                    setStatusMessage('Görev güncellenemedi.');
                                  } finally {
                                    setUpdating('');
                                  }
                                }}
                              />
                            )}
                            {guest && (
                              <input
                                type="checkbox"
                                aria-label={task.title + ' tamamlandı'}
                                className="mr-2 h-4 w-4 align-middle accent-[#1a4447]"
                                checked={guest.data.events.find((e) => e.id === task.id)?.status === 'done'}
                                onChange={(ev) => {
                                  const item = guest.data.events.find((e) => e.id === task.id);
                                  if (item) {
                                    item.status = ev.target.checked ? 'done' : 'open';
                                    guest.save();
                                    void refetchTasks();
                                  }
                                }}
                              />
                            )}
                            <Badge variant={getStatusVariant(task.status)}>
                              {getStatusLabel(task.status)}
                            </Badge>
                          </td>
                          <td className="px-4 py-3">
                            <Badge variant={getPriorityVariant(task.priority)}>
                              {getPriorityLabel(task.priority)}
                            </Badge>
                          </td>
                          <td className="px-4 py-3">{task.assignedName ?? 'Atanmamış'}</td>
                          <td className="px-4 py-3">
                            {TASK_DEADLINE_TYPE_OPTIONS.find((option) => option.value === task.deadlineType)
                              ?.label ?? 'Genel Son Tarih'}
                          </td>
                          <td className="px-4 py-3" suppressHydrationWarning>
                            {task.dueAt ? (
                              <div className="flex flex-col gap-1">
                                <span>{formatDateTR(task.dueAt)}</span>
                                {taskOverdue ? <Badge variant="critical">Gecikti</Badge> : null}
                              </div>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {[false,true].map(remove=><button key={String(remove)} type="button"
                             className="mr-3 py-1 underline" onClick={()=>{setChangeError('');setChange({task,remove,title:task.title});}}>
                              {remove?'Sil':'Düzenle'}</button>)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {change && <WorkspaceDialog label={change.remove?'Görevi sil':'Görevi düzenle'} close={()=>setChange(null)} busy={!!updating}>
        <form noValidate className="w-full max-w-md rounded-xl bg-white p-5" onSubmit={e=>{e.preventDefault();void changeTask();}}>
          {change.remove?<p>“{change.task.title}” görevi kalıcı olarak silinsin mi?</p>:
          <label>Görev başlığı<Input maxLength={180} value={change.title} onChange={e=>setChange({...change,title:e.target.value})}/></label>}
          {changeError && <p role="alert">{changeError}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={!!updating} onClick={()=>setChange(null)}>Vazgeç</Button>
            <Button type="submit" disabled={!!updating}>{change.remove?'Görevi sil':'Kaydet'}</Button>
          </div>
        </form>
      </WorkspaceDialog>}
      {modalOpen ? (
        <WorkspaceDialog label="Görev ekle" close={() => setModalOpen(false)} busy={isSubmitting}>
          <form
            noValidate
            aria-label="Görev ekle"
            onSubmit={(e) => {
              e.preventDefault();
              void submitTask();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && !isSubmitting) setModalOpen(false);
            }}
            className="flex max-h-[90dvh] w-full max-w-xl flex-col rounded-2xl bg-white p-5 shadow-xl"
          >
            <h3 className="text-lg font-semibold text-slate-900">Görev ekle</h3>
            <div className="mt-4 min-h-0 space-y-4 overflow-y-auto pr-1">
              <label className="block text-sm font-medium text-slate-700">
                Görev başlığı
                <Input
                  autoFocus
                  required
                  minLength={3}
                  maxLength={180}
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="Örn. Dilekçeyi kontrol et"
                />
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Son tarih (isteğe bağlı)
                <span className="relative mt-1 flex rounded-lg border px-3 py-2 focus-within:ring-2">
                  {taskDueAt ? formatDateTR(taskDueAt)+' · '+taskDueAt.slice(11,16) : 'Gün.Ay.Yıl · Saat'}
                  <input type="datetime-local" lang="tr" aria-label="Son tarih ve saat (İstanbul)"
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    onClick={e=>e.currentTarget.showPicker?.()}
                    value={taskDueAt} onChange={e=>setTaskDueAt(e.target.value)}/>
                </span>
              </label>
              <div>
                <label htmlFor="task-file" className="block text-sm font-medium text-slate-700">
                  Dosya (isteğe bağlı)
                </label>
                <select
                  id="task-file"
                  value={taskCaseId}
                  onChange={(event) => {
                    const nextCaseId = event.target.value;
                    documentRequest.current++;
                    setTaskCaseId(nextCaseId);
                    setIsTaskDocumentsLoading(false);
                    setTaskAiSubtasks([]);
                    setTaskAiMissingFields([]);
                    setTaskAiReminder('');
                    setTaskAiTemplate('');
                    setTaskAiModel(null);
                    setSelectedTaskDocumentIds([]);
                    setTaskDocuments([]);
                    if (!nextCaseId) setEntryMode('quick');
                    if (entryMode === 'smart' && nextCaseId) void loadTaskCaseDocuments(nextCaseId);
                  }}
                  className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                >
                  <option value="">Kişisel görev</option>
                  {caseOptions.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </div>

              <details className="rounded-lg border border-slate-200 p-3">
                <summary className="cursor-pointer text-sm font-medium text-slate-700">
                  Diğer seçenekler
                </summary>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                      Öncelik
                    </label>
                    <select
                      value={taskPriority}
                      onChange={(event) => setTaskPriority(event.target.value as 'low' | 'normal' | 'high')}
                      className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                    >
                      <option value="low">Düşük</option>
                      <option value="normal">Normal</option>
                      <option value="high">Acil</option>
                    </select>
                  </div>

                  {taskCaseId && !guest && (
                    <div>
                      <label className="block text-xs font-medium text-slate-500">Sorumlu</label>
                      <select
                        value={taskAssignedTo}
                        onChange={(event) => setTaskAssignedTo(event.target.value)}
                        className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                      >
                        {!taskAssignedTo && <option value="">Ben</option>}
                        {teamMembers.map((member) => (
                          <option key={member.id} value={member.id}>
                            {(member.fullName ?? 'İsimsiz kullanıcı') +
                              (member.isCurrentUser ? ' (Ben)' : '')}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  {taskCaseId && (
                    <div>
                      <label className="block text-xs font-medium text-slate-500">Yasal tarih türü</label>
                      <select
                        value={taskDeadlineType}
                        onChange={(event) => setTaskDeadlineType(event.target.value as TaskDeadlineType)}
                        className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                      >
                        {TASK_DEADLINE_TYPE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>
                {entryMode === 'quick' && (
                  <label className="mt-3 block text-sm">
                    Açıklama
                    <Input
                      value={taskDescription}
                      maxLength={4000}
                      onChange={(e) => setTaskDescription(e.target.value)}
                    />
                  </label>
                )}
                {taskCaseId && !guest && (
                  <div className="my-3 flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setEntryMode(entryMode === 'smart' ? 'quick' : 'smart');
                        if (entryMode === 'quick') void loadTaskCaseDocuments(taskCaseId);
                      }}
                    >
                      {entryMode === 'smart' ? 'Ayrıntıları gizle' : 'Dosya ayrıntıları'}
                    </Button>
                    {entryMode === 'smart' && (
                      <Button type="button" disabled={isGeneratingTaskAssist} onClick={requestTaskAiAssist}>
                        Öneri al
                      </Button>
                    )}
                  </div>
                )}
                {entryMode === 'smart' ? (
                  <>
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                          Görev Tipi
                        </label>
                        <select
                          value={taskType}
                          onChange={(event) => setTaskType(event.target.value as TaskType)}
                          className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                        >
                          {TASK_TYPE_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                          Risk Seviyesi
                        </label>
                        <select
                          value={taskRiskLevel}
                          onChange={(event) => setTaskRiskLevel(event.target.value as TaskRiskLevel)}
                          className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                        >
                          <option value="low">Düşük</option>
                          <option value="medium">Orta</option>
                          <option value="critical">Kritik</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                          Gizlilik
                        </label>
                        <select
                          value={taskConfidentiality}
                          onChange={(event) =>
                            setTaskConfidentiality(event.target.value as TaskConfidentiality)
                          }
                          className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                        >
                          <option value="team">Ekip</option>
                          <option value="restricted">Sadece Yetkililer</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                          Mahkeme
                        </label>
                        <Input
                          value={taskCourt}
                          onChange={(event) => setTaskCourt(event.target.value)}
                          placeholder="Örn. İstanbul 4. Asliye Hukuk"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                          Dosya No
                        </label>
                        <Input
                          value={taskCourtFileNo}
                          onChange={(event) => setTaskCourtFileNo(event.target.value)}
                          placeholder="Örn. 2025/217 E."
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                          Karşı Taraf
                        </label>
                        <Input
                          value={taskOpponent}
                          onChange={(event) => setTaskOpponent(event.target.value)}
                          placeholder="Örn. ABC A.Ş."
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                          Açıklama
                        </label>
                        <textarea
                          value={taskDescription}
                          onChange={(event) => setTaskDescription(event.target.value)}
                          className="min-h-24 w-full rounded-md border border-input bg-white px-3 py-2 text-sm"
                          placeholder="Görevin kapsamını yazın"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                          İlgili Not / Konuşma Referansları
                        </label>
                        <textarea
                          value={taskReferenceInput}
                          onChange={(event) => setTaskReferenceInput(event.target.value)}
                          className="min-h-24 w-full rounded-md border border-input bg-white px-3 py-2 text-sm"
                          placeholder="Her satıra bir referans"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                        Ek Açıklama / Belge Notu
                      </label>
                      <textarea
                        value={taskAttachmentNotes}
                        onChange={(event) => setTaskAttachmentNotes(event.target.value)}
                        className="min-h-20 w-full rounded-md border border-input bg-white px-3 py-2 text-sm"
                        placeholder="Ek belge veya talimat notu"
                      />
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                        İliştirilecek Dosya Belgeleri
                      </label>
                      {isTaskDocumentsLoading ? (
                        <p className="text-xs text-slate-500">Belgeler yükleniyor...</p>
                      ) : taskDocuments.length === 0 ? (
                        <p className="text-xs text-slate-500">Bu dosyada iliştirilecek belge bulunamadı.</p>
                      ) : (
                        <div className="max-h-32 space-y-1 overflow-y-auto rounded-md border border-slate-200 p-2">
                          {taskDocuments.map((doc) => (
                            <label key={doc.id} className="flex items-center gap-2 text-xs text-slate-700">
                              <input
                                type="checkbox"
                                checked={selectedTaskDocumentIds.includes(doc.id)}
                                onChange={(event) => {
                                  setSelectedTaskDocumentIds((previous) =>
                                    event.target.checked
                                      ? [...previous, doc.id]
                                      : previous.filter((id) => id !== doc.id),
                                  );
                                }}
                              />
                              <span>{doc.fileName}</span>
                              <span className="text-slate-400">({doc.publicRefCode})</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>

                    {taskAiSubtasks.length > 0 ||
                    taskAiMissingFields.length > 0 ||
                    taskAiReminder ||
                    taskAiTemplate ? (
                      <div className="rounded-lg border border-blue-200 bg-blue-50 p-3">
                        <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
                          AI Önerileri
                        </p>
                        {taskAiSubtasks.length > 0 ? (
                          <div className="mt-2">
                            <p className="text-xs font-medium text-blue-700">Alt Görevler</p>
                            <ul className="mt-1 space-y-1 text-xs text-blue-900">
                              {taskAiSubtasks.map((item, index) => (
                                <li key={`${item}-${index}`}>- {item}</li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                        {taskAiMissingFields.length > 0 ? (
                          <div className="mt-2">
                            <p className="text-xs font-medium text-orange-700">Eksik Bilgi Uyarısı</p>
                            <ul className="mt-1 space-y-1 text-xs text-orange-900">
                              {taskAiMissingFields.map((item, index) => (
                                <li key={`${item}-${index}`}>- {item}</li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                        {taskAiReminder ? (
                          <p className="mt-2 text-xs text-slate-700">Hatırlatma: {taskAiReminder}</p>
                        ) : null}
                        {taskAiTemplate ? (
                          <p className="mt-1 text-xs text-slate-700">Şablon Önerisi: {taskAiTemplate}</p>
                        ) : null}
                      </div>
                    ) : null}
                  </>
                ) : null}
              </details>
            </div>
            {statusMessage && (
              <p role="alert" className="mt-2 text-sm text-red-700">
                {statusMessage}
              </p>
            )}
            <div className="sticky bottom-0 z-10 mt-4 flex flex-wrap justify-end gap-2 border-t bg-white py-3">
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={() => {
                  setModalOpen(false);
                  resetTaskDraft({ assigneeId: getPreferredTaskAssigneeId(), mode: 'quick' });
                }}
              >
                Vazgeç
              </Button>
              <Button type="submit" disabled={isSubmitting || taskTitle.trim().length < 3}>
                {isSubmitting ? 'Kaydediliyor…' : 'Görevi kaydet'}
              </Button>
            </div>
          </form>
        </WorkspaceDialog>
      ) : null}
    </div>
  );
}

export default function DashboardTasksPage() {
  return (
    <Suspense fallback={<div className="p-4 text-sm text-slate-500">Görevler yükleniyor...</div>}>
      <OfficeRecord task><DashboardTasksPageContent /></OfficeRecord>
    </Suspense>
  );
}
