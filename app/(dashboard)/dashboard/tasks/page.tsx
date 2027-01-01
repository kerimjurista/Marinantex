'use client';
import { TrashLink } from '@/components/dashboard/move-to-trash';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { useFieldErrors } from '@/components/ui/field-errors';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Floating, focusMoved, MoveGrip, MoveNoticeBar, useDragMove, type DropSpot, type MoveNotice } from '@/components/ui/drag-move';
import { isLegalDeadline, reorder, sortTasks } from '@/lib/dashboard/move-records';
import { readTaskOrder, saveTaskOrder } from '@/lib/dashboard/task-order';
import { TaskMoveDialog } from '@/components/dashboard/task-move-dialog';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGuest, WorkspaceLink as Link } from '@/components/guest/context';
import type { Route } from 'next';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { dateTimeInputTR, formatDateTR, istanbulDate } from '@/lib/date';
import { fetchDashboardCases } from '@/lib/queries';
import { searchText } from '@/lib/dashboard/search-text';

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
  caseCode?: string | null;
  caseFileNo?: string | null;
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
  { value: 'follow_up', label: 'Takip' },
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

const STATUS_LABEL: Record<TaskListItem['status'], string> = { open: 'Açık', in_progress: 'Devam ediyor', done: 'Tamamlandı' };
const STATUSES = ['open', 'in_progress', 'done'] as const;
const NO_ORDER: string[] = [];
type TaskMove = { status?: TaskListItem['status']; order?: string[] };

async function fetchDashboardTasks(
  request: (url: string, init?: RequestInit) => Promise<Response>,
): Promise<{ items: TaskListItem[] }> {
  const response = await request('/api/dashboard/tasks', { cache: 'no-store' });
  const payload = (await response.json().catch(() => null)) as { items?: TaskListItem[] } | null;
  if (!response.ok || !payload?.items) throw new Error('Görevler alınamadı.');
  return { items: payload.items };
}

