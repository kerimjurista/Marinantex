'use client';
import { displayPortalText } from '@/lib/portal/display-text';
import { calendarDates,dateTimeInputTR as toDateTimeLocal,formatDateTR } from '@/lib/date';
import { todayKey, timeZone, istanbulDate } from '@/lib/date';
import {useGuest,WorkspaceLink} from '@/components/guest/context';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { TrashLink } from '@/components/dashboard/move-to-trash';
import { useFieldErrors } from '@/components/ui/field-errors';
import { useDebounced } from '@/lib/use-debounced';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { focusMoved, MoveGrip, MoveNoticeBar, useDragMove, type DropSpot, type MoveNotice } from '@/components/ui/drag-move';
import { CalendarMoveDialog } from '@/components/dashboard/calendar-move-dialog';
import { isHearing, isLegalDeadline, moveToDay, moveToHour } from '@/lib/dashboard/move-records';

import { CALENDAR_VIEWS, readCalendarView, taskNeedsEvent } from '@/lib/dashboard/calendar-view';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Route } from 'next';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';

type CalendarCaseItem = {
  id: string;
  title: string;
  fileNo: string | null;
  status: 'open' | 'in_progress' | 'closed' | 'archived';
};

type CalendarEventKind = 'hearing' | 'service' | 'delivery' | 'deadline' | 'reminder';
type CalendarTemporalStatus = 'overdue' | 'today' | 'upcoming';
type CalendarSource = 'task_deadline' | 'timeline_event' | 'limitation_acceptance' | 'holiday';
type TaskStatus = 'open' | 'in_progress' | 'done';
type TaskPriority = 'low' | 'normal' | 'high';
type WorkflowStatus = 'planned' | 'prepared' | 'completed' | 'postponed';
type TaskType =
  | 'follow_up'
  | 'petition_drafting'
  | 'contract_review'
  | 'precedent_research'
  | 'hearing_preparation'
  | 'client_meeting'
  | 'service_tracking'
  | 'uyap_control';
type DeadlineType = 'due_date' | 'objection_deadline' | 'response_deadline' | 'hearing_date' | 'service_control';
type RiskLevel = 'low' | 'medium' | 'critical';
type Confidentiality = 'team' | 'restricted';

type CalendarListItem = {
  id: string;
  sourceId: string;
  source: CalendarSource;
  eventKind: CalendarEventKind;
  temporalStatus: CalendarTemporalStatus;
  when: string;
  title: string;
  description: string | null;
  caseId: string;
  caseTitle: string;
  caseFileNo: string | null;
  priority: TaskPriority | null;
  taskStatus: TaskStatus | null;
  assigneeId: string | null;
  assigneeName: string | null;
  taskType: TaskType | null;
  deadlineType: DeadlineType | null;
  riskLevel: RiskLevel | null;
  confidentiality: Confidentiality | null;
  workflowStatus: WorkflowStatus;
  linkedTaskId: string | null;
  linkedTimelineEventId: string | null;
  syncKind: 'task_deadline' | 'task_pre_reminder' | null;
  canEdit: boolean;
  canDelete: boolean;
};

type CalendarConflictWarning = {
  assigneeId: string;
  assigneeName: string | null;
  scheduledAt: string;
  windowMinutes: number;
  conflictCount: number;
  conflicts: Array<{
    source: 'office_task' | 'timeline_event';
    sourceId: string;
    title: string;
    when: string;
    caseId: string;
    caseTitle: string;
  }>;
};

type CalendarAssignee = {
  id: string;
  fullName: string | null;
  itemCount: number;
};

type CalendarResponse = {
  range: { from: string; to: string };
  summary: { total: number; overdue: number; today: number; upcoming: number };
  cases: CalendarCaseItem[];
  assignees: CalendarAssignee[];
  items: CalendarListItem[];
};

type CalendarHolidayApiResponse = {
  items?: Array<{
    id: string;
    date: string;
    name: string;
  }>;
  error?: string;
};

type CalendarWorkspaceMode = 'full' | 'calendar_only';

type CalendarWorkspaceProps = {
  mode?: CalendarWorkspaceMode;
};

const CALENDAR_SOURCE_ORDER: CalendarSource[] = ['task_deadline', 'timeline_event', 'limitation_acceptance', 'holiday'];

const CALENDAR_SOURCE_LABEL: Record<CalendarSource, string> = {
  task_deadline: 'Görevler',
  timeline_event: 'Takvim Etkinliği',
  limitation_acceptance: 'Süre Kayıtları',
  holiday: 'Resmî Tatiller',
};

const EVENT_KIND_OPTIONS: Array<{ value: CalendarEventKind; label: string }> = [
  { value: 'hearing', label: 'Duruşma' },
  { value: 'service', label: 'Tebligat' },
  { value: 'delivery', label: 'Teslim' },
  { value: 'deadline', label: 'Son Gün' },
  { value: 'reminder', label: 'Hatırlatma' },
];

const TASK_TYPE_OPTIONS: Array<{ value: TaskType; label: string }> = [
  { value: 'follow_up', label: 'Takip' },
  { value: 'petition_drafting', label: 'Dilekçe Hazırlama' },
  { value: 'contract_review', label: 'Sözleşme İnceleme' },
  { value: 'precedent_research', label: 'İçtihat Araştırma' },
  { value: 'hearing_preparation', label: 'Duruşma Hazırlığı' },
  { value: 'client_meeting', label: 'Müvekkil Görüşme' },
  { value: 'service_tracking', label: 'Tebligat Takip' },
  { value: 'uyap_control', label: 'UYAP Kontrol' },
];

const DEADLINE_TYPE_OPTIONS: Array<{ value: DeadlineType; label: string }> = [
  { value: 'due_date', label: 'Genel Son Tarih' },
  { value: 'objection_deadline', label: 'İtiraz Süresi' },
  { value: 'response_deadline', label: 'Cevap Süresi' },
  { value: 'hearing_date', label: 'Duruşma Tarihi' },
  { value: 'service_control', label: 'Tebligat Kontrol' },
];

const RISK_OPTIONS: Array<{ value: RiskLevel; label: string }> = [
  { value: 'low', label: 'Düşük' },
  { value: 'medium', label: 'Orta' },
  { value: 'critical', label: 'Kritik' },
];

const CONFIDENTIALITY_OPTIONS: Array<{ value: Confidentiality; label: string }> = [
  { value: 'team', label: 'Ekip' },
  { value: 'restricted', label: 'Sınırlı' },
];

const PRIORITY_OPTIONS: Array<{ value: TaskPriority; label: string }> = [
  { value: 'low', label: 'Düşük' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'Acil' },
];

const TASK_STATUS_OPTIONS: Array<{ value: TaskStatus; label: string }> = [
  { value: 'open', label: 'Açık' },
  { value: 'in_progress', label: 'Devam Eden' },
  { value: 'done', label: 'Tamamlandı' },
];

const WORKFLOW_STATUS_OPTIONS: Array<{ value: WorkflowStatus; label: string }> = [
  { value: 'planned', label: 'Planlandı' },
  { value: 'prepared', label: 'Hazırlandı' },
  { value: 'completed', label: 'Tamamlandı' },
  { value: 'postponed', label: 'Ertelendi' },
];

const SELECT_CLASS_NAME =
  'h-11 w-full rounded-xl border border-[var(--main-border,var(--border))] bg-[var(--main-surface-1,var(--surface))] px-3 text-sm text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--focus-ring,var(--primary))]';

function todayDateOnly() {
  return todayKey();
}

function plusDaysDateOnly(days: number) {
  return todayKey(new Date(Date.now() + days * 86400000));
}

function parseDateOnly(value: string) {
  const [year, month, day] = value.split('-').map((part) => Number(part));
  if (!year || !month || !day) {
    return new Date();
  }

  return new Date(year, month - 1, day, 0, 0, 0, 0);
}

function addDaysLocal(date: Date, days: number) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function startOfWeekMonday(date: Date) {
  const day = date.getDay();
  const mondayOffset = day === 0 ? -6 : 1 - day;
  return addDaysLocal(date, mondayOffset);
}

function startOfMonthLocal(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), 1, 0, 0, 0, 0);
}

function addMonthsLocal(date: Date, months: number) {
  // 31 Ocak'tan bir ay sonrası şubatın son günüdür; aksi halde şubat atlanır.
  const lastDay = new Date(date.getFullYear(), date.getMonth() + months + 1, 0).getDate();
  return new Date(date.getFullYear(), date.getMonth() + months, Math.min(date.getDate(), lastDay));
}

function toLocalDateKey(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
function toLocalDateKeyFromIso(value:string){return todayKey(value)}

function formatDateTimeTR(isoString: string) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '-';
  }

  return date.toLocaleString('tr-TR', {
    timeZone, year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatTimeTR(isoString: string) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '--:--';
  }

  return date.toLocaleTimeString('tr-TR', {
    timeZone, hour: '2-digit',
    minute: '2-digit',
  });
}

function eventKindLabel(kind: CalendarEventKind) {
  if (kind === 'hearing') return 'Duruşma';
  if (kind === 'service') return 'Tebligat';
  if (kind === 'delivery') return 'Teslim';
  if (kind === 'deadline') return 'Son Gün';
  return 'Hatırlatma';
}

function sourceLabel(source: CalendarSource) {
  if (source === 'task_deadline') return 'Görev';
  if (source === 'timeline_event') return 'Takvim Etkinliği';
  if (source === 'holiday') return 'Resmî Tatil';
  return 'Süre Onayı';
}

function eventKindVariant(kind: CalendarEventKind): 'blue' | 'orange' | 'critical' | 'muted' {
  if (kind === 'hearing') return 'blue';
  if (kind === 'service' || kind === 'delivery') return 'orange';
  if (kind === 'deadline') return 'critical';
  return 'muted';
}

function temporalStatusVariant(status: CalendarTemporalStatus): 'critical' | 'warning' | 'success' {
  if (status === 'overdue') return 'critical';
  if (status === 'today') return 'warning';
  return 'success';
}

function temporalStatusLabel(status: CalendarTemporalStatus) {
  if (status === 'overdue') return 'Geçmiş';
  if (status === 'today') return 'Bugün';
  return 'Yaklaşan';
}

function resolveTemporalStatusFromIso(isoString: string): CalendarTemporalStatus {
  const when = new Date(isoString);
  if (Number.isNaN(when.getTime())) {
    return 'upcoming';
  }

  const key=todayKey(when);
  return key < todayKey() ? 'overdue' : key===todayKey()?'today':'upcoming';
}

type ImportanceTone = 'high' | 'normal' | 'low' | 'holiday' | 'none';

function resolveImportanceTone(item: CalendarListItem): ImportanceTone {
  if (item.source === 'holiday') {
    return 'holiday';
  }

  if (item.priority === 'high' || item.riskLevel === 'critical') {
    return 'high';
  }

  if (item.priority === 'normal' || item.riskLevel === 'medium') {
    return 'normal';
  }

  if (item.priority === 'low' || item.riskLevel === 'low') {
    return 'low';
  }

  return 'none';
}

function importanceBadgeLabel(tone: ImportanceTone) {
  if (tone === 'high') return 'Önem: Acil';
  if (tone === 'normal') return 'Önem: Normal';
  if (tone === 'low') return 'Önem: Düşük';
  if (tone === 'holiday') return 'Resmî Tatil';
  return 'Önem: -';
}

function importanceBadgeVariant(tone: ImportanceTone): 'critical' | 'blue' | 'success' | 'warning' | 'muted' {
  if (tone === 'high') return 'critical';
  if (tone === 'normal') return 'blue';
  if (tone === 'low') return 'success';
  if (tone === 'holiday') return 'warning';
  return 'muted';
}

function importanceCardClass(tone: ImportanceTone) {
  if (tone === 'high') return 'border-l-4 border-l-red-500 bg-red-50/50';
  if (tone === 'normal') return 'border-l-4 border-l-blue-500 bg-blue-50/40';
  if (tone === 'low') return 'border-l-4 border-l-emerald-500 bg-emerald-50/40';
  if (tone === 'holiday') return 'border-l-4 border-l-amber-500 bg-amber-50/60';
  return 'border-l-4 border-l-slate-300 bg-slate-50';
}

function importanceDotClass(tone: ImportanceTone) {
  if (tone === 'high') return 'bg-red-500';
  if (tone === 'normal') return 'bg-blue-500';
  if (tone === 'low') return 'bg-emerald-500';
  if (tone === 'holiday') return 'bg-amber-500';
  return 'bg-slate-400';
}

// Normal önem varsayılan olduğundan ayrıca yazılmaz; tatilin zaten kendi rozeti vardır.
function showsImportance(tone: ImportanceTone) {
  return tone === 'high' || tone === 'low';
}

function CalendarCaseLink({ item }: { item: CalendarListItem }) {
  return (
    <WorkspaceLink className="block underline underline-offset-2" href={('/dashboard/cases/' + item.caseId) as Route}>
      {item.caseTitle}
    </WorkspaceLink>
  );
}

function sourceVariant(source: CalendarSource): 'blue' | 'orange' | 'success' | 'warning' {
  if (source === 'task_deadline') return 'orange';
  if (source === 'timeline_event') return 'blue';
  if (source === 'limitation_acceptance') return 'success';
  return 'warning';
}

function workflowStatusLabel(status: WorkflowStatus) {
  if (status === 'planned') return 'Planlandı';
  if (status === 'prepared') return 'Hazırlandı';
  if (status === 'completed') return 'Tamamlandı';
  return 'Ertelendi';
}

function workflowStatusVariant(status: WorkflowStatus): 'outline' | 'blue' | 'success' | 'warning' {
  if (status === 'prepared') return 'blue';
  if (status === 'completed') return 'success';
  if (status === 'postponed') return 'warning';
  return 'outline';
}

// Düzenlenemeyen kaydın nedeni.
function lockedLabel(item: CalendarListItem) {
  return item.source === 'limitation_acceptance' ? 'Süre onayından gelir' : 'Görevden otomatik gelir';
}

// Tatil iş sayılmaz; sayılara girmez.
const countRecords = (items: CalendarListItem[]) => items.filter((item) => item.source !== 'holiday').length;

const LOAD_ERROR = 'Takvim açılamadı. Bağlantınızı kontrol edip tekrar deneyin.';

// Gün görünümünde boş da olsa gösterilen saatler; kayıt bu saatlere bırakılabilir.
const DAY_HOURS = Array.from({ length: 12 }, (_, index) => index + 8);

// Bırakma yeri "gün" veya "gün|saat" biçimindedir.
function dropTime(item: CalendarListItem, spot: DropSpot) {
  const [day, hour] = spot.key.split('|');
  return hour ? moveToHour(day, Number(hour), spot.lower) : moveToDay(item.when, day);
}

const weekdayLabel = new Intl.DateTimeFormat('tr-TR', { weekday:'short', timeZone:'Europe/Istanbul' });
const weekdays = Array.from({length:7},(_,i)=>weekdayLabel.format(Date.UTC(2024,0,1+i,12)));

function formatWeekDayHeader(date: Date) {
  return date.toLocaleDateString('tr-TR', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
  });
}

function formatWeekRangeLabel(start: Date, end: Date) {
  const startLabel = start.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const endLabel = end.toLocaleDateString('tr-TR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  return `${startLabel} - ${endLabel}`;
}

function formatDayHeaderLabel(date: Date) {
  return date.toLocaleDateString('tr-TR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

function formatMonthHeaderLabel(date: Date) {
  return date.toLocaleDateString('tr-TR', {
    month: 'long',
    year: 'numeric',
  });
}

function toMonthInputValue(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

function monthInputToDateKey(value: string) {
  const [yearRaw, monthRaw] = value.split('-');
  const year = Number(yearRaw);
  const month = Number(monthRaw);
  if (!year || !month) {
    return null;
  }

  if (month < 1 || month > 12) return null;
  return todayKey(value + '-01') || null;
}

function taskTypeLabel(value: TaskType | null) {
  if (!value) return '-';
  return TASK_TYPE_OPTIONS.find((item) => item.value === value)?.label ?? value;
}

function deadlineTypeLabel(value: DeadlineType | null) {
  if (!value) return '-';
  return DEADLINE_TYPE_OPTIONS.find((item) => item.value === value)?.label ?? value;
}

function riskLevelLabel(value: RiskLevel | null) {
  if (!value) return '-';
  return RISK_OPTIONS.find((item) => item.value === value)?.label ?? value;
}

function confidentialityLabel(value: Confidentiality | null) {
  if (!value) return '-';
  return CONFIDENTIALITY_OPTIONS.find((item) => item.value === value)?.label ?? value;
}

import {calendarFile} from '@/lib/hukuk-ai/local-tools';
function CalendarTransfer({item}:{item:CalendarListItem}){
 if(item.source==='holiday')return null;
 return <a className="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300" download="Lexlieu.ics" href={'data:text/calendar;charset=utf-8,'+encodeURIComponent(calendarFile(item.when,item.id,item.title,item.caseTitle))}>Takvim dosyası (.ics)</a>
}
function buildGoogleCalendarUrl(item: CalendarListItem) {
  const startDate = new Date(item.when);
  if (Number.isNaN(startDate.getTime())) {
    return null;
  }

  const url = new URL('https://www.google.com/calendar/render');
  url.searchParams.append('action', 'TEMPLATE');
  url.searchParams.append('text', item.title);
  url.searchParams.append('dates', calendarDates(item.when, item.source === 'holiday'));
  url.searchParams.append('details', `${item.caseTitle}${item.description ? `\n\n${displayPortalText(item.description)}` : ''}`);

  return url.toString();
}

function toIsoFromDatetimeLocal(value: string) {
  const date = istanbulDate(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date.toISOString();
}

function formatConflictWarningText(conflictWarning: CalendarConflictWarning | null | undefined) {
  if (!conflictWarning || conflictWarning.conflictCount <= 0) {
    return null;
  }

  const assigneeLabel = conflictWarning.assigneeName ?? 'atanan kullanıcı';
  const sample = conflictWarning.conflicts.slice(0, 2).map((item) => `${formatTimeTR(item.when)} ${item.title}`);
  return `${assigneeLabel} için +/-${conflictWarning.windowMinutes} dakikada ${conflictWarning.conflictCount} çakışma bulundu${
    sample.length > 0 ? ` (${sample.join(', ')})` : ''
  }.`;
}

export function CalendarWorkspace({ mode = 'full' }: CalendarWorkspaceProps) {
  const guest=useGuest();
  const request=guest?.request ?? fetch;
  const isCalendarOnly = mode === 'calendar_only';
  const [fromDate, setFromDate] = useState(todayDateOnly());
  const [toDate, setToDate] = useState(plusDaysDateOnly(30));
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [viewMode, setViewMode] = useState<'day' | 'week' | 'month' | 'list'>(isCalendarOnly ? 'month' : 'week');
  const [viewAnchorDate, setViewAnchorDate] = useState(todayDateOnly());

  const [searchText, setSearchText] = useState('');
  const searchQuery = useDebounced(searchText.trim());
  const [filterWorkflowStatus, setFilterWorkflowStatus] = useState('');
  const [filterEventType, setFilterEventType] = useState('');
  const [filterAssigneeId, setFilterAssigneeId] = useState('');
  const [filterTaskType, setFilterTaskType] = useState('');
  const [filterDeadlineType, setFilterDeadlineType] = useState('');
  const [filterRiskLevel, setFilterRiskLevel] = useState('');
  const [filterConfidentiality, setFilterConfidentiality] = useState('');

  const [newCaseId, setNewCaseId] = useState('');
  const [newEventKind, setNewEventKind] = useState<CalendarEventKind>('hearing');
  const [newScheduledAt, setNewScheduledAt] = useState(toDateTimeLocal(new Date(Date.now() + 60 * 60 * 1000).toISOString()));
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [createTask, setCreateTask] = useState(false);
  const [newPriority, setNewPriority] = useState<TaskPriority>('normal');
  const [newAssignedTo, setNewAssignedTo] = useState('');
  const [newTaskType, setNewTaskType] = useState<TaskType>('follow_up');
  const [newDeadlineType, setNewDeadlineType] = useState<DeadlineType>('due_date');
  const [newRiskLevel, setNewRiskLevel] = useState<RiskLevel>('medium');
  const [newConfidentiality, setNewConfidentiality] = useState<Confidentiality>('team');
  const [adding,setAdding]=useState(false);
  const [formMessage, setFormMessage] = useState<string | null>(null);
  const [formFailed, setFormFailed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [editingItem, setEditingItem] = useState<CalendarListItem | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editWhen, setEditWhen] = useState('');
  const [editEventKind, setEditEventKind] = useState<CalendarEventKind>('reminder');
  const [editPriority, setEditPriority] = useState<TaskPriority>('normal');
  const [editWorkflow, setEditWorkflow] = useState<WorkflowStatus>('planned');
  const [editTaskStatus, setEditTaskStatus] = useState<TaskStatus>('open');
  const [editAssignedTo, setEditAssignedTo] = useState('');
  const [editTaskType, setEditTaskType] = useState<TaskType>('follow_up');
  const [editDeadlineType, setEditDeadlineType] = useState<DeadlineType>('due_date');
  const [editRiskLevel, setEditRiskLevel] = useState<RiskLevel>('medium');
  const [editConfidentiality, setEditConfidentiality] = useState<Confidentiality>('team');
  const [editMessage, setEditMessage] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const [confirmingRemoval, setConfirmingRemoval] = useState(false);
  const removeButton = useRef<HTMLButtonElement>(null);
  const [calendarSourceVisibility, setCalendarSourceVisibility] = useState<Record<CalendarSource, boolean>>({
    task_deadline: true,
    timeline_event: true,
    limitation_acceptance: true,
    holiday: true,
  });
  const [selectedDayKey, setSelectedDayKey] = useState(todayDateOnly());
  const [selectedCalendarItemId, setSelectedCalendarItemId] = useState('');

  // Görünüm ve gün adreste durur; sayfa yenilenince veya geri dönülünce aynı yer açılır.
  const viewRead = useRef(false);
  useEffect(() => {
    if (isCalendarOnly) return;
    if (!viewRead.current) {
      viewRead.current = true;
      const saved = readCalendarView(window.location.search);
      if (saved.view) setViewMode(saved.view);
      if (saved.day) {
        setViewAnchorDate(saved.day);
        setSelectedDayKey(saved.day);
      }
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set('gorunum', CALENDAR_VIEWS[viewMode]);
    url.searchParams.set('gun', viewAnchorDate);
    window.history.replaceState(window.history.state, '', url);
  }, [isCalendarOnly, viewMode, viewAnchorDate]);

  const weekStartDate = useMemo(() => startOfWeekMonday(parseDateOnly(viewAnchorDate)), [viewAnchorDate]);
  const weekEndDate = useMemo(() => addDaysLocal(weekStartDate, 6), [weekStartDate]);
  const monthAnchorDate = useMemo(() => parseDateOnly(viewAnchorDate), [viewAnchorDate]);
  const monthStartDate = useMemo(() => startOfMonthLocal(monthAnchorDate), [monthAnchorDate]);
  const monthGridStartDate = useMemo(() => startOfWeekMonday(monthStartDate), [monthStartDate]);
  const monthGridEndDate = useMemo(() => addDaysLocal(monthGridStartDate, 41), [monthGridStartDate]);
  const dayAnchorDate = useMemo(() => parseDateOnly(viewAnchorDate), [viewAnchorDate]);
  const dayAnchorKey = useMemo(() => toLocalDateKey(dayAnchorDate), [dayAnchorDate]);

  const effectiveFrom = useMemo(() => {
    if (viewMode === 'day') {
      return dayAnchorKey;
    }

    if (viewMode === 'week') {
      return toLocalDateKey(weekStartDate);
    }

    if (viewMode === 'month') {
      return toLocalDateKey(monthGridStartDate);
    }

    return fromDate;
  }, [dayAnchorKey, fromDate, monthGridStartDate, viewMode, weekStartDate]);

  const effectiveTo = useMemo(() => {
    if (viewMode === 'day') {
      return dayAnchorKey;
    }

    if (viewMode === 'week') {
      return toLocalDateKey(weekEndDate);
    }

    if (viewMode === 'month') {
      return toLocalDateKey(monthGridEndDate);
    }

    return toDate;
  }, [dayAnchorKey, monthGridEndDate, toDate, viewMode, weekEndDate]);

  const rangeProblem =
    viewMode !== 'list' ? ''
    : !fromDate || !toDate ? 'Başlangıç ve bitiş tarihlerini eksiksiz girin.'
    : toDate < fromDate ? 'Bitiş tarihi başlangıç tarihinden önce olamaz.'
    : '';

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery<CalendarResponse, Error>({
    enabled: !rangeProblem,
    // Duruşma ve süre eski hâliyle görünmesin: görünüm değişince de sunucudan okunur.
    staleTime: 0,
    queryKey: [
      'dashboard',
      'calendar',
      selectedCaseId,
      viewMode,
      effectiveFrom,
      effectiveTo,
      searchQuery,
      filterWorkflowStatus,
      filterEventType,
      filterAssigneeId,
      filterTaskType,
      filterDeadlineType,
      filterRiskLevel,
      filterConfidentiality,
    ],
    queryFn: async () => {
      const search = new URLSearchParams({
        from: effectiveFrom,
        to: effectiveTo,
      });

      if (selectedCaseId) {
        search.set('caseId', selectedCaseId);
      }
      if (searchQuery) {
        search.set('q', searchQuery);
      }
      if (filterWorkflowStatus) {
        search.set('status', filterWorkflowStatus);
      }
      if (filterEventType) {
        search.set('eventType', filterEventType);
      }
      if (filterAssigneeId) {
        search.set('assigneeId', filterAssigneeId);
      }
      if (filterTaskType) {
        search.set('taskType', filterTaskType);
      }
      if (filterDeadlineType) {
        search.set('deadlineType', filterDeadlineType);
      }
      if (filterRiskLevel) {
        search.set('riskLevel', filterRiskLevel);
      }
      if (filterConfidentiality) {
        search.set('confidentiality', filterConfidentiality);
      }

      const [calendarResponse, holidaysResponse] = await Promise.all([
        request(`/api/dashboard/calendar?${search.toString()}`, {
          cache: 'no-store',
        }),
        // Tatil listesi gelmese de duruşma ve süreler görünür.
        Promise.resolve(request(`/api/dashboard/calendar/holidays?from=${encodeURIComponent(effectiveFrom)}&to=${encodeURIComponent(effectiveTo)}`, {
          cache: 'no-store',
        })).catch(() => null),
      ]).catch(() => { throw new Error(LOAD_ERROR); });

      const payload = (await calendarResponse.json().catch(() => null)) as (CalendarResponse & { error?: string }) | null;
      if (!calendarResponse.ok || !payload) {
        throw new Error(payload?.error ?? LOAD_ERROR);
      }

      let holidayItems: CalendarListItem[] = [];
      const holidaysPayload = holidaysResponse?.ok ? ((await holidaysResponse.json().catch(() => null)) as CalendarHolidayApiResponse | null) : null;
      if (holidaysPayload) {
        holidayItems = (holidaysPayload.items ?? []).map((holiday) => {
          const when = `${holiday.date}T09:00:00+03:00`;
          const whenIso = new Date(when).toISOString();
          return {
            id: holiday.id,
            sourceId: holiday.id,
            source: 'holiday',
            eventKind: 'reminder',
            temporalStatus: resolveTemporalStatusFromIso(whenIso),
            when: whenIso,
            title: holiday.name,
            description: holiday.name === 'Adli tatil' ? 'Adli tatil' : 'Resmî tatil',
            caseId: '',
            caseTitle: holiday.name === 'Adli tatil' ? 'Adli tatil' : 'Resmî tatil',
            caseFileNo: null,
            priority: null,
            taskStatus: null,
            assigneeId: null,
            assigneeName: null,
            taskType: null,
            deadlineType: null,
            riskLevel: null,
            confidentiality: null,
            workflowStatus: 'planned',
            linkedTaskId: null,
            linkedTimelineEventId: null,
            syncKind: null,
            canEdit: false,
            canDelete: false,
          };
        });
      }

      const mergedItems = [...payload.items, ...holidayItems].sort((left, right) => left.when.localeCompare(right.when));
      return {
        ...payload,
        items: mergedItems,
      };
    },
  });

  // Genel bakış, Görevler ve dosya sayfası da takvimdeki değişikliği eski hâliyle göstermesin.
  const queryClient = useQueryClient();
  function refresh() {
    void queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'assistant', refetchType: 'none' });
    return refetch();
  }

  // Taşınan kayıt, sunucu yanıtı beklenmeden yeni yerinde görünür.
  const [placed, setPlaced] = useState<{ id: string; when: string } | null>(null);
  const [moving, setMoving] = useState(false);
  const [moveNotice, setMoveNotice] = useState<MoveNotice | null>(null);
  const [moveTarget, setMoveTarget] = useState<CalendarListItem | null>(null);
  const [confirmMove, setConfirmMove] = useState<{ item: CalendarListItem; when: string } | null>(null);
  const items = useMemo(()=>(data?.items ?? []).map((item)=>item.id===placed?.id?{...item,when:placed.when}:item),[data,placed]);
  const cases = useMemo(()=>data?.cases ?? [],[data]);
  const assignees = data?.assignees ?? [];
  // Görev, seçili tarihlerde işi olmayan ekip üyesine de atanabilir.
  const { data: teamMembers = [] } = useQuery<Array<{ id: string; fullName: string | null }>, Error>({
    queryKey: ['dashboard', 'tasks', 'team-members'],
    queryFn: async () => {
      const response = await request('/api/office/team/members', { cache: 'no-store' });
      const payload = (await response.json()) as { members?: Array<{ id: string; fullName: string | null }> };
      if (!response.ok) throw new Error('Ekip üyeleri alınamadı.');
      return payload.members ?? [];
    },
    staleTime: 1000 * 60 * 5,
  });
  const assignable = [...teamMembers, ...assignees.filter((item) => !teamMembers.some((member) => member.id === item.id))];
  const summary = data?.summary ?? { total: 0, overdue: 0, today: 0, upcoming: 0 };
  const visibleCalendarItems = useMemo(() => {
    if (!isCalendarOnly) {
      return items;
    }

    return items.filter((item) => calendarSourceVisibility[item.source]);
  }, [calendarSourceVisibility, isCalendarOnly, items]);
  const holidayItems = useMemo(
    () =>
      items
        .filter((item) => item.source === 'holiday')
        .sort((left, right) => left.when.localeCompare(right.when)),
    [items],
  );

  useEffect(() => {
    if (isCalendarOnly && viewMode === 'list') {
      setViewMode('month');
    }
  }, [isCalendarOnly, viewMode]);

  const linkedCaseRead = useRef(false);
  useEffect(() => {
    if (linkedCaseRead.current) return;

    if (cases.length > 0) {
      const params = new URLSearchParams(window.location.search);
      const linked = cases.find(c => c.id === params.get('caseId'));
      linkedCaseRead.current = true;
      // Dosya yalnız adreste istendiyse seçili gelir; yanlış dosyaya kayıt açılmaz.
      if (linked) setNewCaseId(linked.id);
      if (linked && params.get('openHearing') === '1') {
        setAdding(true);
        setNewEventKind('hearing');
        requestAnimationFrame(() => document.getElementById('new-hearing-case')?.focus());
      }
    }
  }, [cases]);

  const groupedItems = useMemo(() => {
    return visibleCalendarItems.reduce<Record<string, CalendarListItem[]>>((acc, item) => {
      const key = toLocalDateKeyFromIso(item.when);
      if (!key) {
        return acc;
      }

      const current = acc[key] ?? [];
      current.push(item);
      acc[key] = current;
      return acc;
    }, {});
  }, [visibleCalendarItems]);

  const sortedDays = useMemo(() => Object.keys(groupedItems).sort(), [groupedItems]);
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, index) => addDaysLocal(weekStartDate, index)), [weekStartDate]);
  const weekItemsByDay = useMemo(() => {
    const map = new Map<string, CalendarListItem[]>();
    visibleCalendarItems.forEach((item) => {
      const key = toLocalDateKeyFromIso(item.when);
      if (!key) {
        return;
      }

      const current = map.get(key) ?? [];
      current.push(item);
      map.set(key, current);
    });

    map.forEach((value, key) => {
      map.set(
        key,
        [...value].sort((left, right) => {
          return left.when.localeCompare(right.when);
        }),
      );
    });

    return map;
  }, [visibleCalendarItems]);

  const dayItems = useMemo(() => weekItemsByDay.get(dayAnchorKey) ?? [], [dayAnchorKey, weekItemsByDay]);
  const selectedDayItems = useMemo(() => weekItemsByDay.get(selectedDayKey) ?? [], [selectedDayKey, weekItemsByDay]);
  const selectedCalendarItem = useMemo(
    () => visibleCalendarItems.find((item) => item.id === selectedCalendarItemId) ?? null,
    [selectedCalendarItemId, visibleCalendarItems],
  );

  useEffect(() => {
    if (selectedDayKey < effectiveFrom || selectedDayKey > effectiveTo) {
      setSelectedDayKey(dayAnchorKey);
    }
  }, [dayAnchorKey, effectiveFrom, effectiveTo, selectedDayKey]);

  useEffect(() => {
    if (selectedDayItems.length === 0) {
      setSelectedCalendarItemId('');
      return;
    }

    const stillExists = selectedDayItems.some((item) => item.id === selectedCalendarItemId);
    if (!stillExists) {
      setSelectedCalendarItemId(selectedDayItems[0].id);
    }
  }, [selectedCalendarItemId, selectedDayItems]);

  const dayHourGroups = useMemo(() => {
    const groups = new Map<number, CalendarListItem[]>();
    dayItems.forEach((item) => {
      const date = new Date(item.when);
      if (Number.isNaN(date.getTime())) {
        return;
      }

      const hour = item.source === 'holiday' ? -1 : Number(formatTimeTR(item.when).slice(0,2));
      const current = groups.get(hour) ?? [];
      current.push(item);
      groups.set(hour, current);
    });

    if (dayItems.some((item) => item.canEdit)) {
      for (const hour of DAY_HOURS) if (!groups.has(hour)) groups.set(hour, []);
    }

    return [...groups.entries()]
      .sort((left, right) => left[0] - right[0])
      .map(([hour, hourItems]) => ({
        hour,
        items: [...hourItems].sort((left, right) => left.when.localeCompare(right.when)),
      }));
  }, [dayItems]);

  const monthGridDays = useMemo(
    () => Array.from({ length: 42 }, (_, index) => addDaysLocal(monthGridStartDate, index)),
    [monthGridStartDate],
  );
  const sourceCounts = useMemo(() => {
    return CALENDAR_SOURCE_ORDER.reduce<Record<CalendarSource, number>>((acc, source) => {
      acc[source] = items.filter((item) => item.source === source).length;
      return acc;
    }, {} as Record<CalendarSource, number>);
  }, [items]);
  const selectedDayDate = useMemo(() => parseDateOnly(selectedDayKey), [selectedDayKey]);
  const selectedDayLabel = useMemo(() => formatDayHeaderLabel(selectedDayDate), [selectedDayDate]);
  const upcomingItems = useMemo(() => {
    const now = new Date().toISOString();
    return visibleCalendarItems.filter((item) => item.when >= now).slice(0, 8);
  }, [visibleCalendarItems]);
  const upcomingHolidayItems = useMemo(() => {
    const now = new Date().toISOString();
    return holidayItems.filter((item) => todayKey(item.when) >= todayKey(now)).slice(0, 5);
  }, [holidayItems]);

  function selectDay(dayKey: string, opts?: { anchor?: boolean }) {
    setSelectedDayKey(dayKey);
    if (opts?.anchor) {
      setViewAnchorDate(dayKey);
    }
  }

  function selectCalendarItem(item: CalendarListItem) {
    setSelectedCalendarItemId(item.id);
    const dayKey = toLocalDateKeyFromIso(item.when);
    if (dayKey) {
      setSelectedDayKey(dayKey);
      setViewAnchorDate(dayKey);
    }
  }

  function jumpToToday() {
    if (viewMode === 'list') {
      setFromDate(todayDateOnly());
      setToDate(plusDaysDateOnly(30));
      return;
    }

    const today = todayDateOnly();
    setViewAnchorDate(today);
    setSelectedDayKey(today);
  }

  function movePeriod(step: -1 | 1) {
    if (rangeProblem) return;
    if (viewMode === 'list') {
      const from = parseDateOnly(fromDate);
      const to = parseDateOnly(toDate);
      const rangeDays = Math.max(1, Math.round((to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000)) + 1);
      setFromDate(toLocalDateKey(addDaysLocal(from, step * rangeDays)));
      setToDate(toLocalDateKey(addDaysLocal(to, step * rangeDays)));
      return;
    }

    const anchor = parseDateOnly(viewAnchorDate);
    if (viewMode === 'day') {
      setViewAnchorDate(toLocalDateKey(addDaysLocal(anchor, step)));
      return;
    }

    if (viewMode === 'week') {
      setViewAnchorDate(toLocalDateKey(addDaysLocal(anchor, step * 7)));
      return;
    }

    setViewAnchorDate(toLocalDateKey(addMonthsLocal(anchor, step)));
  }

  const periodLabel = useMemo(() => {
    if (viewMode === 'day') {
      return formatDayHeaderLabel(dayAnchorDate);
    }

    if (viewMode === 'week') {
      return formatWeekRangeLabel(weekStartDate, weekEndDate);
    }

    if (viewMode === 'month') {
      return formatMonthHeaderLabel(monthStartDate);
    }

    return rangeProblem ? 'Tarih aralığı eksik veya ters' : `${formatDateTR(fromDate)} - ${formatDateTR(toDate)}`;
  }, [rangeProblem, dayAnchorDate, fromDate, monthStartDate, toDate, viewMode, weekEndDate, weekStartDate]);

  const activeFilters = [searchText, selectedCaseId, filterWorkflowStatus, filterEventType, filterAssigneeId, filterTaskType, filterDeadlineType, filterRiskLevel, filterConfidentiality].filter(Boolean).length;
  function clearFilters() {
    setSearchText('');
    setSelectedCaseId('');
    setFilterWorkflowStatus('');
    setFilterEventType('');
    setFilterAssigneeId('');
    setFilterTaskType('');
    setFilterDeadlineType('');
    setFilterRiskLevel('');
    setFilterConfidentiality('');
  }

  function startEditing(item: CalendarListItem) {
    setEditingItem(item);
    requestAnimationFrame(()=>document.querySelector('.agenda-edit')?.scrollIntoView({block:'center'}));
    setEditTitle(item.title);
    setEditDescription(item.description ?? '');
    setEditWhen(toDateTimeLocal(item.when));
    setEditEventKind(item.eventKind);
    setEditPriority(item.priority ?? 'normal');
    setEditWorkflow(item.workflowStatus);
    setEditTaskStatus(item.taskStatus ?? 'open');
    setEditAssignedTo(item.assigneeId ?? '');
    setEditTaskType(item.taskType ?? 'follow_up');
    setEditDeadlineType(item.deadlineType ?? 'due_date');
    setEditRiskLevel(item.riskLevel ?? 'medium');
    setEditConfidentiality(item.confidentiality ?? 'team');
    setEditMessage(null);
    setFormMessage(null);
  }

  async function moveItem(item: CalendarListItem, when: string, undoing = false) {
    setMoving(true);
    setPlaced({ id: item.id, when });
    setMoveNotice(null);
    // Başarısız geri alma yeniden denenebilir.
    const retry = undoing ? () => void moveItem(item, when, true) : undefined;
    // Açık düzenleme formu eski tarihi taşır; kaydedilirse taşımayı geri çevirir.
    if (editingItem?.id === item.id) cancelEditing();
    try {
      const response = await request('/api/dashboard/calendar', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: item.source, itemId: item.sourceId, caseId: item.caseId, scheduledAt: when }),
      });
      const payload = (await response.json()) as { error?: string; conflictWarning?: CalendarConflictWarning | null };
      if (!response.ok) {
        setMoveNotice({ error: true, undo: retry, text: `“${item.title}” taşınamadı. ${payload.error ?? 'Tekrar deneyin.'}` });
        return;
      }
      await refresh();
      const conflictText = formatConflictWarningText(payload.conflictWarning);
      setMoveNotice({
        text: `“${item.title}” ${undoing ? 'eski tarihine alındı' : 'taşındı'}: ${formatDateTimeTR(when)}.${conflictText ? ' ' + conflictText : ''}`,
        undo: undoing ? undefined : () => void moveItem({ ...item, when }, item.when, true),
      });
    } catch {
      setMoveNotice({ error: true, undo: retry, text: `“${item.title}” taşınırken bağlantı hatası oluştu. Takvimi yenileyip tarihi kontrol edin.` });
    } finally {
      setPlaced(null);
      setMoving(false);
      focusMoved(item.id);
    }
  }

  function askMove(item: CalendarListItem, when: string | null) {
    if (!when || moving || Date.parse(when) === Date.parse(item.when)) return;
    if (isHearing(item) || isLegalDeadline(item)) setConfirmMove({ item, when });
    else void moveItem(item, when);
  }

  const drag = useDragMove<CalendarListItem>({
    describe: (item, spot) => {
      const when = dropTime(item, spot);
      return when && Date.parse(when) !== Date.parse(item.when) ? 'Yeni tarih: ' + formatDateTimeTR(when) : null;
    },
    onDrop: (item, spot) => askMove(item, dropTime(item, spot)),
  });
  const canMove = (item: CalendarListItem) => item.canEdit && !isCalendarOnly;
  const dragProps = (item: CalendarListItem) =>
    canMove(item) && !moving
      ? { onPointerDown: drag.start(item, item.title), 'data-movable': true, 'data-dragging': drag.item?.id === item.id || undefined }
      : {};
  const dropProps = (key: string) => ({ 'data-drop': key, 'data-over': drag.spot?.key === key || undefined });
  const grip = (item: CalendarListItem) =>
    canMove(item) ? <MoveGrip id={item.id} title={item.title} disabled={moving} open={() => setMoveTarget(item)} /> : null;

  function cancelEditing() {
    setEditingItem(null);
    setEditMessage(null);
  }

  const problems = useFieldErrors();
  async function updateCalendarItem() {
    if (!editingItem) {
      return;
    }

    const scheduledAtIso = toIsoFromDatetimeLocal(editWhen);
    if (
      problems.check({
        editTitle: editTitle.trim().length < 3 && 'Başlık en az 3 karakter olmalı.',
        editWhen: !scheduledAtIso && 'Tarih ve saati eksiksiz girin.',
      })
    ) return;

    setIsEditing(true);
    setEditMessage(null);

    try {
      const body: Record<string, unknown> = {
        source: editingItem.source,
        itemId: editingItem.sourceId,
        caseId: editingItem.caseId,
        title: editTitle.trim(),
        description: editDescription.trim() || null,
        scheduledAt: scheduledAtIso,
      };

      if (editingItem.source === 'timeline_event') {
        body.eventKind = editEventKind;
        body.workflowStatus = editWorkflow;
      }

      if (editingItem.source === 'task_deadline') {
        body.priority = editPriority;
        body.status = editTaskStatus;
        body.assignedTo = editAssignedTo || null;
        body.taskType = editTaskType;
        body.deadlineType = editDeadlineType;
        body.riskLevel = editRiskLevel;
        body.confidentiality = editConfidentiality;
      }

      const response = await request('/api/dashboard/calendar', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      const payload = (await response.json()) as { error?: string; conflictWarning?: CalendarConflictWarning | null };
      if (!response.ok) {
        setEditMessage(payload.error ?? 'Takvim kaydı güncellenemedi.');
        return;
      }

      const conflictText = formatConflictWarningText(payload.conflictWarning);
      setMoveNotice(null);
      setFormFailed(false);
      const hidden = editingItem.source === 'task_deadline' && editTaskStatus === 'done' && filterWorkflowStatus !== 'completed';
      if (hidden) setFormMessage('Görev tamamlandı ve takvimden kalktı. Görmek için filtrelerde durumu “Tamamlandı” seçin.');
      else setFormMessage(conflictText ? `Takvim kaydı güncellendi. ${conflictText}` : 'Takvim kaydı güncellendi.');
      await refresh();
      cancelEditing();
    } catch {
      setEditMessage('Takvim kaydı güncellenirken ağ hatası oluştu.');
    } finally {
      setIsEditing(false);
    }
  }

  function keepCalendarItem() {
    setConfirmingRemoval(false);
    requestAnimationFrame(() => removeButton.current?.focus());
  }

  async function removeCalendarItem() {
    if (!editingItem || isRemoving) {
      return;
    }
    setConfirmingRemoval(false);
    setIsRemoving(true);
    setEditMessage(null);

    try {
      const response = await request('/api/dashboard/calendar', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: editingItem.source,
          itemId: editingItem.sourceId,
          caseId: editingItem.caseId,
        }),
      });

      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        setEditMessage(payload.error ?? 'Takvim kaydı silinemedi.');
        return;
      }

      setMoveNotice(null);
      setFormFailed(false);
      setFormMessage(editingItem.source === 'task_deadline' ? 'Görev takvimden kaldırıldı.' : guest ? 'Takvim kaydı silindi.' : 'Takvim kaydı çöp kutusuna taşındı.');
      await refresh();
      cancelEditing();
    } catch {
      setEditMessage('Kayıt silme sırasında ağ hatası oluştu.');
    } finally {
      setIsRemoving(false);
    }
  }

  async function createCalendarEvent() {
    const scheduledAtIso = newScheduledAt ? toIsoFromDatetimeLocal(newScheduledAt) : null;
    if (
      problems.check({
        newCase: !newCaseId && 'Lütfen bir dosya seçin.',
        newWhen: !scheduledAtIso && 'Tarih ve saat seçiniz.',
        newTitle: newTitle.trim().length < 3 && 'Başlık en az 3 karakter olmalı.',
      })
    ) return;

    setIsSubmitting(true);
    setFormFailed(true);
    setFormMessage(null);

    try {
      const response = await request('/api/dashboard/calendar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caseId: newCaseId,
          title: newTitle.trim(),
          description: newDescription.trim() || undefined,
          eventKind: newEventKind,
          scheduledAt: scheduledAtIso,
          createTask,
          priority: createTask ? newPriority : undefined,
          assignedTo: createTask ? newAssignedTo || undefined : undefined,
          taskType: createTask ? newTaskType : undefined,
          deadlineType: createTask ? newDeadlineType : undefined,
          riskLevel: createTask ? newRiskLevel : undefined,
          confidentiality: createTask ? newConfidentiality : undefined,
        }),
      });

      const payload = (await response.json()) as { error?: string; eventSaved?: boolean; conflictWarning?: CalendarConflictWarning | null };
      if (!response.ok) {
        setFormMessage(payload.error ?? 'Takvim kaydı oluşturulamadı.');
        // Etkinlik yazıldı; form dolu kalırsa ikinci kez eklenir.
        if (payload.eventSaved) {
          setNewTitle('');
          setNewDescription('');
          await refresh();
        }
        return;
      }

      const savedText = !createTask ? 'Takvim kaydı eklendi' : taskNeedsEvent(newEventKind) ? 'Etkinlik ve görev eklendi' : 'Görev takvime eklendi';
      const successText = `${savedText}: ${formatDateTimeTR(scheduledAtIso ?? '')}.`;
      setFormFailed(false);
      const conflictText = formatConflictWarningText(payload.conflictWarning);
      setFormMessage(conflictText ? `${successText} ${conflictText}` : successText);
      setNewTitle('');
      setNewDescription('');
      setNewEventKind('hearing');
      setNewScheduledAt(toDateTimeLocal(new Date(Date.now() + 60 * 60 * 1000).toISOString()));
      setCreateTask(false);
      await refresh();
    } catch {
      setFormMessage('Takvim kaydı sırasında ağ hatası oluştu.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className={isCalendarOnly?"space-y-4":"agenda-board"}>
      {drag.preview}
      <MoveNoticeBar notice={drag.item ? null : moveNotice} close={() => setMoveNotice(null)} />
      {moveTarget ? (
        <CalendarMoveDialog title={moveTarget.title} when={moveTarget.when} close={() => setMoveTarget(null)}
          move={(when) => { setMoveTarget(null); askMove(moveTarget, when); }} />
      ) : null}
      {confirmMove ? (
        <ConfirmDialog title={isHearing(confirmMove.item) ? 'Duruşmayı taşı' : 'Süre kaydını taşı'} action={isHearing(confirmMove.item) ? 'Duruşmayı taşı' : 'Süreyi taşı'}
          destructive={false} cancel={() => setConfirmMove(null)}
          confirm={() => { setConfirmMove(null); void moveItem(confirmMove.item, confirmMove.when); }}>
          <p className="font-medium">{confirmMove.item.title}</p>
          <p>{formatDateTimeTR(confirmMove.item.when)} → <b>{formatDateTimeTR(confirmMove.when)}</b></p>
          <p>
            {isHearing(confirmMove.item)
              ? 'Takvimdeki tarihi değiştirmek mahkemenin verdiği duruşma gününü değiştirmez. Yeni tarihin doğru olduğundan emin olun.'
              : 'Takvimdeki tarihi değiştirmek yasal süreyi uzatmaz. Yeni tarihin doğru olduğundan emin olun.'}
          </p>
        </ConfirmDialog>
      ) : null}
      {confirmingRemoval && editingItem ? (
        <WorkspaceDialog label={editingItem.source === 'task_deadline' ? 'Takvimden kaldır' : 'Takvim kaydını sil'} close={keepCalendarItem}>
          <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-[var(--text)]">
            <h2 className="text-lg font-semibold">{editingItem.source === 'task_deadline' ? 'Takvimden kaldır' : 'Takvim kaydını sil'}</h2>
            <p className="mt-3 text-sm font-medium">{editingItem.title}</p>
            <p className="my-4 text-sm">
              {editingItem.source === 'task_deadline'
                ? 'Görev silinmez, ancak son tarihi ve takvim kaydı kaldırılır.'
                : guest ? 'Bu takvim kaydı silinsin mi? Bu işlem geri alınamaz.' : 'Bu kayıt çöp kutusuna taşınsın mı? İstediğiniz zaman geri alabilirsiniz.'}
            </p>
            <div className="flex flex-wrap justify-end gap-3">
              <Button autoFocus variant="outline" onClick={keepCalendarItem}>Vazgeç</Button>
              <Button variant="destructive" onClick={removeCalendarItem}>
                {editingItem.source === 'task_deadline' ? 'Takvimden Kaldır' : guest ? 'Sil' : 'Çöp kutusuna taşı'}
              </Button>
            </div>
          </div>
        </WorkspaceDialog>
      ) : null}
      {!isCalendarOnly ? (
        <Card>
          <CardHeader className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="agenda-date">{periodLabel}</h2>
                <p className="text-sm text-slate-500">Duruşmalar, görevler ve süreler</p>
              </div>
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
                <button
                  type="button"
                  aria-pressed={viewMode === 'day'}
                  onClick={() => setViewMode('day')}
                  className={
                    viewMode === 'day'
                      ? 'rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white'
                      : 'rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100'
                  }
                >
                  Gün
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === 'week'}
                  onClick={() => setViewMode('week')}
                  className={
                    viewMode === 'week'
                      ? 'rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white'
                      : 'rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100'
                  }
                >
                  Hafta
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === 'month'}
                  onClick={() => setViewMode('month')}
                  className={
                    viewMode === 'month'
                      ? 'rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white'
                      : 'rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100'
                  }
                >
                  Ay
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === 'list'}
                  onClick={() => setViewMode('list')}
                  className={
                    viewMode === 'list'
                      ? 'rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white'
                      : 'rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100'
                  }
                >
                  Liste
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
              {!guest && <TrashLink tab="takvim" />}
              <button className="calendar-new" aria-expanded={adding} onClick={()=>{setAdding(!adding);setFormMessage(null);if(!adding)requestAnimationFrame(()=>document.getElementById('new-hearing-case')?.focus())}}>{adding?'Formu kapat':'+ Etkinlik ekle'}</button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 grid-cols-[1fr_auto]">
              <div>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <Button type="button" variant="outline" size="sm" className="rounded-lg" onClick={() => movePeriod(-1)}>
                    Önceki
                  </Button>
                  <Button type="button" variant="outline" size="sm" className="rounded-lg" onClick={jumpToToday}>
                    Bugün
                  </Button>
                  <Button type="button" variant="outline" size="sm" className="rounded-lg" onClick={() => movePeriod(1)}>
                    Sonraki
                  </Button>

                </div>
              </div>
              <div className="flex items-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => refetch()}
                  disabled={isFetching}
                  className="w-full rounded-xl"
                  size="sm"
                >
                  {isFetching ? 'Yenileniyor...' : 'Yenile'}
                </Button>
              </div>
            </div>

            {viewMode === 'list' ? (
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-2">
                <div>
                  <label htmlFor="takvim-from-date" className="mb-1 block text-xs text-slate-500">Başlangıç</label>
                  <Input id="takvim-from-date" type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} aria-invalid={Boolean(rangeProblem)} aria-describedby={rangeProblem ? 'takvim-range-problem' : undefined} className="h-11" />
                </div>
                <div>
                  <label htmlFor="takvim-to-date" className="mb-1 block text-xs text-slate-500">Bitiş</label>
                  <Input id="takvim-to-date" type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} aria-invalid={Boolean(rangeProblem)} aria-describedby={rangeProblem ? 'takvim-range-problem' : undefined} className="h-11" />
                </div>
                {rangeProblem ? <p id="takvim-range-problem" role="alert" className="field-error text-sm md:col-span-2">{rangeProblem}</p> : null}
              </div>
            ) : null}