function DashboardTasksPageContent() {
  const guest = useGuest();
  const request = guest?.request ?? fetch;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const safePathname = pathname ?? '/dashboard/tasks';
  const queryClient = useQueryClient();
  // Genel bakış ve dosya sayfasındaki bir göreve tıklanınca yalnız o görev açılır.
  const recordId = searchParams?.get('record') ?? null;
  const handledQuickTaskSearchRef = useRef<string | null>(null);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TaskListItem['status']>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TaskListItem['priority']>('all');
  const [overdueOnly, setOverdueOnly] = useState(searchParams?.get('durum') === 'geciken');
  const [entryMode, setEntryMode] = useState<TaskEntryMode>('quick');
  const [modalOpen, setModalOpen] = useState(false);
  const [change, setChange] = useState<{task: TaskListItem; remove: boolean; title:string; dueAt:string; priority:TaskListItem['priority']} | null>(null);
  const [changeError,setChangeError] = useState('');
  const [updating, setUpdating] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Görev ekleme penceresinin hatası ve bilgi notu; sonuçlar taşıma bildirimiyle aynı yerde çıkar.
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [formHint, setFormHint] = useState('');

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
    isFetching: isTasksFetching,
    refetch,
  } = useQuery<{ items: TaskListItem[] }, Error>({
    queryKey: ['dashboard', 'tasks'],
    queryFn: () => fetchDashboardTasks(request),
    // Takvimde veya dosyada eklenen görev, sayfa açılınca hemen görünür.
    staleTime: 0,
  });
  /** Listeyi yeniler; aynı görevi gösteren öteki sayfalar da açılınca yeniden okur. */
  function refetchTasks() {
    void queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'assistant', refetchType: 'none' });
    return refetch();
  }

  const { data: fetchedMembers } = useQuery<TeamMemberItem[], Error>({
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
  const teamMembers = useMemo(() => fetchedMembers ?? [], [fetchedMembers]);

  const { data: casesData, isError: isCasesError } = useQuery<Awaited<ReturnType<typeof fetchDashboardCases>>, Error>({
    queryKey: ['dashboard', 'tasks', 'cases'],
    queryFn: async () => {
      // Sunucu bir sayfada en çok 100 dosya verir; seçim kutusunda hepsi bulunur.
      const read = (page: number) =>
        (guest?.list ?? fetchDashboardCases)({ page, pageSize: 100, quickView: 'all', statusFilter: 'all', sortBy: 'updated_desc' });
      const first = await read(1);
      const rest = await Promise.all(Array.from({ length: Math.max(0, first.pagination.totalPages - 1) }, (_, index) => read(index + 2)));
      return { ...first, items: [first, ...rest].flatMap((result) => result.items) };
    },
    staleTime: 1000 * 60 * 2,
  });

  // Durumu değişen görev, sunucu yanıtı beklenmeden yeni durumunda görünür.
  const [placed, setPlaced] = useState<{ id: string; status: TaskListItem['status'] } | null>(null);
  const [moveNotice, setMoveNotice] = useState<MoveNotice | null>(null);
  const [moveTarget, setMoveTarget] = useState<TaskListItem | null>(null);
  const [deadlineMove, setDeadlineMove] = useState<{ task: TaskListItem; move: TaskMove } | null>(null);
  const tasks = useMemo(
    () => (tasksData?.items ?? []).map((task) => (task.id === placed?.id ? { ...task, status: placed.status } : task)),
    [placed, tasksData],
  );
  // Sıra kişiye özeldir: misafirde oturum kayıtlarında, üyede bu tarayıcıda hesabına bağlı durur.
  const memberId = guest ? null : (teamMembers.find((member) => member.isCurrentUser)?.id ?? null);
  const savedOrder = useMemo(() => readTaskOrder(memberId), [memberId]);
  const [changedOrder, setChangedOrder] = useState<string[] | null>(null);
  const order = changedOrder ?? (guest ? guest.data.taskOrder : savedOrder) ?? NO_ORDER;
  const sortedTasks = useMemo(() => sortTasks(tasks, order), [order, tasks]);
  const caseOptions = casesData?.items ?? [];

  const filteredTasks = useMemo(
    () =>
      sortedTasks.filter((task) => {
        if (recordId) return task.id === recordId;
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

        const haystack = searchText([
          task.title,
          task.description ?? '',
          task.caseTitle ?? '',
          task.caseCode ?? '',
          task.caseFileNo ?? '',
          task.assignedName ?? '',
          TASK_TYPE_OPTIONS.find((option) => option.value === task.taskType)?.label ?? '',
          TASK_DEADLINE_TYPE_OPTIONS.find((option) => option.value === task.deadlineType)?.label ?? '',
        ]
          .join(' '));

        return haystack.includes(searchText(query.trim()));
      }),
    [overdueOnly, priorityFilter, query, recordId, statusFilter, sortedTasks],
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

  const getPreferredTaskAssigneeId = useCallback((): string => {
    const currentUser = teamMembers.find((member) => member.isCurrentUser);
    return currentUser?.id ?? '';
  }, [teamMembers]);

  const resetTaskDraft = useCallback((options?: { assigneeId?: string; mode?: TaskEntryMode }) => {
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
  }, []);

  const openCreateModal = useCallback((mode: TaskEntryMode = 'smart') => {
    resetTaskDraft({ assigneeId: getPreferredTaskAssigneeId(), mode });
    setStatusMessage(null);
    setFormHint('');
    setModalOpen(true);
  }, [getPreferredTaskAssigneeId, resetTaskDraft]);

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
      setFormHint('Başlangıç gününü ve süreyi doğrulayın. Takvim için dosya ve tarih seçin.');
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
  }, [safePathname, router, searchParams, guest, openCreateModal]);

  useEffect(() => {
    if (teamMembers.length === 0 || taskAssignedTo) {
      return;
    }
    setTaskAssignedTo(getPreferredTaskAssigneeId());
  }, [teamMembers, taskAssignedTo, getPreferredTaskAssigneeId]);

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

  function setOrder(next: string[]) {
    setChangedOrder(next);
    if (guest) {
      guest.data.taskOrder = next;
      guest.save();
    } else saveTaskOrder(memberId, next);
  }

  async function moveTask(task: TaskListItem, move: TaskMove, undoing = false) {
    const previous: TaskMove = { ...(move.status && { status: task.status }), ...(move.order && { order }) };
    // Başarısız geri alma yeniden denenebilir.
    const retry = undoing ? () => void moveTask(task, move, true) : undefined;
    setMoveNotice(null);
    setUpdating(task.id);
    if (move.status) setPlaced({ id: task.id, status: move.status });
    try {
      if (move.status) {
        // Dosya görevi takvim yolundan güncellenir; dosya erişimini sunucu denetler.
        const viaCalendar = guest || task.caseId;
        const response = await request(viaCalendar ? '/api/dashboard/calendar' : '/api/dashboard/tasks', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(viaCalendar
            ? { itemId: task.id, caseId: task.caseId, source: 'task_deadline', status: move.status }
            : { id: task.id, status: move.status }),
        });
        if (!response.ok) {
          setMoveNotice({ error: true, undo: retry, text: response.status === 403 ? 'Bu dosyadaki görevi güncelleme yetkiniz yok.' : `“${task.title}” durumu değiştirilemedi. Tekrar deneyin.` });
          return;
        }
      }
      if (move.order) setOrder(move.order);
      if (move.status) await refetchTasks();
      const result = move.status ? `“${task.title}” durumu: ${STATUS_LABEL[move.status]}.` : `“${task.title}” sırası değişti.`;
      setMoveNotice({
        text: undoing ? 'Geri alındı. ' + result : result,
        undo: undoing ? undefined : () => void moveTask({ ...task, status: move.status ?? task.status }, previous, true),
      });
    } catch {
      setMoveNotice({ error: true, undo: retry, text: `“${task.title}” durumu değiştirilirken bağlantı hatası oluştu. Sayfayı yenileyip durumunu kontrol edin.` });
    } finally {
      setPlaced(null);
      setUpdating('');
      focusMoved(task.id);
    }
  }

  function askMove(task: TaskListItem, move: TaskMove) {
    if (updating || (!move.status && !move.order)) return;
    if (move.status && isLegalDeadline(task)) setDeadlineMove({ task, move });
    else void moveTask(task, move);
  }

  // Bırakma yeri ya bir durumdur ("durum:done") ya da sırası alınacak görevdir ("gorev:<id>").
  function dropMove(task: TaskListItem, spot: DropSpot): TaskMove | null {
    const [kind, value] = spot.key.split(':');
    if (kind === 'durum') return value === task.status ? null : { status: value as TaskListItem['status'] };
    const target = sortedTasks.find((item) => item.id === value);
    // Tamamlananlar hep sonda durur; iki bölüm arasında sıra değil durum değişir.
    if (!target || (target.status === 'done') !== (task.status === 'done')) return null;
    const next = reorder(sortedTasks.map((item) => item.id), task.id, value, spot.lower);
    return next && { order: next };
  }

  const drag = useDragMove<TaskListItem>({
    describe: (task, spot) => {
      const move = dropMove(task, spot);
      if (!move) return null;
      if (move.status) return 'Yeni durum: ' + STATUS_LABEL[move.status];
      const target = sortedTasks.find((item) => item.id === spot.key.slice(6));
      return `Yeni sıra: “${target?.title}” görevinin ${spot.lower ? 'altı' : 'üstü'}`;
    },
    onDrop: (task, spot) => {
      const move = dropMove(task, spot);
      if (move) askMove(task, move);
    },
  });
  // Taşıma penceresindeki sıra, ekranda görünen (süzülmüş) komşulara göredir.
  const neighbours = moveTarget ? filteredTasks.filter((task) => (task.status === 'done') === (moveTarget.status === 'done')) : [];

  const problems = useFieldErrors();
  async function changeTask(){
    if(!change || updating)return;
    const {task,remove}=change;
    const title=change.title.trim();
    const calendar=!remove && (guest || task.caseId);
    // Yalnız değişen alanlar gönderilir; dokunulmayan son tarih saniyesine kadar aynı kalır.
    const dateChanged=change.dueAt!==(task.dueAt?dateTimeInputTR(task.dueAt):'');
    const dueAt=change.dueAt?istanbulDate(change.dueAt).toISOString():null;
    setChangeError('');
    if(problems.check(remove?{}:{
      title:title.length<3 && 'Görev başlığı en az 3 karakter olmalı.',
      due:!guest && task.caseId && dateChanged && !dueAt && 'Dosyaya bağlı görevde son tarih boş bırakılamaz.',
    }))return;
    const edits={
      ...(title!==task.title && {title}),
      ...(change.priority!==task.priority && {priority:change.priority}),
      ...(dateChanged && (calendar?{scheduledAt:dueAt}:{dueAt})),
    };
    if(!remove && !Object.keys(edits).length){setChange(null);return;}
    setUpdating(task.id);
    setChangeError('');
    try{
      let warning='';
      if(guest && remove){
        const entry=guest.data.events.find(e=>e.id===task.id && e.source==='task_deadline');
        if(!entry)throw Error();
        guest.data.events=guest.data.events.filter(e=>e!==entry);
        guest.save();
      }else{
        const response=await request(calendar?'/api/dashboard/calendar':'/api/dashboard/tasks',{
          method:remove?'DELETE':'PATCH',headers:{'Content-Type':'application/json'},
          body:JSON.stringify(remove?{id:task.id,caseId:task.caseId}:calendar?
            {itemId:task.id,caseId:task.caseId,source:'task_deadline',...edits}:{id:task.id,...edits})
        });
        const payload=await response.json();
        if(!response.ok){setChangeError(payload.error || 'İşlem tamamlanamadı.');return;}
        warning=payload.warning;
      }
      setChange(null);
      // Bildirim, liste yenilendikten sonra çıkar; "silindi" derken satır hâlâ durmasın.
      await refetchTasks();
      setMoveNotice({text:warning || (remove?(guest?'Görev silindi.':'Görev çöp kutusuna taşındı.'):'Görev güncellendi.')});
      if(remove && recordId)router.replace('/dashboard/tasks' as Route);
    }catch{setChangeError('Görev değiştirilemedi. Tekrar deneyin.');}
    finally{setUpdating('');}
  }

  async function submitTask(unfinishedDate: boolean) {
    setStatusMessage(null);
    if (problems.check({
      newTitle: taskTitle.trim().length < 3 && 'Görev başlığı en az 3 karakter olmalı.',
      newDue: unfinishedDate && 'Tarih ve saati eksiksiz girin.',
    })) return;
    const references = taskReferenceInput.split('\n').map((line) => line.trim()).filter(Boolean);
    const short = [['Mahkeme', taskCourt], ['Dosya no', taskCourtFileNo], ['Karşı taraf', taskOpponent]].find(([, value]) => value.trim().length === 1);
    const detailError =
      (short && `${short[0]} en az 2 karakter olmalı.`) ||
      (references.length > 50 && 'En çok 50 referans yazabilirsiniz.') ||
      (references.some((line) => line.length < 2 || line.length > 240) && 'Her referans satırı 2 ile 240 karakter arasında olmalı.') ||
      (selectedTaskDocumentIds.length > 25 && 'Bir göreve en çok 25 belge ekleyebilirsiniz.');
    if (taskCaseId && detailError) {
      setStatusMessage(detailError);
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
            references,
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
      setModalOpen(false);
      resetTaskDraft({ assigneeId: getPreferredTaskAssigneeId(), mode: 'quick' });
      await refetchTasks();
      setMoveNotice({ text: 'Görev oluşturuldu.' });
      if (recordId) router.replace('/dashboard/tasks' as Route);
    } catch {
      setStatusMessage('Görev oluşturulurken hata oluştu.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      className="space-y-4 text-[var(--text)] font-sans"
    >
      {drag.preview}
      {drag.item && (
        <Floating><div className="task-drop-bar" aria-hidden="true">
          {STATUSES.map((status) => (
            <div key={status} data-drop={'durum:' + status} data-drop-fixed="" data-over={drag.spot?.key === 'durum:' + status || undefined}
              data-current={drag.item?.status === status || undefined}>
              {STATUS_LABEL[status]}
              {drag.item?.status === status && <small>Şu anki durum</small>}
            </div>
          ))}
        </div></Floating>
      )}
      <MoveNoticeBar notice={drag.item ? null : moveNotice} close={() => setMoveNotice(null)} />
      {moveTarget && (
        <TaskMoveDialog title={moveTarget.title} status={moveTarget.status} statuses={STATUSES.map((value) => ({ value, label: STATUS_LABEL[value] }))}
          ids={neighbours.map((task) => task.id)} id={moveTarget.id} close={() => setMoveTarget(null)}
          move={(status, place) => {
            setMoveTarget(null);
            askMove(moveTarget, {
              ...(status !== moveTarget.status && { status }),
              ...(place && { order: reorder(sortedTasks.map((task) => task.id), moveTarget.id, place.target, place.after) ?? undefined }),
            });
          }} />
      )}
      {deadlineMove && (
        <ConfirmDialog title="Süreli görevin durumunu değiştir" action="Durumu değiştir" destructive={false} cancel={() => setDeadlineMove(null)}
          confirm={() => { setDeadlineMove(null); void moveTask(deadlineMove.task, deadlineMove.move); }}>
          <p className="font-medium">{deadlineMove.task.title}</p>
          <p>
            {TASK_DEADLINE_TYPE_OPTIONS.find((option) => option.value === deadlineMove.task.deadlineType)?.label}
            {deadlineMove.task.dueAt ? ': ' + formatDateTR(deadlineMove.task.dueAt) + ' · ' + dateTimeInputTR(deadlineMove.task.dueAt).slice(11) : ''}
          </p>
          <p>{STATUS_LABEL[deadlineMove.task.status]} → <b>{STATUS_LABEL[deadlineMove.move.status!]}</b></p>
          <p>Bu görev bir süreye bağlı. Durumunu değiştirmek istediğinizden emin olun.</p>
        </ConfirmDialog>
      )}
      <Card className="border-slate-200 shadow-sm">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Görev takibi</CardTitle>
              <p className="text-sm text-slate-500">
                Kişisel görevlerinizi ve dosyalarınıza bağlı işleri takip edin.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {!guest && <TrashLink tab="gorevler" className="h-11 rounded-xl" />}
              <Button
                type="button"
                onClick={() => openCreateModal('quick')}
                className="h-11 rounded-xl bg-gradient-to-r from-blue-600 to-slate-900 px-4 text-sm font-semibold text-white shadow-sm hover:from-blue-700 hover:to-slate-950"
              >
                + Görev Ekle
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {recordId ? (
            <p className="flex flex-wrap items-center gap-x-3 text-sm text-slate-700">
              Yalnız seçtiğiniz görev gösteriliyor.
              <Link href={'/dashboard/tasks' as Route} className="inline-block py-2 font-semibold underline underline-offset-4">Tüm görevleri göster</Link>
            </p>
          ) : <>
          <nav aria-label="Görev durumları" className="flex flex-wrap gap-2">
            {(['all','open','in_progress','done'] as const).map((value,i)=>{
              const count=[stats.total,stats.open,stats.inProgress,stats.done][i];
              const active=statusFilter===value&&!overdueOnly;
              if(!count&&!active&&value!=='all')return null;
              return <button key={value} type="button" aria-pressed={active}
                onClick={()=>{setStatusFilter(value);setOverdueOnly(false);setPriorityFilter('all');setQuery('')}}
                className={'rounded-lg border px-3 py-2 text-sm font-medium '+(active?'bg-slate-900 text-white':'bg-white text-slate-700')}>
                {['Tümü','Açık','Devam ediyor','Tamamlandı'][i]} · {isTasksLoading?'…':count}
              </button>
            })}
          </nav>

          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_190px]">
            <Input
              aria-label="Görev, dosya veya sorumlu ara"
              placeholder="Görev, dosya veya sorumlu adına göre ara"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />

            <select
              aria-label="Öncelik filtresi"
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
              aria-pressed={overdueOnly}
              onClick={() => {setStatusFilter('all');setOverdueOnly((prev) => !prev)}}
            >
              {overdueOnly ? 'Geciken Filtresi Açık' : 'Sadece Geciken'}
              {!isTasksLoading ? ` (${stats.overdue})` : ''}
            </Button>
            {overdueOnly ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => setOverdueOnly(false)}>
                Filtreyi Kapat
              </Button>
            ) : null}
            {order.length > 0 ? (
              <Button type="button" size="sm" variant="outline" onClick={() => {
                setOrder([]);
                setMoveNotice({ text: 'Görevler tarihe göre sıralandı.', undo: () => { setOrder(order); setMoveNotice(null); } });
              }}>
                Tarihe göre sırala
              </Button>
            ) : null}
          </div>
          </>}
          {filteredTasks.length > 0 && !recordId ? (
            <p className="text-xs text-slate-500">
              Görevi fareyle sürükleyip sırasını veya durumunu değiştirin. Klavye veya dokunmatik ekranda görevin “Taşı” tutamağını kullanın.
              {order.length > 0 && !guest ? ' Verdiğiniz sıra yalnız bu tarayıcıda saklanır.' : ''}
            </p>
          ) : null}

          {isTasksLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : isTasksError && !tasksData ? (
            <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-700">
              Görevler açılamadı. Bağlantınızı kontrol edip yeniden deneyin.
              <Button type="button" variant="outline" disabled={isTasksFetching} onClick={() => void refetch()}>Tekrar dene</Button>
            </div>
          ) : (
            <>
            {isTasksError && (
              <p role="alert" className="text-sm text-red-700">
                Liste yenilenemedi; son okunan hâli görünüyor.{' '}
                <button type="button" className="py-2 font-semibold underline" onClick={() => void refetch()}>Tekrar dene</button>
              </p>
            )}
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="card-table min-w-full text-sm">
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
                        {recordId ? 'Görev bulunamadı. Silinmiş olabilir veya erişim izniniz yoktur.' : tasks.length === 0 ? (
                          <>Henüz görev yok. <button type="button" className="inline-block py-2 underline" onClick={()=>openCreateModal('quick')}>Görev ekle</button></>
                        ) : (
                          <>Bu aramaya veya filtreye uyan görev yok. <button type="button" className="inline-block py-2 underline"
                            onClick={()=>{setStatusFilter('all');setPriorityFilter('all');setOverdueOnly(false);setQuery('')}}>Filtreleri temizle</button></>
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredTasks.map((task) => {
                      const taskOverdue = isTaskOverdue(task);
                      return (
                        <tr
                          key={task.id}
                          onPointerDown={updating ? undefined : drag.start(task, task.title)}
                          data-movable=""
                          data-dragging={drag.item?.id === task.id || undefined}
                          data-drop={'gorev:' + task.id}
                          data-insert={drag.spot?.key === 'gorev:' + task.id ? (drag.spot.lower ? 'after' : 'before') : undefined}
                          className={`border-t border-border ${taskOverdue ? 'bg-red-50/40 hover:bg-red-50/70' : 'hover:bg-slate-50/60'}`}
                        >
                          <td className="relative py-3 pl-9 pr-4">
                            <MoveGrip id={task.id} title={task.title} disabled={!!updating} open={() => setMoveTarget(task)} />
                            <p className="font-medium text-slate-900">{task.title}</p>
                            {task.description ? (
                              <p className="mt-1 line-clamp-2 text-xs text-slate-500">{task.description}</p>
                            ) : null}
                          </td>
                          <td data-label="Dosya" className="px-4 py-3">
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
                          <td className="card-auto px-4 py-3">
                            <label className="inline-flex items-center whitespace-nowrap text-xs font-medium">
                              <input
                                type="checkbox"
                                className="mr-2 h-4 w-4 align-middle accent-[#1a4447]"
                                aria-label={task.title + ' tamamlandı'}
                                checked={task.status === 'done'}
                                disabled={!!updating}
                                onChange={(event) => askMove(task, { status: event.target.checked ? 'done' : 'open' })}
                              />
                            {task.status==='done'?'Tamamlandı':task.status==='in_progress'?'Devam ediyor · Tamamla':'Açık · Tamamla'}
                            </label>
                          </td>
                          <td data-label="Öncelik" className="card-auto px-4 py-3">
                            <Badge variant={getPriorityVariant(task.priority)}>
                              {getPriorityLabel(task.priority)}
                            </Badge>
                          </td>
                          <td className="card-hide px-4 py-3">{task.assignedName ?? 'Atanmamış'}</td>
                          <td className="card-hide px-4 py-3">
                            {TASK_DEADLINE_TYPE_OPTIONS.find((option) => option.value === task.deadlineType)
                              ?.label ?? 'Genel Son Tarih'}
                          </td>
                          <td data-label="Son tarih" className="px-4 py-3" suppressHydrationWarning>
                            {task.dueAt ? (
                              <div className="flex flex-col gap-1">
                                <span>{formatDateTR(task.dueAt)} · {dateTimeInputTR(task.dueAt).slice(11)}</span>
                                {taskOverdue ? <Badge variant="critical">Gecikti</Badge> : null}
                              </div>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex">{[false,true].map(remove=><button key={String(remove)} type="button"
                             className={'mr-2 rounded-lg border px-3 py-2 text-xs font-semibold '+(remove?'border-red-200 bg-red-50 text-red-800':'border-slate-300 bg-white text-slate-800')} onClick={()=>{setChangeError('');setChange({task,remove,title:task.title,priority:task.priority,dueAt:task.dueAt?dateTimeInputTR(task.dueAt):''});}}>
                              {remove?'Sil':'Düzenle'}</button>)}</div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            </>
          )}
        </CardContent>
      </Card>

      {change && <WorkspaceDialog label={change.remove?'Görevi sil':'Görevi düzenle'} close={()=>setChange(null)} busy={!!updating} keepInput={!change.remove}>
        <form noValidate className="w-full max-w-md rounded-xl bg-white p-5" onSubmit={e=>{
          e.preventDefault();
          // Yarım girilmiş tarih boş değer verir; son tarih silinmiş sayılmasın.
          const due=e.currentTarget.elements.namedItem('dueAt');
          if(due instanceof HTMLInputElement && due.validity.badInput){problems.check({due:'Tarih ve saati eksiksiz girin.'});return;}
          void changeTask();
        }}>
          {change.remove?<p>“{change.task.title}” görevi {guest?'kalıcı olarak silinsin mi?':'çöp kutusuna taşınsın mı? İstediğiniz zaman geri alabilirsiniz.'}</p>:
          <div className="space-y-3 text-sm">
            <label className="block">Görev başlığı<Input {...problems.field('title')} maxLength={180} value={change.title} onChange={e=>setChange({...change,title:e.target.value})}/></label>
            {problems.message('title')}
            <label className="block">Son tarih ve saat (İstanbul)<Input type="datetime-local" lang="tr" name="dueAt" {...problems.field('due')} value={change.dueAt} onChange={e=>setChange({...change,dueAt:e.target.value})}/></label>
            {problems.message('due')}
            <label className="block">Öncelik
              <select className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm" value={change.priority}
                onChange={e=>setChange({...change,priority:e.target.value as TaskListItem['priority']})}>
                <option value="high">Acil</option><option value="normal">Normal</option><option value="low">Düşük</option>
              </select>
            </label>
          </div>}
          {changeError && <p role="alert" className="mt-3 text-sm text-red-700">{changeError}</p>}
          <div className="mt-4 flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={!!updating} onClick={()=>setChange(null)}>Vazgeç</Button>
            <Button type="submit" disabled={!!updating}>{change.remove?(guest?'Görevi sil':'Çöp kutusuna taşı'):'Kaydet'}</Button>
          </div>
        </form>
      </WorkspaceDialog>}
      {modalOpen ? (
        <WorkspaceDialog label="Görev ekle" close={() => setModalOpen(false)} busy={isSubmitting} keepInput>
          <form
            noValidate
            aria-label="Görev ekle"
            onSubmit={(e) => {
              e.preventDefault();
              // Yarım girilmiş tarih boş değer verir; görev fark edilmeden tarihsiz kaydedilmesin.
              const due = e.currentTarget.elements.namedItem('newDueAt');
              void submitTask(due instanceof HTMLInputElement && due.validity.badInput);
            }}
            className="flex max-h-[90dvh] w-full max-w-xl flex-col rounded-2xl bg-white p-5 shadow-xl"
          >
            <h2 className="text-lg font-semibold text-slate-900">Görev ekle</h2>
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
                  {...problems.field('newTitle')}
                />
              </label>
              {problems.message('newTitle')}
              <label className="block text-sm font-medium text-slate-700">
                Son tarih (isteğe bağlı)
                <span className="relative mt-1 flex rounded-lg border px-3 py-2 focus-within:ring-2">
                  {taskDueAt ? formatDateTR(taskDueAt)+' · '+taskDueAt.slice(11,16) : 'Gün.Ay.Yıl · Saat'}
                  <input type="datetime-local" lang="tr" name="newDueAt" {...problems.field('newDue')} aria-label="Son tarih ve saat (İstanbul)"
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    onClick={e=>e.currentTarget.showPicker?.()}
                    value={taskDueAt} onChange={e=>setTaskDueAt(e.target.value)}/>
                </span>
              </label>
              {problems.message('newDue')}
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
                      {item.title}{item.fileNo ? ' · ' + item.fileNo : ''}
                    </option>
                  ))}
                </select>
                {isCasesError && <p role="alert" className="mt-1 text-sm text-red-700">Dosyalar yüklenemedi. Pencereyi kapatıp sayfayı yenileyin.</p>}
              </div>

              <details className="rounded-lg border border-slate-200 p-3">
                <summary className="cursor-pointer text-sm font-medium text-slate-700">
                  Diğer seçenekler
                </summary>
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="task-priority" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                      Öncelik
                    </label>
                    <select id="task-priority"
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
                      <label htmlFor="task-assigned-to" className="block text-xs font-medium text-slate-500">Sorumlu</label>
                      <select id="task-assigned-to"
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
                      <label htmlFor="task-deadline-type" className="block text-xs font-medium text-slate-500">Yasal tarih türü</label>
                      <select id="task-deadline-type"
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
                        {isGeneratingTaskAssist ? 'Hazırlanıyor…' : 'Öneri al'}
                      </Button>
                    )}
                  </div>
                )}
                {entryMode === 'smart' ? (
                  <>
                    <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                      <div>
                        <label htmlFor="task-type" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                          Görev Tipi
                        </label>
                        <select id="task-type"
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
                        <label htmlFor="task-risk-level" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                          Risk Seviyesi
                        </label>
                        <select id="task-risk-level"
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
                        <label htmlFor="task-confidentiality" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                          Gizlilik
                        </label>
                        <select id="task-confidentiality"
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
                        <label htmlFor="task-court" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                          Mahkeme
                        </label>
                        <Input id="task-court" maxLength={180}
                          value={taskCourt}
                          onChange={(event) => setTaskCourt(event.target.value)}
                          placeholder="Örn. İstanbul 4. Asliye Hukuk"
                        />
                      </div>
                      <div>
                        <label htmlFor="task-court-file-no" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                          Dosya No
                        </label>
                        <Input id="task-court-file-no" maxLength={120}
                          value={taskCourtFileNo}
                          onChange={(event) => setTaskCourtFileNo(event.target.value)}
                          placeholder="Örn. 2025/217 E."
                        />
                      </div>
                      <div>
                        <label htmlFor="task-opponent" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                          Karşı Taraf
                        </label>
                        <Input id="task-opponent" maxLength={180}
                          value={taskOpponent}
                          onChange={(event) => setTaskOpponent(event.target.value)}
                          placeholder="Örn. ABC A.Ş."
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                      <div>
                        <label htmlFor="task-description" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                          Açıklama
                        </label>
                        <textarea id="task-description" maxLength={4000}
                          value={taskDescription}
                          onChange={(event) => setTaskDescription(event.target.value)}
                          className="min-h-24 w-full rounded-md border border-input bg-white px-3 py-2 text-sm"
                          placeholder="Görevin kapsamını yazın"
                        />
                      </div>
                      <div>
                        <label htmlFor="task-reference-input" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                          İlgili Not / Konuşma Referansları
                        </label>
                        <textarea id="task-reference-input"
                          value={taskReferenceInput}
                          onChange={(event) => setTaskReferenceInput(event.target.value)}
                          className="min-h-24 w-full rounded-md border border-input bg-white px-3 py-2 text-sm"
                          placeholder="Her satıra bir referans"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="task-attachment-notes" className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
                        Ek Açıklama / Belge Notu
                      </label>
                      <textarea id="task-attachment-notes" maxLength={1500}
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
            {formHint && <p role="status" className="mt-2 text-sm text-slate-700">{formHint}</p>}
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
              <Button type="submit" disabled={isSubmitting}>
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
      <DashboardTasksPageContent />
    </Suspense>
  );
}