<details className="agenda-filters"><summary>Arama ve filtreler {activeFilters || ''}</summary>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label htmlFor="takvim-search-text" className="mb-1 block text-xs text-slate-500">Arama</label>
                <Input id="takvim-search-text"
                  value={searchText}
                  onChange={(event) => setSearchText(event.target.value)}
                  placeholder="Başlık, dosya, sorumlu..."
                  className="h-11"
                />
              </div>
              <div>
                <label htmlFor="takvim-selected-case-id" className="mb-1 block text-xs text-slate-500">Dosya Filtresi</label>
                <select id="takvim-selected-case-id"
                  value={selectedCaseId}
                  onChange={(event) => setSelectedCaseId(event.target.value)}
                  className={SELECT_CLASS_NAME}
                >
                  <option value="">Tüm dosyalar</option>
                  {cases.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="takvim-filter-workflow-status" className="mb-1 block text-xs text-slate-500">Durum</label>
                <select id="takvim-filter-workflow-status"
                  value={filterWorkflowStatus}
                  onChange={(event) => setFilterWorkflowStatus(event.target.value)}
                  className={SELECT_CLASS_NAME}
                >
                  <option value="">Tüm durumlar</option>
                  {WORKFLOW_STATUS_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="takvim-filter-event-type" className="mb-1 block text-xs text-slate-500">Etkinlik Türü</label>
                <select id="takvim-filter-event-type" value={filterEventType} onChange={(event) => setFilterEventType(event.target.value)} className={SELECT_CLASS_NAME}>
                  <option value="">Tüm etkinlik türleri</option>
                  {EVENT_KIND_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="takvim-filter-assignee-id" className="mb-1 block text-xs text-slate-500">Sorumlu</label>
                <select id="takvim-filter-assignee-id" value={filterAssigneeId} onChange={(event) => setFilterAssigneeId(event.target.value)} className={SELECT_CLASS_NAME}>
                  <option value="">Tüm sorumlular</option>
                  {assignees.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.fullName ?? 'Adsız üye'} ({item.itemCount})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <details><summary>Gelişmiş filtreler</summary>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label htmlFor="takvim-filter-task-type" className="mb-1 block text-xs text-slate-500">Görev Tipi</label>
                <select id="takvim-filter-task-type" value={filterTaskType} onChange={(event) => setFilterTaskType(event.target.value)} className={SELECT_CLASS_NAME}>
                  <option value="">Tüm görev tipleri</option>
                  {TASK_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="takvim-filter-deadline-type" className="mb-1 block text-xs text-slate-500">Süre Tipi</label>
                <select id="takvim-filter-deadline-type"
                  value={filterDeadlineType}
                  onChange={(event) => setFilterDeadlineType(event.target.value)}
                  className={SELECT_CLASS_NAME}
                >
                  <option value="">Tüm süre tipleri</option>
                  {DEADLINE_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="takvim-filter-risk-level" className="mb-1 block text-xs text-slate-500">Risk</label>
                <select id="takvim-filter-risk-level" value={filterRiskLevel} onChange={(event) => setFilterRiskLevel(event.target.value)} className={SELECT_CLASS_NAME}>
                  <option value="">Tüm risk seviyeleri</option>
                  {RISK_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="takvim-filter-confidentiality" className="mb-1 block text-xs text-slate-500">Gizlilik</label>
                <select id="takvim-filter-confidentiality"
                  value={filterConfidentiality}
                  onChange={(event) => setFilterConfidentiality(event.target.value)}
                  className={SELECT_CLASS_NAME}
                >
                  <option value="">Tüm seviyeler</option>
                  {CONFIDENTIALITY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            </details>
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-lg"
                onClick={clearFilters}
              >
                Filtreleri Temizle
              </Button>
            </div>

</details>
            {isLoading ? <div role="status" className="agenda-counts"><span className="sr-only">Takvim yükleniyor…</span>{[1,2,3,4].map(n=><Skeleton key={n} className="h-16 rounded-xl"/>)}</div>:isError?null:<div className="agenda-counts">
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                <p className="text-xs text-slate-500">Toplam</p>
                <p className="text-2xl font-semibold text-slate-900">{summary.total}</p>
              </div>
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3">
                <p className="text-xs text-red-600/80">Geçmiş</p>
                <p className="text-2xl font-semibold text-red-600">{summary.overdue}</p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
                <p className="text-xs text-amber-700/80">Bugün</p>
                <p className="text-2xl font-semibold text-amber-600">{summary.today}</p>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3">
                <p className="text-xs text-emerald-700/80">Yaklaşan</p>
                <p className="text-2xl font-semibold text-emerald-600">{summary.upcoming}</p>
              </div>
            </div>}
          </CardContent>
        </Card>
      ) : null}

      {isCalendarOnly ? (
        <Card className="overflow-hidden border-slate-200 shadow-sm">
          <div className="bg-[radial-gradient(circle_at_top_right,#dbeafe_0%,#0f172a_55%,#0b1120_100%)] px-4 py-4 text-white sm:px-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.18em] text-blue-100">Takvim</p>
                <h2 className="mt-1 text-xl font-semibold">{periodLabel}</h2>
                <p className="mt-1 text-sm text-blue-100">Görevler, etkinlikler ve resmî tatiller aynı akış üzerinde.</p>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs sm:min-w-[220px]">
                <div className="rounded-lg border border-white/15 bg-white/10 px-3 py-2">
                  <p className="text-blue-100">Toplam Kayıt</p>
                  <p className="text-lg font-semibold text-white">{summary.total}</p>
                </div>
                <div className="rounded-lg border border-white/15 bg-white/10 px-3 py-2">
                  <p className="text-blue-100">Resmî Tatil</p>
                  <p className="text-lg font-semibold text-white">{holidayItems.length}</p>
                </div>
              </div>
            </div>
          </div>
          <CardContent className="space-y-3 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
                <button
                  type="button"
                  aria-pressed={viewMode === 'day'}
                  onClick={() => setViewMode('day')}
                  className={
                    viewMode === 'day'
                      ? 'rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white'
                      : 'rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100'
                  }
                >
                  Gün
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === 'week'}
                  onClick={() => setViewMode('week')}
                  className={
                    viewMode === 'week'
                      ? 'rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white'
                      : 'rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100'
                  }
                >
                  Hafta
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === 'month'}
                  onClick={() => setViewMode('month')}
                  className={
                    viewMode === 'month'
                      ? 'rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white'
                      : 'rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100'
                  }
                >
                  Ay
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" size="sm" className="rounded-lg" onClick={() => movePeriod(-1)}>
                  Önceki
                </Button>
                <Button type="button" variant="outline" size="sm" className="rounded-lg" onClick={jumpToToday}>
                  Bugün
                </Button>
                <Button type="button" variant="outline" size="sm" className="rounded-lg" onClick={() => movePeriod(1)}>
                  Sonraki
                </Button>
                <Input aria-label="Ay seç"
                  type="month"
                  value={toMonthInputValue(monthStartDate)}
                  onChange={(event) => {
                    const next = monthInputToDateKey(event.target.value);
                    if (next) {
                      setViewAnchorDate(next);
                      setSelectedDayKey(next);
                      setViewMode('month');
                    }
                  }}
                  className="h-9 w-[170px]"
                />
                <Button type="button" variant="outline" size="sm" className="rounded-lg" onClick={() => refetch()} disabled={isFetching}>
                  {isFetching ? 'Yenileniyor...' : 'Yenile'}
                </Button>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label htmlFor="takvim-search-text" className="mb-1 block text-xs text-slate-500">Arama</label>
                <Input id="takvim-search-text"
                  value={searchText}
                  onChange={(event) => setSearchText(event.target.value)}
                  placeholder="Başlık, dosya, sorumlu..."
                  className="h-10"
                />
              </div>
              <div>
                <label htmlFor="takvim-selected-case-id" className="mb-1 block text-xs text-slate-500">Dosya</label>
                <select id="takvim-selected-case-id" value={selectedCaseId} onChange={(event) => setSelectedCaseId(event.target.value)} className={SELECT_CLASS_NAME}>
                  <option value="">Tüm dosyalar</option>
                  {cases.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="takvim-filter-assignee-id" className="mb-1 block text-xs text-slate-500">Sorumlu</label>
                <select id="takvim-filter-assignee-id" value={filterAssigneeId} onChange={(event) => setFilterAssigneeId(event.target.value)} className={SELECT_CLASS_NAME}>
                  <option value="">Tüm sorumlular</option>
                  {assignees.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.fullName ?? 'Adsız üye'} ({item.itemCount})
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="critical">Kritik</Badge>
              <Badge variant="blue">Normal</Badge>
              <Badge variant="success">Düşük</Badge>
              <Badge variant="warning">Resmî Tatil</Badge>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {!isCalendarOnly ? (
        <Card className="agenda-load">
          <CardHeader>
            <CardTitle>Sorumluların iş yükü</CardTitle>
            <CardDescription>Seçili tarih aralığındaki sorumlu bazlı görev dağılımı.</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading ? <Skeleton className="h-14 w-full"/> : isError?null:assignees.length === 0 ? (
              <p className="text-sm text-slate-500">Sorumlu dağılımı için kayıt bulunamadı.</p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
                {assignees.map((item) => {
                  const isSelected = filterAssigneeId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setFilterAssigneeId(isSelected ? '' : item.id)}
                      className={
                        isSelected
                          ? 'rounded-xl border border-blue-300 bg-blue-50 px-4 py-3 text-left'
                          : 'rounded-xl border border-slate-200 bg-white px-4 py-3 text-left hover:border-slate-300'
                      }
                    >
                      <p className="text-xs text-slate-500">Sorumlu</p>
                      <p className="mt-1 text-sm font-medium text-slate-900">{item.fullName ?? 'Adsız üye'}</p>
                      <p className="mt-2 text-lg font-semibold text-slate-900">{item.itemCount} kayıt</p>
                    </button>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      {!isCalendarOnly && adding ? (
        <Card className="agenda-add">
          <CardHeader>
            <CardTitle>Yeni etkinlik</CardTitle>
            <CardDescription>Duruşma, tebligat, teslim veya son gün kaydını tek adımda açın.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label htmlFor="new-hearing-case" className="mb-1 block text-xs text-slate-500">Dosya</label>
              <select
                id="new-hearing-case" {...problems.field('newCase')} value={newCaseId}
                onChange={(event) => setNewCaseId(event.target.value)}
                className={SELECT_CLASS_NAME}
              >
                <option value="">{cases.length === 0 ? 'Dosya bulunamadı' : 'Dosya seçin'}</option>
                {cases.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title}
                  </option>
                ))}
              </select>
              {problems.message('newCase')}
            </div>

            <div>
              <label htmlFor="takvim-new-event-kind" className="mb-1 block text-xs text-slate-500">Etkinlik Türü</label>
              <select id="takvim-new-event-kind"
                value={newEventKind}
                onChange={(event) => setNewEventKind(event.target.value as CalendarEventKind)}
                className={SELECT_CLASS_NAME}
              >
                {EVENT_KIND_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <label htmlFor="takvim-new-scheduled-at" className="mb-1 block text-xs text-slate-500">Tarih-Saat</label>
              <Input id="takvim-new-scheduled-at" {...problems.field('newWhen')}
                type="datetime-local"
                value={newScheduledAt}
                onChange={(event) => setNewScheduledAt(event.target.value)}
                className="h-11"
              />
              {problems.message('newWhen')}
            </div>
            <div>
              <label htmlFor="takvim-new-title" className="mb-1 block text-xs text-slate-500">Başlık</label>
              <Input id="takvim-new-title" {...problems.field('newTitle')}
                value={newTitle}
                maxLength={200}
                onChange={(event) => setNewTitle(event.target.value)}
                placeholder="Örn. Duruşma hazırlığı"
                className="h-11"
              />
              {problems.message('newTitle')}
            </div>
          </div>

          <div>
            <label htmlFor="takvim-new-description" className="mb-1 block text-xs text-slate-500">Not</label>
            <Textarea id="takvim-new-description"
              value={newDescription}
              maxLength={2000}
              onChange={(event) => setNewDescription(event.target.value)}
              placeholder="Opsiyonel açıklama"
              className="min-h-[96px]"
            />
          </div>

          <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={createTask}
              onChange={(event) => setCreateTask(event.target.checked)}
              className="h-4 w-4"
            />
            Görev oluştur ve otomatik hatırlatmaları etkinleştir
          </label>

          {createTask && taskNeedsEvent(newEventKind) ? (
            <p className="text-sm text-slate-600">Etkinlik ve görev ayrı kaydedilir. Tarih değişirse ikisini de taşıyın.</p>
          ) : null}
          {createTask ? (
            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label htmlFor="takvim-new-priority" className="mb-1 block text-xs text-slate-500">Öncelik</label>
                <select id="takvim-new-priority" value={newPriority} onChange={(event) => setNewPriority(event.target.value as TaskPriority)} className={SELECT_CLASS_NAME}>
                  {PRIORITY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="takvim-new-assigned-to" className="mb-1 block text-xs text-slate-500">Sorumlu</label>
                <select id="takvim-new-assigned-to" value={newAssignedTo} onChange={(event) => setNewAssignedTo(event.target.value)} className={SELECT_CLASS_NAME}>
                  <option value="">Ben / Varsayılan</option>
                  {assignable.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.fullName ?? 'Adsız üye'}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="takvim-new-task-type" className="mb-1 block text-xs text-slate-500">Görev Tipi</label>
                <select id="takvim-new-task-type" value={newTaskType} onChange={(event) => setNewTaskType(event.target.value as TaskType)} className={SELECT_CLASS_NAME}>
                  {TASK_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="takvim-new-deadline-type" className="mb-1 block text-xs text-slate-500">Süre Tipi</label>
                <select id="takvim-new-deadline-type"
                  value={newDeadlineType}
                  onChange={(event) => setNewDeadlineType(event.target.value as DeadlineType)}
                  className={SELECT_CLASS_NAME}
                >
                  {DEADLINE_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="takvim-new-risk-level" className="mb-1 block text-xs text-slate-500">Risk</label>
                <select id="takvim-new-risk-level" value={newRiskLevel} onChange={(event) => setNewRiskLevel(event.target.value as RiskLevel)} className={SELECT_CLASS_NAME}>
                  {RISK_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="takvim-new-confidentiality" className="mb-1 block text-xs text-slate-500">Gizlilik</label>
                <select id="takvim-new-confidentiality"
                  value={newConfidentiality}
                  onChange={(event) => setNewConfidentiality(event.target.value as Confidentiality)}
                  className={SELECT_CLASS_NAME}
                >
                  {CONFIDENTIALITY_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : null}

          {formMessage ? <p role={formFailed ? 'alert' : 'status'} className={formFailed ? 'field-error text-sm' : 'text-sm text-slate-700'}>{formMessage}</p> : null}

          <div className="flex justify-end">
            <Button type="button" onClick={createCalendarEvent} disabled={isSubmitting} className="rounded-xl px-6" size="sm">
              {isSubmitting ? 'Kaydediliyor...' : 'Etkinlik Ekle'}
            </Button>
          </div>
          </CardContent>
        </Card>
      ) : null}

      {!isCalendarOnly && editingItem ? (
        <Card className="agenda-edit">
          <CardHeader>
            <CardTitle>Kayıt Düzenle</CardTitle>
            <label className="block text-sm">Dosya
              <Input readOnly value={editingItem.caseTitle} />
            </label>
            {editingItem.source === 'timeline_event' && <label className="block text-sm">Durum
              <select className={SELECT_CLASS_NAME} value={editWorkflow} onChange={event=>setEditWorkflow(event.target.value as WorkflowStatus)}>
                {WORKFLOW_STATUS_OPTIONS.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>}
            <CardDescription>
              {editingItem.source === 'task_deadline'
                ? 'Görev takvim kaydını ve bağlı otomatik hatırlatmaları günceller.'
                : 'Takvim kaydını günceller.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid gap-3 md:grid-cols-2">
              <div>
                <label htmlFor="takvim-edit-title" className="mb-1 block text-xs text-slate-500">Başlık</label>
                <Input id="takvim-edit-title" {...problems.field('editTitle')} value={editTitle} maxLength={200} onChange={(event) => setEditTitle(event.target.value)} className="h-11" />
                {problems.message('editTitle')}
              </div>
              <div>
                <label htmlFor="takvim-edit-when" className="mb-1 block text-xs text-slate-500">Tarih-Saat</label>
                <Input id="takvim-edit-when" type="datetime-local" {...problems.field('editWhen')} value={editWhen} onChange={(event) => setEditWhen(event.target.value)} className="h-11" />
                {problems.message('editWhen')}
              </div>
            </div>

            <div>
              <label htmlFor="takvim-edit-description" className="mb-1 block text-xs text-slate-500">Açıklama</label>
              <Textarea id="takvim-edit-description" value={editDescription} maxLength={4000} onChange={(event) => setEditDescription(event.target.value)} className="min-h-[84px]" />
            </div>

            {editingItem.source === 'timeline_event' ? (
              <div>
                <label htmlFor="takvim-edit-event-kind" className="mb-1 block text-xs text-slate-500">Etkinlik Türü</label>
                <select id="takvim-edit-event-kind"
                  value={editEventKind}
                  onChange={(event) => setEditEventKind(event.target.value as CalendarEventKind)}
                  className={SELECT_CLASS_NAME}
                >
                  {EVENT_KIND_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            {editingItem.source === 'task_deadline' ? (
              <div className="grid gap-3 md:grid-cols-3">
                <div>
                  <label htmlFor="takvim-edit-priority" className="mb-1 block text-xs text-slate-500">Öncelik</label>
                  <select id="takvim-edit-priority"
                    value={editPriority}
                    onChange={(event) => setEditPriority(event.target.value as TaskPriority)}
                    className={SELECT_CLASS_NAME}
                  >
                    {PRIORITY_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="takvim-edit-task-status" className="mb-1 block text-xs text-slate-500">Durum</label>
                  <select id="takvim-edit-task-status"
                    value={editTaskStatus}
                    onChange={(event) => setEditTaskStatus(event.target.value as TaskStatus)}
                    className={SELECT_CLASS_NAME}
                  >
                    {TASK_STATUS_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="takvim-edit-assigned-to" className="mb-1 block text-xs text-slate-500">Sorumlu</label>
                  <select id="takvim-edit-assigned-to" value={editAssignedTo} onChange={(event) => setEditAssignedTo(event.target.value)} className={SELECT_CLASS_NAME}>
                    <option value="">Boş / Atanmamış</option>
                    {assignable.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.fullName ?? 'Adsız üye'}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="takvim-edit-task-type" className="mb-1 block text-xs text-slate-500">Görev Tipi</label>
                  <select id="takvim-edit-task-type" value={editTaskType} onChange={(event) => setEditTaskType(event.target.value as TaskType)} className={SELECT_CLASS_NAME}>
                    {TASK_TYPE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="takvim-edit-deadline-type" className="mb-1 block text-xs text-slate-500">Süre Tipi</label>
                  <select id="takvim-edit-deadline-type"
                    value={editDeadlineType}
                    onChange={(event) => setEditDeadlineType(event.target.value as DeadlineType)}
                    className={SELECT_CLASS_NAME}
                  >
                    {DEADLINE_TYPE_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="takvim-edit-risk-level" className="mb-1 block text-xs text-slate-500">Risk</label>
                  <select id="takvim-edit-risk-level" value={editRiskLevel} onChange={(event) => setEditRiskLevel(event.target.value as RiskLevel)} className={SELECT_CLASS_NAME}>
                    {RISK_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="takvim-edit-confidentiality" className="mb-1 block text-xs text-slate-500">Gizlilik</label>
                  <select id="takvim-edit-confidentiality"
                    value={editConfidentiality}
                    onChange={(event) => setEditConfidentiality(event.target.value as Confidentiality)}
                    className={SELECT_CLASS_NAME}
                  >
                    {CONFIDENTIALITY_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : null}

            {editMessage ? <p role="alert" className="field-error text-sm">{editMessage}</p> : null}

            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={cancelEditing} size="sm" className="rounded-lg">
                İptal
              </Button>
              <Button type="button" variant="outline" onClick={updateCalendarItem} disabled={isEditing || isRemoving} size="sm" className="rounded-lg">
                {isEditing ? 'Kaydediliyor...' : 'Kaydı Güncelle'}
              </Button>
              {editingItem.canDelete ? (
                <Button ref={removeButton} type="button" variant="destructive" aria-haspopup="dialog" onClick={() => setConfirmingRemoval(true)} disabled={isEditing || isRemoving} size="sm" className="rounded-lg">
                  {isRemoving
                    ? 'İşleniyor...'
                    : editingItem.source === 'task_deadline'
                      ? 'Takvimden Kaldır'
                      : 'Sil'}
                </Button>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {formMessage && !adding ? <p role="status" className="text-sm text-slate-700">{formMessage}</p> : null}

      <Card className={isCalendarOnly?undefined:"agenda-flow"}>
        <CardHeader>
          <CardTitle>Ajanda</CardTitle>
          <CardDescription>
            {viewMode === 'day'
              ? 'Günlük saat gruplu görünüm'
              : viewMode === 'week'
                ? 'Haftalık takvim görünümü'
                : viewMode === 'month'
                  ? 'Aylık takvim görünümü'
                  : 'Tarih sıralı etkinlik listesi'}
          </CardDescription>
          {!isCalendarOnly && viewMode !== 'list' && items.some((item) => item.canEdit) ? (
            <p className={`text-xs text-slate-500 ${viewMode === 'month' ? 'hidden md:block' : ''}`}>
              Kaydı fareyle başka {viewMode === 'day' ? 'saate' : 'güne'} sürükleyin. Klavye veya dokunmatik ekranda kaydın “Taşı” tutamağını kullanın.
            </p>
          ) : null}
          {!isCalendarOnly && activeFilters > 0 ? (
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
              <span>{activeFilters} filtre açık; bazı kayıtlar gizli olabilir.</span>
              <Button type="button" size="sm" variant="outline" className="rounded-lg" onClick={clearFilters}>Tümünü göster</Button>
            </div>
          ) : null}
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : isError ? (
            <div role="alert" className="space-y-3">
              <p className="text-sm text-orange-600">{error?.message ?? LOAD_ERROR}</p>
              <Button type="button" size="sm" variant="outline" className="rounded-lg" disabled={isFetching} onClick={() => refetch()}>Tekrar dene</Button>
            </div>
          ) : isCalendarOnly ? (
            <div className="grid gap-4 lg:grid-cols-[260px_320px]">
              <aside className="space-y-3">
                <section className="rounded-2xl border border-slate-200 bg-white p-3">
                  <div className="mb-3 flex items-center justify-between">
                    <p className="text-sm font-semibold text-slate-700">{formatMonthHeaderLabel(monthStartDate)}</p>
                    <span className="text-xs text-slate-500">{visibleCalendarItems.length} kayıt</span>
                  </div>
                  <div className="mb-2 grid grid-cols-7 gap-1 text-center text-[10px] font-semibold uppercase text-slate-400">
                    {['P', 'S', 'C', 'P', 'C', 'C', 'P'].map((label, index) => (
                      <span key={`${label}-${index}`}>{label}</span>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-1">
                    {monthGridDays.map((day) => {
                      const dayKey = toLocalDateKey(day);
                      const dayItems = weekItemsByDay.get(dayKey) ?? [];
                      const inCurrentMonth = day.getMonth() === monthStartDate.getMonth();
                      const isSelected = dayKey === selectedDayKey;
                      const isToday = dayKey === todayDateOnly();
                      return (
                        <button
                          key={`mini-${dayKey}`}
                          type="button"
                          onClick={() => selectDay(dayKey, { anchor: true })}
                          className={
                            isSelected
                              ? 'flex h-8 items-center justify-center rounded-lg bg-slate-900 text-xs font-semibold text-white'
                              : inCurrentMonth
                                ? 'relative flex h-8 items-center justify-center rounded-lg text-xs text-slate-700 hover:bg-slate-100'
                                : 'relative flex h-8 items-center justify-center rounded-lg text-xs text-slate-400 hover:bg-slate-100'
                          }
                        >
                          {day.getDate()}
                          {isToday && !isSelected ? (
                            <span className="absolute inset-0 rounded-lg border border-blue-400/80" aria-hidden="true" />
                          ) : null}
                          {dayItems.length > 0 ? (
                            <span
                              className={
                                isSelected
                                  ? 'absolute bottom-0.5 h-1.5 w-1.5 rounded-full bg-white'
                                  : 'absolute bottom-0.5 h-1.5 w-1.5 rounded-full bg-slate-400'
                              }
                              aria-hidden="true"
                            />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Kaynaklar</p>
                  <div className="mt-2 space-y-2">
                    {CALENDAR_SOURCE_ORDER.map((source) => {
                      const active = calendarSourceVisibility[source];
                      return (
                        <button
                          key={source}
                          type="button"
                          onClick={() =>
                            setCalendarSourceVisibility((prev) => ({
                              ...prev,
                              [source]: !prev[source],
                            }))
                          }
                          className={
                            active
                              ? 'flex w-full items-center justify-between rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-left'
                              : 'flex w-full items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-left opacity-70'
                          }
                        >
                          <div className="flex items-center gap-2">
                            <span className={active ? 'h-2.5 w-2.5 rounded-full bg-slate-900' : 'h-2.5 w-2.5 rounded-full bg-slate-300'} />
                            <span className="text-xs font-medium text-slate-700">{CALENDAR_SOURCE_LABEL[source]}</span>
                          </div>
                          <Badge variant={sourceVariant(source)}>{sourceCounts[source] ?? 0}</Badge>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Durum Özeti</p>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <div className="rounded-lg bg-red-50 px-2 py-2">
                      <p className="text-[10px] text-red-700">Geçmiş</p>
                      <p className="text-sm font-semibold text-red-700">{summary.overdue}</p>
                    </div>
                    <div className="rounded-lg bg-amber-50 px-2 py-2">
                      <p className="text-[10px] text-amber-700">Bugün</p>
                      <p className="text-sm font-semibold text-amber-700">{summary.today}</p>
                    </div>
                    <div className="rounded-lg bg-emerald-50 px-2 py-2">
                      <p className="text-[10px] text-emerald-700">Yaklaşan</p>
                      <p className="text-sm font-semibold text-emerald-700">{summary.upcoming}</p>
                    </div>
                    <div className="rounded-lg bg-blue-50 px-2 py-2">
                      <p className="text-[10px] text-blue-700">Seçili Gün</p>
                      <p className="text-sm font-semibold text-blue-700">{selectedDayItems.length}</p>
                    </div>
                  </div>
                </section>
              </aside>

              {false && (
                <section className="rounded-2xl border border-slate-200 bg-white p-3">
                {viewMode === 'day' ? (
                  dayHourGroups.length === 0 ? (
                    <p className="text-sm text-slate-500">Seçili gün için takvim kaydı bulunmuyor.</p>
                  ) : (
                    <div className="space-y-3">
                      {dayHourGroups.map((group) => (
                        <section key={`calendar-only-day-${group.hour}`} className="rounded-xl border border-slate-200 bg-white">
                          <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700">
                            {group.hour < 0 ? 'Tüm gün' : String(group.hour).padStart(2, '0') + ':00'}
                          </div>
                          <ul className="space-y-2 p-3">
                            {group.items.map((item) => {
                              const importanceTone = resolveImportanceTone(item);
                              const isSelected = selectedCalendarItemId === item.id;
                              return (
                                <li key={`calendar-only-day-item-${item.id}`}>
                                  <button
                                    type="button"
                                    onClick={() => selectCalendarItem(item)}
                                    className={
                                      isSelected
                                        ? `w-full rounded-lg border border-slate-900 px-3 py-2 text-left shadow-sm ${importanceCardClass(importanceTone)}`
                                        : `w-full rounded-lg border border-slate-200 px-3 py-2 text-left ${importanceCardClass(importanceTone)}`
                                    }
                                  >
                                    <div className="flex flex-wrap items-center gap-2">
                                      <Badge variant={eventKindVariant(item.eventKind)}>{eventKindLabel(item.eventKind)}</Badge>
                                      <Badge variant={importanceBadgeVariant(importanceTone)}>{importanceBadgeLabel(importanceTone)}</Badge>
                                      <Badge variant={sourceVariant(item.source)}>{sourceLabel(item.source)}</Badge>
                                      <span className="text-xs text-slate-500">{item.source === 'holiday' ? 'Tüm gün' : formatTimeTR(item.when)}</span>
                                    </div>
                                    <p className="mt-1 text-sm font-medium text-slate-900">{item.title}</p>
                                    <p className="text-xs text-slate-600">
                                      {item.caseTitle}
                                      {item.caseFileNo ? ` - Dosya No: ${item.caseFileNo}` : ''}
                                    </p>
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        </section>
                      ))}
                    </div>
                  )
                ) : viewMode === 'week' ? (
                  <div className="space-y-3">
                    <div className="overflow-x-auto">
                      <div className="grid min-w-[820px] grid-cols-7 gap-2">
                        {weekDays.map((day) => {
                          const dayKey = toLocalDateKey(day);
                          const dayItems = weekItemsByDay.get(dayKey) ?? [];
                          const isSelectedDay = dayKey === selectedDayKey;
                          return (
                            <section
                              key={`calendar-only-week-${dayKey}`}
                              className={isSelectedDay ? 'rounded-xl border border-slate-900 bg-white' : 'rounded-xl border border-slate-200 bg-white'}
                            >
                              <button
                                type="button"
                                onClick={() => selectDay(dayKey, { anchor: true })}
                                className={
                                  isSelectedDay
                                    ? 'w-full border-b border-slate-200 bg-slate-900 px-3 py-2 text-left text-white'
                                    : 'w-full border-b border-slate-200 bg-slate-50 px-3 py-2 text-left'
                                }
                              >
                                <p className={isSelectedDay ? 'text-xs font-semibold uppercase tracking-wide text-slate-100' : 'text-xs font-semibold uppercase tracking-wide text-slate-500'}>
                                  {formatWeekDayHeader(day)}
                                </p>
                                <p className={isSelectedDay ? 'text-xs text-slate-100' : 'text-xs text-slate-600'}>{dayItems.length} kayıt</p>
                              </button>
                              <ul className="max-h-[420px] space-y-2 overflow-y-auto p-2">
                                {dayItems.length === 0 ? (
                                  <li className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-2 py-2 text-xs text-slate-400">
                                    Kayıt yok
                                  </li>
                                ) : (
                                  dayItems.map((item) => {
                                    const importanceTone = resolveImportanceTone(item);
                                    const isSelected = selectedCalendarItemId === item.id;
                                    return (
                                      <li key={`calendar-only-week-item-${item.id}`}>
                                        <button
                                          type="button"
                                          onClick={() => selectCalendarItem(item)}
                                          className={
                                            isSelected
                                              ? `w-full rounded-lg border border-slate-900 px-2 py-2 text-left shadow-sm ${importanceCardClass(importanceTone)}`
                                              : `w-full rounded-lg border border-slate-200 px-2 py-2 text-left ${importanceCardClass(importanceTone)}`
                                          }
                                        >
                                          <p className="text-[11px] font-semibold text-slate-500">{item.source === 'holiday' ? 'Tüm gün' : formatTimeTR(item.when)}</p>
                                          <p className="mt-1 break-words text-xs font-medium text-slate-800">{item.title}</p>
                                          <Badge variant={sourceVariant(item.source)} className="mt-1 text-[10px]">
                                            {sourceLabel(item.source)}
                                          </Badge>
                                        </button>
                                      </li>
                                    );
                                  })
                                )}
                              </ul>
                            </section>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-7 gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      {weekdays.map((label) => (
                        <div key={`calendar-only-month-label-${label}`} className="rounded-lg bg-slate-50 px-2 py-1 text-center">
                          {label}
                        </div>
                      ))}
                    </div>
                    <div className="overflow-x-auto">
                      <div className="grid min-w-[900px] grid-cols-7 gap-2">
                        {monthGridDays.map((day) => {
                          const dayKey = toLocalDateKey(day);
                          const dayItems = weekItemsByDay.get(dayKey) ?? [];
                          const inCurrentMonth = day.getMonth() === monthStartDate.getMonth();
                          const isSelectedDay = dayKey === selectedDayKey;
                          const isToday = dayKey === todayDateOnly();
                          return (
                            <section
                              key={`calendar-only-month-${dayKey}`}
                              className={
                                isSelectedDay
                                  ? 'min-h-[150px] rounded-xl border border-slate-900 bg-white p-2 shadow-sm'
                                  : inCurrentMonth
                                    ? 'min-h-[150px] rounded-xl border border-slate-200 bg-white p-2'
                                    : 'min-h-[150px] rounded-xl border border-slate-100 bg-slate-50/80 p-2'
                              }
                            >
                              <button
                                type="button"
                                onClick={() => selectDay(dayKey, { anchor: true })}
                                className="mb-2 flex w-full items-center justify-between rounded-md px-1 py-0.5 hover:bg-slate-100"
                              >
                                <span
                                  className={
                                    isSelectedDay
                                      ? 'text-xs font-semibold text-slate-900'
                                      : inCurrentMonth
                                        ? 'text-xs font-semibold text-slate-700'
                                        : 'text-xs font-semibold text-slate-400'
                                  }
                                >
                                  {day.toLocaleDateString('tr-TR', { day: '2-digit' })}
                                </span>
                                <span className="flex items-center gap-1">
                                  {isToday ? <span className="h-2 w-2 rounded-full bg-blue-500" /> : null}
                                  {dayItems.length > 0 ? <span className="text-[10px] text-slate-500">{dayItems.length}</span> : null}
                                </span>
                              </button>
                              <ul className="space-y-1">
                                {dayItems.slice(0, 4).map((item) => {
                                  const importanceTone = resolveImportanceTone(item);
                                  const isSelectedItem = selectedCalendarItemId === item.id;
                                  return (
                                    <li key={`calendar-only-month-item-${item.id}`}>
                                      <button
                                        type="button"
                                        onClick={() => selectCalendarItem(item)}
                                        className={
                                          isSelectedItem
                                            ? `w-full rounded-md border border-slate-900 px-2 py-1 text-left shadow-sm ${importanceCardClass(importanceTone)}`
                                            : `w-full rounded-md border border-slate-200 px-2 py-1 text-left ${importanceCardClass(importanceTone)}`
                                        }
                                      >
                                        <p className="text-[10px] font-semibold text-slate-500">{item.source === 'holiday' ? 'Tüm gün' : formatTimeTR(item.when)}</p>
                                        <p className="truncate text-[11px] font-medium text-slate-800">
                                          <span className={`mr-1 inline-block h-2 w-2 rounded-full ${importanceDotClass(importanceTone)}`} />
                                          {item.title}
                                        </p>
                                      </button>
                                    </li>
                                  );
                                })}
                              </ul>
                              {dayItems.length > 4 ? <p className="mt-1 text-[10px] text-slate-500">+{dayItems.length - 4} kayıt daha</p> : null}
                            </section>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
                </section>
              )}

              <aside className="space-y-3">
                <section className="rounded-2xl border border-slate-200 bg-white p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Seçili Gün</p>
                  <p className="mt-1 text-sm font-semibold text-slate-800">{selectedDayLabel}</p>
                  <p className="text-xs text-slate-500">{selectedDayItems.length} kayıt</p>
                  <ul className="mt-3 space-y-2">
                    {selectedDayItems.length === 0 ? (
                      <li className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-500">
                        Bu gün için kayıt yok.
                      </li>
                    ) : (
                      selectedDayItems.map((item) => {
                        const importanceTone = resolveImportanceTone(item);
                        const isSelected = selectedCalendarItemId === item.id;
                        return (
                          <li key={`agenda-${item.id}`}>
                            <button
                              type="button"
                              onClick={() => selectCalendarItem(item)}
                              className={
                                isSelected
                                  ? `w-full rounded-lg border border-slate-900 px-3 py-2 text-left shadow-sm ${importanceCardClass(importanceTone)}`
                                  : `w-full rounded-lg border border-slate-200 px-3 py-2 text-left ${importanceCardClass(importanceTone)}`
                              }
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-slate-500">{item.source === 'holiday' ? 'Tüm gün' : formatTimeTR(item.when)}</span>
                                <Badge variant={sourceVariant(item.source)}>{sourceLabel(item.source)}</Badge>
                              </div>
                              <p className="mt-1 text-xs font-medium text-slate-800">{item.title}</p>
                            </button>
                          </li>
                        );
                      })
                    )}
                  </ul>
                </section>

                <section className="rounded-2xl border border-slate-200 bg-white p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Kayıt Detayı</p>
                  {selectedCalendarItem ? (
                    <div className="mt-2 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={eventKindVariant(selectedCalendarItem.eventKind)}>{eventKindLabel(selectedCalendarItem.eventKind)}</Badge>
                        <Badge variant={sourceVariant(selectedCalendarItem.source)}>{sourceLabel(selectedCalendarItem.source)}</Badge>
                        <Badge variant={temporalStatusVariant(selectedCalendarItem.temporalStatus)}>
                          {temporalStatusLabel(selectedCalendarItem.temporalStatus)}
                        </Badge>
                      </div>
                      <p className="text-sm font-semibold text-slate-800">{selectedCalendarItem.title}</p>
                      <p className="text-xs text-slate-600" suppressHydrationWarning>
                        {selectedCalendarItem.source==='holiday'?formatDateTR(selectedCalendarItem.when)+' · Tüm gün':formatDateTimeTR(selectedCalendarItem.when)}
                      </p>
                      <p className="text-xs text-slate-600">
                        {selectedCalendarItem.caseTitle}
                        {selectedCalendarItem.caseFileNo ? ` - Dosya No: ${selectedCalendarItem.caseFileNo}` : ''}
                      </p>
                      {selectedCalendarItem.description ? <p className="text-xs text-slate-700">{displayPortalText(selectedCalendarItem.description)}</p> : null}
                      {selectedCalendarItem.assigneeName ? <p className="text-xs text-slate-600">Sorumlu: {selectedCalendarItem.assigneeName}</p> : null}
                      {selectedCalendarItem.taskType ? (
                        <p className="text-xs text-slate-600">Görev Tipi: {taskTypeLabel(selectedCalendarItem.taskType)}</p>
                      ) : null}
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">Detay görmek için takvimden bir kayıt seçin.</p>
                  )}
                </section>

                <section className="rounded-2xl border border-amber-200 bg-amber-50 p-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Yaklaşan Resmî Tatiller</p>
                  <ul className="mt-2 space-y-2">
                    {upcomingHolidayItems.length === 0 ? (
                      <li className="text-xs text-amber-800/80">Seçili dönemde yaklaşan resmi tatil bulunmuyor.</li>
                    ) : (
                      upcomingHolidayItems.map((item) => (
                        <li key={`holiday-${item.id}`} className="rounded-lg border border-amber-200 bg-white px-2 py-1.5">
                          <p className="text-xs font-semibold text-amber-900">{item.title}</p>
                          <p className="text-[11px] text-amber-800">{item.source==='holiday'?formatDateTR(item.when)+' · Tüm gün':formatDateTimeTR(item.when)}</p>
                        </li>
                      ))
                    )}
                  </ul>
                </section>

                {upcomingItems.length > 0 ? (
                  <section className="rounded-2xl border border-slate-200 bg-white p-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Yaklaşan Kayıtlar</p>
                    <ul className="mt-2 space-y-1">
                      {upcomingItems.slice(0, 5).map((item) => (
                        <li key={`upcoming-${item.id}`} className="flex items-center justify-between gap-2 rounded-md bg-slate-50 px-2 py-1.5">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-medium text-slate-700">{item.title}</p>
                            <p className="text-[10px] text-slate-500">{item.source === 'holiday' ? 'Tüm gün' : formatTimeTR(item.when)}</p>
                          </div>
                          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${importanceDotClass(resolveImportanceTone(item))}`} />
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null}
              </aside>
            </div>
          ) : viewMode === 'day' ? (
            dayHourGroups.length === 0 ? (
              <p className="text-sm text-slate-500">Seçili gün için takvim kaydı bulunmuyor.</p>
            ) : (
              <div className="space-y-3">
                {dayHourGroups.map((group) => (
                  <section key={group.hour} {...(group.hour < 0 ? {} : dropProps(`${dayAnchorKey}|${group.hour}`))}
                    className={group.items.length ? 'rounded-xl border border-slate-200 bg-white' : 'agenda-empty-hour'}>
                    <div className={!group.items.length ? 'px-3 py-1 text-xs text-slate-500' : "border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700"}>
                      {group.hour < 0 ? 'Tüm gün' : String(group.hour).padStart(2, '0') + ':00'}
                    </div>
                    {group.items.length > 0 && <ul className="space-y-2 p-3">
                      {group.items.map((item) => {
                        const googleUrl = buildGoogleCalendarUrl(item);
                        const importanceTone = resolveImportanceTone(item);
                        return (
                          <li key={item.id} {...dragProps(item)} className={`relative rounded-lg border border-slate-200 px-3 py-2 ${importanceCardClass(importanceTone)}`}>
                            {grip(item)}
                            <div className="flex flex-wrap items-center gap-2 pr-8">
                              {item.source !== 'holiday' ? <Badge variant={eventKindVariant(item.eventKind)}>{eventKindLabel(item.eventKind)}</Badge> : null}
                              {item.source !== 'holiday' ? <Badge variant={workflowStatusVariant(item.workflowStatus)}>{workflowStatusLabel(item.workflowStatus)}</Badge> : null}
                              {showsImportance(importanceTone) ? <Badge variant={importanceBadgeVariant(importanceTone)}>{importanceBadgeLabel(importanceTone)}</Badge> : null}
                              <span className="text-xs text-slate-500">{item.source === 'holiday' ? 'Tüm gün' : formatTimeTR(item.when)}</span>
                            </div>
                            <p className="mt-1 text-sm font-medium text-slate-900">{item.title}</p>
                            <div className="text-xs text-slate-600">
                              {item.caseId ? <CalendarCaseLink item={item} /> : item.caseTitle}
                              {item.caseFileNo ? `Dosya No: ${item.caseFileNo}` : ''}
                            </div>
                            <div className="mt-2 flex flex-wrap gap-2">
                              {!isCalendarOnly ? (
                                item.canEdit ? (
                                  <Button type="button" size="sm" variant="outline" className="rounded-lg" onClick={() => startEditing(item)}>
                                    Düzenle
                                  </Button>
                                ) : item.source !== 'holiday' ? (
                                  <Badge variant="muted">{lockedLabel(item)}</Badge>
                                ) : null
                              ) : null}
                              {googleUrl && !guest ? (
                                <a
                                  href={googleUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300"
                                >
                                  Google Takvim’e ekle
                                </a>
                              ) : null}
                            </div>
                          </li>
                        );
                      })}
                    </ul>}
                  </section>
                ))}
              </div>
            )
          ) : viewMode === 'week' ? (
            <div className="space-y-3">
              <div className="overflow-x-auto">
                <div className="agenda-week">
                  {weekDays.map((day) => {
                    const dayKey = toLocalDateKey(day);
                    const dayItems = weekItemsByDay.get(dayKey) ?? [];
                    return (
                      <section key={dayKey} {...dropProps(dayKey)} data-today={dayKey===todayKey()} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                        <header className="border-b border-slate-200 px-2 py-2">
                          <time dateTime={dayKey} className="block text-xs font-semibold uppercase">{formatWeekDayHeader(day)}</time>
                          <span className="text-xs">{dayKey===todayKey()?'Bugün · ':''}{countRecords(dayItems)} kayıt</span>
                        </header>
                        <ul className="space-y-2 p-2">
                          {dayItems.length === 0 ? (
                            <li className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-2 py-2 text-xs text-slate-400">
                              Kayıt yok
                            </li>
                          ) : (
                            dayItems.map((item) => {
                              const googleUrl = buildGoogleCalendarUrl(item);
                              const importanceTone = resolveImportanceTone(item);
                              return (
                                <li key={item.id} {...dragProps(item)} className={`relative rounded-lg border border-slate-200 px-2 py-2 ${importanceCardClass(importanceTone)}`}>
                                  {grip(item)}
                                  <details>
                                    <summary className="cursor-pointer list-none text-xs">
                                      <span className="font-semibold">{item.source==='holiday'?'Tüm gün':`${formatTimeTR(item.when)} · ${eventKindLabel(item.eventKind)}`}</span>
                                      {guest&&item.caseId&&<span className="ml-1 inline-block whitespace-nowrap pr-4 text-[10px]">{item.caseId}</span>}
                                      <span className="my-1 block font-medium">{item.title}</span>
                                      {item.caseId ? <span className="mb-1 block truncate text-[11px]" title={item.caseTitle}>{item.caseTitle}</span> : null}
                                      <span className="text-[11px] text-[var(--primary)]">Ayrıntılar ▾</span>
                                    </summary>
                                    <div className="space-y-1 border-t pt-2 text-xs">
                                      {item.caseId ? <CalendarCaseLink item={item} /> : <p>{item.caseTitle}</p>}
                                      {item.source !== 'holiday' ? (
                                        <p>{eventKindLabel(item.eventKind)} <Badge variant={workflowStatusVariant(item.workflowStatus)}>{workflowStatusLabel(item.workflowStatus)}</Badge></p>
                                      ) : null}
                                      {showsImportance(importanceTone) ? <p>{importanceBadgeLabel(importanceTone)}</p> : null}
                                    </div>
                                  <div className="mt-2 flex flex-wrap gap-1">
                                    {!isCalendarOnly && item.canEdit ? (
                                      <button
                                        type="button"
                                        onClick={() => startEditing(item)}
                                        className="inline-flex min-h-[32px] items-center rounded border border-slate-200 bg-white px-2 text-xs font-medium text-slate-600 hover:border-slate-300"
                                      >
                                        Düzenle
                                      </button>
                                    ) : null}
                                    {googleUrl && !guest ? (
                                      <a
                                        href={googleUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex min-h-[32px] items-center rounded border border-slate-200 bg-white px-2 text-xs font-medium text-slate-600 hover:border-slate-300"
                                      >
                                        Google
                                      </a>
                                    ) : null}
                                  </div></details>
                                </li>
                              );
                            })
                          )}
                        </ul>
                      </section>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : viewMode === 'month' ? (
            <div className="space-y-3">
              {/* Telefonda ay tek bakışta sığar: günde işaret ve sayı vardır, dokununca o günün kayıtları açılır. */}
              <div className="md:hidden">
                <div className="mb-1 grid grid-cols-7 text-center text-xs font-semibold text-slate-500" aria-hidden="true">
                  {weekdays.map((label) => <span key={label}>{label}</span>)}
                </div>
                <div className="grid grid-cols-7 gap-1">
                  {monthGridDays.map((day) => {
                    const dayKey = toLocalDateKey(day);
                    const dayItems = weekItemsByDay.get(dayKey) ?? [];
                    const count = countRecords(dayItems);
                    const holiday = dayItems.find((item) => item.source === 'holiday');
                    const today = dayKey === todayDateOnly();
                    return (
                      <button
                        key={dayKey}
                        type="button"
                        aria-current={today ? 'date' : undefined}
                        aria-label={[formatDayHeaderLabel(day), today && 'bugün', holiday?.title, count ? count + ' kayıt' : 'kayıt yok'].filter(Boolean).join(', ')}
                        onClick={() => {
                          selectDay(dayKey, { anchor: true });
                          setViewMode('day');
                        }}
                        className={`flex min-h-[56px] min-w-0 flex-col items-center gap-1 rounded-lg border border-slate-200 py-1.5 ${holiday ? 'bg-amber-50' : day.getMonth() === monthStartDate.getMonth() ? 'bg-white' : 'bg-slate-50'}`}
                      >
                        <span className={`grid h-6 min-w-6 place-items-center rounded-full px-1 text-sm ${today ? 'bg-[var(--primary)] font-semibold text-[var(--primary-foreground,#fff)]' : day.getMonth() === monthStartDate.getMonth() ? 'text-slate-700' : 'text-slate-500'}`}>{day.getDate()}</span>
                        {count > 0 ? <span className="rounded-full bg-[color-mix(in_srgb,var(--primary),transparent_86%)] px-1.5 text-xs font-semibold text-slate-700">{count}</span> : null}
                      </button>
                    );
                  })}
                </div>
              </div>
              {/* Gün adları günlerle birlikte kayar; dar ekranda sütunlar karışmaz. */}
              <div className="hidden overflow-x-auto md:block">
                <div className="mb-2 grid min-w-[690px] grid-cols-7 md:min-w-0 gap-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {weekdays.map((label) => (
                    <div key={label} className="rounded-lg bg-slate-50 px-2 py-1 text-center">
                      {label}
                    </div>
                  ))}
                </div>
                <div className="grid min-w-[690px] grid-cols-7 md:min-w-0 gap-2 [&>*]:min-w-0">
                  {monthGridDays.map((day) => {
                    const dayKey = toLocalDateKey(day);
                    const dayItems = weekItemsByDay.get(dayKey) ?? [];
                    const inCurrentMonth = day.getMonth() === monthStartDate.getMonth();
                    return (
                      <section
                        key={dayKey}
                        {...dropProps(dayKey)}
                        className={
                          inCurrentMonth
                            ? 'min-h-[140px] rounded-xl border border-slate-200 bg-white p-2'
                            : 'min-h-[140px] rounded-xl border border-slate-100 bg-slate-50/80 p-2'
                        }
                      >
                        <div className="mb-2 flex items-center justify-between">
                          <p
                            aria-current={dayKey === todayDateOnly() ? 'date' : undefined}
                            className={
                              dayKey === todayDateOnly()
                                ? 'rounded-full bg-[var(--primary)] px-2 py-0.5 text-xs font-semibold text-[var(--primary-foreground,#fff)]'
                                : inCurrentMonth
                                  ? 'text-xs font-semibold text-slate-700'
                                  : 'text-xs font-semibold text-slate-400'
                            }
                          >
                            {day.toLocaleDateString('tr-TR', { day: '2-digit' })}
                            {dayKey === todayDateOnly() && <span className="sr-only"> Bugün</span>}
                          </p>
                          {countRecords(dayItems) > 0 ? <span className="text-[10px] text-slate-500">{countRecords(dayItems)} kayıt</span> : null}
                        </div>
                        <ul className="space-y-1">
                          {dayItems.slice(0, 3).map((item) => {
                            const importanceTone = resolveImportanceTone(item);
                            const colorClass = importanceCardClass(importanceTone);
                            const chipClass =
                              importanceTone === 'high'
                                ? 'bg-red-500'
                                : importanceTone === 'normal'
                                  ? 'bg-blue-500'
                                  : importanceTone === 'low'
                                    ? 'bg-emerald-500'
                                    : importanceTone === 'holiday'
                                      ? 'bg-amber-500'
                                      : 'bg-slate-400';
                            return (
                              <li key={item.id} {...dragProps(item)} className="relative">
                                {grip(item)}
                                {item.canEdit && !isCalendarOnly ? (
                                  <button
                                    type="button"
                                    data-drag-from=""
                                    onClick={() => startEditing(item)}
                                    className={`w-full rounded-md border border-slate-200 px-2 py-1 text-left hover:border-slate-300 ${colorClass}`}
                                  >
                                    <p className="truncate pr-4 text-[10px] font-semibold text-slate-500">{item.source === 'holiday' ? 'Tüm gün' : `${formatTimeTR(item.when)} · ${eventKindLabel(item.eventKind)}`}</p>
                                    <p className="truncate text-[11px] font-medium text-slate-800">
                                      <span className={`mr-1 inline-block h-2 w-2 rounded-full ${chipClass}`} />
                                      {item.title}
                                    </p>
                                    {item.caseId ? <p className="truncate text-[11px] text-slate-600" title={item.caseTitle}>{item.caseTitle}</p> : null}
                                  </button>
                                ) : (
                                  <div className={`w-full rounded-md border border-slate-200 px-2 py-1 text-left ${colorClass}`}>
                                    <p className="truncate pr-4 text-[10px] font-semibold text-slate-500">{item.source === 'holiday' ? 'Tüm gün' : `${formatTimeTR(item.when)} · ${eventKindLabel(item.eventKind)}`}</p>
                                    <p className="truncate text-[11px] font-medium text-slate-800">
                                      <span className={`mr-1 inline-block h-2 w-2 rounded-full ${chipClass}`} />
                                      {item.title}
                                    </p>
                                    {item.caseId ? <p className="truncate text-[11px] text-slate-600" title={item.caseTitle}>{item.caseTitle}</p> : null}
                                  </div>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                        {dayItems.length > 3 ? (
                          <button
                            type="button"
                            className="mt-1 min-h-[28px] text-xs text-slate-600 underline"
                            onClick={() => {
                              selectDay(dayKey, { anchor: true });
                              setViewMode('day');
                            }}
                          >
                            +{dayItems.length - 3} kayıt daha
                          </button>
                        ) : null}
                      </section>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : sortedDays.length === 0 ? (
            <p className="text-sm text-slate-500">Seçili aralıkta takvim kaydı bulunmuyor.</p>
          ) : (
            <div className="space-y-4">
              {sortedDays.map((dayKey) => (
                <section key={dayKey} className="overflow-hidden rounded-xl border border-slate-200">
                  <div className="border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700">{formatDayHeaderLabel(parseDateOnly(dayKey))}</div>
                  <ul className="divide-y divide-slate-100">
                    {groupedItems[dayKey].map((item) => {
                      const googleUrl = buildGoogleCalendarUrl(item);
                      const importanceTone = resolveImportanceTone(item);
                      return (
                        <li key={item.id} className={`relative space-y-2 px-3 py-3 ${importanceCardClass(importanceTone)}`}>
                          {grip(item)}
                          <div className="flex flex-wrap items-center gap-2 pr-8">
                            {item.source !== 'holiday' ? <Badge variant={eventKindVariant(item.eventKind)}>{eventKindLabel(item.eventKind)}</Badge> : null}
                            {item.source !== 'holiday' ? <Badge variant={workflowStatusVariant(item.workflowStatus)}>{workflowStatusLabel(item.workflowStatus)}</Badge> : null}
                            {showsImportance(importanceTone) ? <Badge variant={importanceBadgeVariant(importanceTone)}>{importanceBadgeLabel(importanceTone)}</Badge> : null}
                            <Badge variant="outline">{sourceLabel(item.source)}</Badge>
                            {item.syncKind === 'task_pre_reminder' ? <Badge variant="warning">Oto Hatırlatma</Badge> : null}
                            <span className="text-xs text-slate-500" suppressHydrationWarning>
                              {item.source==='holiday'?formatDateTR(item.when)+' · Tüm gün':formatDateTimeTR(item.when)}
                            </span>
                          </div>
                          <p className="text-sm font-medium text-slate-900">{item.title}</p>
                          <div className="text-xs text-slate-600">
                            {item.caseId ? <CalendarCaseLink item={item} /> : item.caseTitle}
                            {item.caseFileNo ? `Dosya No: ${item.caseFileNo}` : ''}
                          </div>
                          {item.description && item.source !== 'holiday' ? <p className="text-sm text-slate-700">{displayPortalText(item.description)}</p> : null}
                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                            {item.assigneeName ? <span>Sorumlu: {item.assigneeName}</span> : null}
                            {item.taskType ? <span>Tip: {taskTypeLabel(item.taskType)}</span> : null}
                            {item.deadlineType ? <span>Süre: {deadlineTypeLabel(item.deadlineType)}</span> : null}
                            {item.riskLevel ? <span>Risk: {riskLevelLabel(item.riskLevel)}</span> : null}
                            {item.confidentiality ? <span>Gizlilik: {confidentialityLabel(item.confidentiality)}</span> : null}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {!isCalendarOnly ? (
                              item.canEdit ? (
                                <Button type="button" size="sm" variant="outline" className="rounded-lg" onClick={() => startEditing(item)}>
                                  Düzenle
                                </Button>
                              ) : item.source !== 'holiday' ? (
                                <Badge variant="muted">{lockedLabel(item)}</Badge>
                              ) : null
                            ) : null}
                            {googleUrl && !guest ? (
                              <a
                                href={googleUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300"
                              >
                                Google Takvim’e ekle
                              </a>
                            ) : null}
                            <CalendarTransfer item={item}/>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
