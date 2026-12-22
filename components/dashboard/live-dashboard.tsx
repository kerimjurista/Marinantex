'use client';

import {OfficeCaseActions} from './office-case-actions';
import {LocalNote} from '@/components/guest/case-file';
import { todayKey as istanbulKey, calendarLabel, dayRecordsLabel, timeZone } from '@/lib/date';
import {useGuest,WorkspaceLink as Link} from '@/components/guest/context';
import type { Route } from 'next';
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { differenceInCalendarDays, format, parseISO } from 'date-fns';
import { tr } from 'date-fns/locale';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchDashboardCases, fetchDashboardData, type DashboardCaseItem } from '@/lib/queries';
import { formatDateTR } from '@/lib/date';
import { cn } from '@/lib/utils';
import type { CaseStatus } from '@/types';

const WEEKDAY_LABELS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cts', 'Paz'] as const;
const QUICK_ACTIONS: Array<{
  title: string;
  description: string;
  href: string;
  cta: string;
}> = [
  {
    title: 'Görev Oluştur',
    description: 'Dosyaya görev ve son tarih ekleyin.',
    href: '/dashboard/tasks?openTask=1',
    cta: 'Görev oluştur',
  },
  {
    title: 'Duruşma Notu',
    description: 'İlk açık dosyanıza duruşma notu ekleyin.',
    href: '/dashboard/cases?openNote=1',
    cta: 'Not Ekle',
  },
  {
    title: 'Müvekkiller',
    description: 'Müvekkil kayıtlarını ve ilgili dosyaları inceleyin.',
    href: '/dashboard/clients',
    cta: 'Müvekkilleri gör',
  },
];

type RowTone = 'critical' | 'warning' | 'success' | 'neutral';
type CalendarEventKind = 'hearing' | 'service' | 'delivery' | 'deadline' | 'reminder';
type CalendarSource = 'task_deadline' | 'timeline_event' | 'limitation_acceptance' | 'holiday';

type MiniCalendarDayMarkers = {
  hearing: boolean;
  task: boolean;
  holiday: boolean;
  other: boolean;
};

type MiniCalendarData = {
  markersByDay: Map<string, MiniCalendarDayMarkers>;
  itemsByDay: Map<string, MiniCalendarDayItem[]>;
  dayCounts: {
    hearing: number;
    task: number;
    holiday: number;
    other: number;
  };
};

type MiniCalendarDayItem = {
  id: string;
  source: CalendarSource;
  eventKind: CalendarEventKind;
  when: string;
  title: string;
  caseTitle: string | null;
};

type CalendarApiResponse = {
  items?: Array<{
    id: string;
    source: CalendarSource;
    eventKind: CalendarEventKind;
    when: string;
    title: string;
    caseTitle?: string | null;
  }>;
  error?: string;
};

type HolidayApiResponse = {
  items?: Array<{
    id: string;
    date: string;
    name: string;
  }>;
  error?: string;
};

function getRowToneClass(tone: RowTone): string {
  if (tone === 'critical') {
    return 'border-[var(--error)] bg-[color-mix(in_srgb,var(--error)_8%,var(--surface))] text-[var(--text)]';
  }

  if (tone === 'warning') {
    return 'border-[var(--warning)] bg-[color-mix(in_srgb,var(--warning)_8%,var(--surface))] text-[var(--text)]';
  }

  if (tone === 'success') {
    return 'border-[var(--success)] bg-[color-mix(in_srgb,var(--success)_8%,var(--surface))] text-[var(--text)]';
  }

  return 'border-slate-200 bg-white text-[var(--text)]';
}

function toDaysUntil(dateValue: string): number {
  const parsedDate = parseISO(istanbulKey(dateValue));
  if (Number.isNaN(parsedDate.getTime())) {
    return Number.POSITIVE_INFINITY;
  }

  return differenceInCalendarDays(parsedDate, parseISO(istanbulKey()));
}

function toDaysSince(dateValue: string): number {
  const parsedDate = parseISO(istanbulKey(dateValue));
  if (Number.isNaN(parsedDate.getTime())) {
    return Number.POSITIVE_INFINITY;
  }

  return differenceInCalendarDays(parseISO(istanbulKey()), parsedDate);
}

function getStatusLabel(status: CaseStatus): string {
  if (status === 'open') return 'Açık';
  if (status === 'in_progress') return 'İlerliyor';
  if (status === 'closed') return 'Kapalı';
  return 'Arşiv';
}

function getStatusVariant(status: CaseStatus): 'blue' | 'orange' | 'muted' {
  if (status === 'open') return 'blue';
  if (status === 'in_progress') return 'orange';
  return 'muted';
}

function getLatestActivityDate(item: DashboardCaseItem): string {
  const candidates = [item.updatedAt, item.lastTaskAt, item.lastNoteAt].filter(Boolean) as string[];
  if (candidates.length === 0) return item.updatedAt;

  return candidates.reduce((latest, current) => {
    if (new Date(current).getTime() > new Date(latest).getTime()) {
      return current;
    }
    return latest;
  });
}

function startOfWeekMonday(date: Date): Date {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = copy.getDay();
  const offset = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + offset);
  return copy;
}

function addDays(date: Date, amount: number): Date {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  copy.setDate(copy.getDate() + amount);
  return copy;
}

function dateKey(date: Date): string {
  return format(date, 'yyyy-MM-dd');
}

function dateKeyFromIso(isoString: string): string | null {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return istanbulKey(isoString);
}

function isSameDate(left: Date, right: Date): boolean {
  return dateKey(left) === istanbulKey(right);
}

function formatDayLabel(dayKey: string) {
  return calendarLabel(dayKey);
}

function formatTimeLabel(isoString: string, source: CalendarSource): string {
  if (source === 'holiday') {
    return 'Tüm gün';
  }

  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return '--:--';
  }

  return date.toLocaleTimeString('tr-TR', { timeZone, hour: '2-digit', minute: '2-digit' });
}

function sourceLabel(source: CalendarSource): string {
  if (source === 'task_deadline') return 'Görev';
  if (source === 'timeline_event') return 'Takvim';
  if (source === 'holiday') return 'Resmî Tatil';
  return 'Süre';
}

function eventLabel(kind: CalendarEventKind): string {
  if (kind === 'hearing') return 'Duruşma';
  if (kind === 'deadline') return 'Son Gün';
  if (kind === 'service') return 'Tebligat';
  if (kind === 'delivery') return 'Teslim';
  return 'Hatırlatma';
}

interface LocalData {
  cases: DashboardCaseItem[];
  events: MiniCalendarDayItem[];
}

export function LiveDashboard() {
  const guest=useGuest();
  const localRecords:LocalData|undefined=useMemo(()=>guest?{cases:guest.files(),events:guest.events().filter(e=>!e.undated&&e.status!=='done')}:undefined,[guest]);
  const CaseLink = localRecords ? 'a' : Link;
  const scope = localRecords ? 'portfolio-localRecords' : 'dashboard';
  const [isReady, setIsReady] = useState(false);
  const [monthAnchor, setMonthAnchor] = useState(() => {
    const now = new Date(istanbulKey()+'T12:00:00');
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedMiniDayKey, setSelectedMiniDayKey] = useState(() => istanbulKey());

  useEffect(() => {
    setIsReady(true);
  }, []);

  const {
    data: liveOverview,
    isLoading: isOverviewLoading,
    isError: isOverviewError,
    error: overviewError,
  } = useQuery({
    queryKey: [scope, 'overview'],
    queryFn: fetchDashboardData,
    enabled: !localRecords,
  });

  const {
    data: liveCases,
    isLoading: isCasesLoading,
    isError: isCasesError,
    error: casesError,
  } = useQuery({
    queryKey: [scope, 'home-cases'],
    enabled: !localRecords,
    queryFn: () =>
      fetchDashboardCases({
        page: 1,
        pageSize: 6,
        itemsOnly: true,
        quickView: 'active',
        sortBy: 'updated_desc',
      }),
  });

  const overviewData = useMemo(()=>localRecords ? { deadlines: localRecords.events.map(({id,title,when}) => ({id,title,date:when})) } : liveOverview,[localRecords,liveOverview]);
  const casesData = useMemo(()=>localRecords ? { items: localRecords.cases } : liveCases,[localRecords,liveCases]);
  const summary = useMemo(() => {
    const deadlines = overviewData?.deadlines ?? [];
    const caseItems = casesData?.items ?? [];
    const activeCases = caseItems.filter((item) => item.status === 'open' || item.status === 'in_progress');

    const criticalDeadlineCount = deadlines.filter((item) => {
      const days = toDaysUntil(item.date);
      return days >= 0 && days <= 3;
    }).length;

    const upcomingDeadlineCount = deadlines.filter((item) => {
      const days = toDaysUntil(item.date);
      return days >= 0 && days <= 7;
    }).length;

    const staleCaseCount = activeCases.filter((item) => toDaysSince(item.updatedAt) >= 10).length;
    const missingContextCount = activeCases.filter((item) => !item.lastNoteAt && !item.lastTaskAt).length;
    const nextDeadline = deadlines
      .filter((item) => toDaysUntil(item.date) >= 0)
      .sort((left, right) => new Date(left.date).getTime() - new Date(right.date).getTime())[0];

    return {
      activeCaseCount: activeCases.length,
      criticalDeadlineCount,
      upcomingDeadlineCount,
      staleCaseCount,
      missingContextCount,
      nextDeadline,
      rows: [
        {
          title: 'Yaklaşan duruşma ve görevler',
          detail: 'Bugün ve önümüzdeki üç gündeki kayıtlar.',
          value: criticalDeadlineCount,
          tone: criticalDeadlineCount > 0 ? ('critical' as const) : ('success' as const),
        },
        {
          title: '7 günlük takip',
          detail: 'Önümüzdeki yedi gün içinde dolan süreler.',
          value: upcomingDeadlineCount,
          tone: upcomingDeadlineCount > 0 ? ('warning' as const) : ('success' as const),
        },
        {
          title: 'Güncellenmeyen dosyalar',
          detail: '10+ gündür aktivite olmayan dosyalar.',
          value: staleCaseCount,
          tone: staleCaseCount > 0 ? ('warning' as const) : ('success' as const),
        },
      ],
    };
  }, [overviewData, casesData]);

  const monthGridDays = useMemo(() => {
    const monthStart = new Date(monthAnchor.getFullYear(), monthAnchor.getMonth(), 1);
    const gridStart = startOfWeekMonday(monthStart);
    return Array.from({ length: 42 }, (_, index) => addDays(gridStart, index));
  }, [monthAnchor]);

  const monthFrom = useMemo(() => {
    return format(new Date(monthAnchor.getFullYear(), monthAnchor.getMonth(), 1), 'yyyy-MM-dd');
  }, [monthAnchor]);

  const monthTo = useMemo(() => {
    return format(new Date(monthAnchor.getFullYear(), monthAnchor.getMonth() + 1, 0), 'yyyy-MM-dd');
  }, [monthAnchor]);

  const { data: miniCalendarData, isLoading: isMiniCalendarLoading } = useQuery<MiniCalendarData, Error>({
    queryKey: [scope, 'mini-calendar-markers', monthFrom, monthTo, ...(localRecords ? [localRecords.events] : [])],
    queryFn: async () => {
      let calendarPayload: CalendarApiResponse;
      let holidayPayload: HolidayApiResponse;
      if (localRecords) {
        calendarPayload = { items: localRecords.events.filter(({when}) => {
          const day = dateKeyFromIso(when);
          return day && day >= monthFrom && day <= monthTo;
        }) };
        holidayPayload = {items: []};
      } else {
        const [calendarResponse, holidayResponse] = await Promise.all([
          fetch(`/api/dashboard/calendar?from=${encodeURIComponent(monthFrom)}&to=${encodeURIComponent(monthTo)}`, {
            cache: 'no-store',
          }),
          fetch(`/api/dashboard/calendar/holidays?from=${encodeURIComponent(monthFrom)}&to=${encodeURIComponent(monthTo)}`, {
            cache: 'no-store',
          }),
        ]);

        calendarPayload = (await calendarResponse.json()) as CalendarApiResponse;
        if (!calendarResponse.ok) {
          throw new Error(calendarPayload.error ?? 'Takvim verisi alınamadı.');
        }

        holidayPayload = holidayResponse.ok
          ? ((await holidayResponse.json()) as HolidayApiResponse)
          : ({ items: [] } as HolidayApiResponse);

      }
      const markersByDay = new Map<string, MiniCalendarDayMarkers>();
      const itemsByDay = new Map<string, MiniCalendarDayItem[]>();

      const ensureDayMarker = (dayKey: string) => {
        const existing = markersByDay.get(dayKey);
        if (existing) {
          return existing;
        }

        const created: MiniCalendarDayMarkers = {
          hearing: false,
          task: false,
          holiday: false,
          other: false,
        };
        markersByDay.set(dayKey, created);
        return created;
      };

      const pushDayItem = (dayKey: string, item: MiniCalendarDayItem) => {
        const existing = itemsByDay.get(dayKey) ?? [];
        existing.push(item);
        itemsByDay.set(dayKey, existing);
      };

      (calendarPayload.items ?? []).forEach((item) => {
        const dayKey = dateKeyFromIso(item.when);
        if (!dayKey) {
          return;
        }

        const marker = ensureDayMarker(dayKey);
        if (item.source === 'task_deadline') {
          marker.task = true;
        } else if (item.eventKind === 'hearing') {
          marker.hearing = true;
        } else {
          marker.other = true;
        }

        pushDayItem(dayKey, {
          id: item.id,
          source: item.source,
          eventKind: item.eventKind,
          when: item.when,
          title: item.title,
          caseTitle: item.caseTitle ?? null,
        });
      });

      (holidayPayload.items ?? []).forEach((item) => {
        if (!item.date) {
          return;
        }
        const marker = ensureDayMarker(item.date);
        marker.holiday = true;
        pushDayItem(item.date, {
          id: item.id,
          source: 'holiday',
          eventKind: 'reminder',
          when: `${item.date}T09:00:00+03:00`,
          title: item.name,
          caseTitle: null,
        });
      });

      const dayCounts = {
        hearing: 0,
        task: 0,
        holiday: 0,
        other: 0,
      };

      markersByDay.forEach((marker) => {
        if (marker.hearing) dayCounts.hearing += 1;
        if (marker.task) dayCounts.task += 1;
        if (marker.holiday) dayCounts.holiday += 1;
        if (marker.other) dayCounts.other += 1;
      });

      return {
        markersByDay,
        itemsByDay,
        dayCounts,
      };
    },
  });

  useEffect(() => {
    if (selectedMiniDayKey < monthFrom || selectedMiniDayKey > monthTo) {
      setSelectedMiniDayKey(monthFrom);
    }
  }, [monthFrom, monthTo, selectedMiniDayKey]);

  const selectedMiniDayItems = useMemo(() => {
    const items = miniCalendarData?.itemsByDay.get(selectedMiniDayKey) ?? [];
    return [...items].sort((left, right) => left.when.localeCompare(right.when));
  }, [miniCalendarData, selectedMiniDayKey]);
  const [todayKey, setTodayKey] = useState(() => istanbulKey());
  useEffect(() => {
    function syncDay() {
      const next = istanbulKey();
      if (next === todayKey) return;
      if (selectedMiniDayKey === todayKey) {
        setSelectedMiniDayKey(next);
        setMonthAnchor(parseISO(next.slice(0, 7) + '-01'));
      }
      setTodayKey(next);
    }
    const timer = window.setInterval(syncDay, 30000);
    window.addEventListener('focus', syncDay);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', syncDay);
    };
  }, [selectedMiniDayKey, todayKey]);
  const todayAgendaItems = useMemo(() => {
    const items = miniCalendarData?.itemsByDay.get(todayKey) ?? [];
    return [...items].sort((left, right) => left.when.localeCompare(right.when));
  }, [miniCalendarData, todayKey]);
  const riskAlerts = useMemo(() => {
    const alerts: Array<{ id: string; tone: 'critical' | 'warning'; text: string }> = [];

    if (summary.criticalDeadlineCount > 0) {
      alerts.push({
        id: 'critical-deadline',
        tone: 'critical',
        text: `${summary.criticalDeadlineCount} duruşma veya görev üç gün içinde.`,
      });
    }

    if (summary.staleCaseCount > 0) {
      alerts.push({
        id: 'stale-cases',
        tone: 'warning',
        text: `${summary.staleCaseCount} dosya 10+ gündür güncellenmedi.`,
      });
    }

    if (summary.missingContextCount > 0) {
      alerts.push({
        id: 'missing-context',
        tone: 'warning',
        text: `${summary.missingContextCount} aktif dosyada son not/görev izi yok.`,
      });
    }

    return alerts;
  }, [summary.criticalDeadlineCount, summary.missingContextCount, summary.staleCaseCount]);

  const revealClass = isReady ? 'translate-y-0 opacity-100' : 'translate-y-1.5 opacity-0';
  const ongoingCases = casesData?.items ?? [];
  const summaryError = isOverviewError
    ? overviewError instanceof Error
      ? overviewError.message
      : 'Özet verisi alınamadı.'
    : null;
  return (
    <div className="space-y-6">
      {guest && !guest.signedIn && (
        <p className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm">
          Örnek verilerle geziyorsunuz. Değişiklikler kaydedilmez.
        </p>
      )}
      <section className={cn('grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] motion-safe:transition-all motion-safe:duration-200', revealClass)}>
        <Card className="rounded-[22px] border-slate-200 bg-white shadow-[0_10px_28px_-26px_rgba(15,23,42,0.5)]">
          <CardHeader>
            <CardTitle className="font-serif text-2xl tracking-[-0.01em] text-[var(--text)]">Günün Öncelikleri</CardTitle>
            <CardDescription className="text-slate-600">
              Yaklaşan son tarihler ve işlem bekleyen dosyalar.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {summaryError ? (
              <div className="rounded-xl border border-[var(--warning)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--text)]">{summaryError}</div>
            ) : isOverviewLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 3 }).map((_, index) => (
                  <Skeleton key={`today-skeleton-${index}`} className="h-[74px] w-full rounded-xl" />
                ))}
              </div>
            ) : (
              <>
                <div className="priority-grid">{summary.rows.map((row) => (
                  <div key={row.title} className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text)]">{row.title}</p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-500">{row.detail}</p>
                    </div>
                    <span
                      className={cn(
                        'inline-flex min-w-10 items-center justify-center rounded-lg border px-2.5 py-1 text-xs font-semibold',
                        getRowToneClass(row.tone),
                      )}
                    >
                      {row.value}
                    </span>
                  </div>
                ))}</div>
                <div className="priority-files">
                <h3>Son güncellenen dosyalar</h3>
                {ongoingCases.slice(0,4).map(f=><CaseLink key={f.id} href={('/dashboard/cases/'+f.id) as Route}><span>{f.title}</span><small>{f.clientName}</small><span aria-hidden="true">↗</span></CaseLink>)}
                {!ongoingCases.length&&<CaseLink href={('/dashboard/cases') as Route}>Dosyalara git →</CaseLink>}
                </div>
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
                  <Badge variant="blue">{summary.activeCaseCount} aktif dosya</Badge>
                  <Badge variant={summary.criticalDeadlineCount > 0 ? 'critical' : 'success'}>
                    {summary.criticalDeadlineCount} yaklaşan kayıt
                  </Badge>
                  <span className="text-xs text-slate-600">
                    Sonraki tarih:{' '}
                    {summary.nextDeadline ? `${formatDateTR(summary.nextDeadline.date)} (${summary.nextDeadline.title})` : 'Planlı kritik tarih yok'}
                  </span>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-[22px] border-slate-200 bg-white shadow-[0_10px_28px_-26px_rgba(15,23,42,0.5)]">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="font-serif text-xl tracking-[-0.01em] text-[var(--text)]">Takvim</CardTitle>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setMonthAnchor((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
                  }
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:border-slate-300"
                  aria-label="Önceki ay"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setMonthAnchor((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
                  }
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:border-slate-300"
                  aria-label="Sonraki ay"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
            <CardDescription>{format(monthAnchor, 'MMMM yyyy', { locale: tr })}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold uppercase tracking-wide text-slate-600">
              {WEEKDAY_LABELS.map((label) => (
                <span key={label}>{label}</span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-1">
              {monthGridDays.map((day) => {
                const isCurrentMonth = day.getMonth() === monthAnchor.getMonth();
                const isToday = isSameDate(day, new Date());
                const dayKey = dateKey(day);
                const isSelected = dayKey === selectedMiniDayKey;
                const dayMarker = miniCalendarData?.markersByDay.get(dayKey);
                const hasAnyMarker = Boolean(dayMarker?.hearing || dayMarker?.task || dayMarker?.holiday || dayMarker?.other);

                return (
                  <button
                    type="button"
                    onClick={() => setSelectedMiniDayKey(dayKey)}
                    key={dayKey}
                    aria-label={dayRecordsLabel(dayKey, miniCalendarData && (miniCalendarData.itemsByDay.get(dayKey) ?? []))}
                    aria-pressed={isSelected}
                    className={cn(
                      'relative flex h-8 items-center justify-center rounded-lg text-xs transition-colors',
                      isCurrentMonth ? 'text-slate-700' : 'text-slate-600',
                      isSelected
                        ? 'border border-[var(--primary)] bg-[color-mix(in_srgb,var(--primary)_12%,var(--surface))] font-semibold text-[var(--text)]'
                        : isToday
                          ? 'border border-slate-300 bg-slate-100 font-semibold'
                          : 'bg-slate-50 hover:bg-slate-100',
                    )}
                  >
                    {day.getDate()}
                    {hasAnyMarker ? (
                      <span className="absolute bottom-0.5 flex items-center gap-0.5" aria-hidden="true">
                        {dayMarker?.hearing ? <span className="h-1.5 w-1.5 rounded-full bg-blue-500" /> : null}
                        {dayMarker?.task ? <span className="h-1.5 w-1.5 rounded-full bg-orange-500" /> : null}
                        {dayMarker?.holiday ? <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> : null}
                        {dayMarker?.other ? <span className="h-1.5 w-1.5 rounded-full bg-slate-500" /> : null}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
            {isMiniCalendarLoading ? <div role="status" className="mt-2 h-10 rounded-lg bg-slate-100 motion-safe:animate-pulse">
              <span className="sr-only">Takvim işaretleri yükleniyor…</span></div> :
            <div className="space-y-1 pt-1 text-[11px] text-slate-500">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-blue-500" />
                  Duruşma ({miniCalendarData?.dayCounts.hearing ?? 0})
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-orange-500" />
                  Görev ({miniCalendarData?.dayCounts.task ?? 0})
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  Resmî Tatil ({miniCalendarData?.dayCounts.holiday ?? 0})
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-slate-500" />
                  Diğer ({miniCalendarData?.dayCounts.other ?? 0})
                </span>
              </div>
            </div>}

            <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Seçili Gün</p>
              <p className="mt-1 text-sm font-semibold text-slate-800">{formatDayLabel(selectedMiniDayKey)}</p>
              {selectedMiniDayItems.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">Bu gün için kayıt bulunmuyor.</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {selectedMiniDayItems.map((item) => (
                    <li key={`mini-day-item-${item.id}`} className="rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-500">{formatTimeLabel(item.when, item.source)}</span>
                        <div className="flex items-center gap-1">
                          <Badge variant="outline">{sourceLabel(item.source)}</Badge>
                          <Badge variant={item.eventKind === 'hearing' ? 'blue' : item.eventKind === 'deadline' ? 'critical' : 'muted'}>
                            {eventLabel(item.eventKind)}
                          </Badge>
                        </div>
                      </div>
                      <p className="mt-1 text-xs font-medium text-slate-800">{item.title}</p>
                      {item.caseTitle ? <p className="mt-0.5 text-[11px] text-slate-500">{item.caseTitle}</p> : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardContent>
        </Card>
      </section>

      <section className={cn('grid gap-3 lg:grid-cols-3 motion-safe:transition-all motion-safe:duration-200', revealClass)}>
        {QUICK_ACTIONS.map((action) => action.href.includes('openNote') ? (guest?<LocalNote key={action.title}/>:<OfficeCaseActions key={action.title} files={ongoingCases}/>) : (
          <Link
            key={action.title}
            href={action.href as never}
            className="group rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-[0_8px_22px_-24px_rgba(15,23,42,0.65)] transition-all duration-300 hover:-translate-y-0.5 hover:border-slate-300"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-slate-600">Hızlı işlem</p>
            <p className="mt-1 text-sm font-semibold text-[var(--text)]">{action.title}</p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">{action.description}</p>
            <span className="mt-2 inline-flex text-xs font-semibold text-[var(--text)] transition-colors group-hover:text-[var(--text)]">
              {action.cta}
            </span>
          </Link>
        ))}
      </section>

      <section className={cn('grid gap-4 lg:grid-cols-2 motion-safe:transition-all motion-safe:duration-200', revealClass)}>
        <Card className="rounded-[22px] border-slate-200 bg-white shadow-[0_10px_28px_-26px_rgba(15,23,42,0.5)]">
          <CardHeader>
            <CardTitle className="font-serif text-xl tracking-[-0.01em] text-[var(--text)]">Bugünün ajandası</CardTitle>
            <CardDescription>{formatDayLabel(todayKey)}</CardDescription>
          </CardHeader>
          <CardContent>
            {isMiniCalendarLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-14 w-full rounded-xl" />
                <Skeleton className="h-14 w-full rounded-xl" />
              </div>
            ) : todayAgendaItems.length === 0 ? (
              <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
                Bugün için planlı duruşma, görev veya takvim kaydı görünmüyor.
              </p>
            ) : (
              <ul className="space-y-2">
                {todayAgendaItems.slice(0, 6).map((item) => (
                  <li key={`today-agenda-${item.id}`} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-500">{formatTimeLabel(item.when, item.source)}</span>
                      <div className="flex items-center gap-1">
                        <Badge variant="outline">{sourceLabel(item.source)}</Badge>
                        <Badge variant={item.eventKind === 'hearing' ? 'blue' : item.eventKind === 'deadline' ? 'critical' : 'muted'}>
                          {eventLabel(item.eventKind)}
                        </Badge>
                      </div>
                    </div>
                    <p className="mt-1 text-sm font-medium text-slate-800">{item.title}</p>
                    {item.caseTitle ? <p className="mt-0.5 text-xs text-slate-500">{item.caseTitle}</p> : null}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="rounded-[22px] border-slate-200 bg-white shadow-[0_10px_28px_-26px_rgba(15,23,42,0.5)]">
          <CardHeader>
            <CardTitle className="font-serif text-xl tracking-[-0.01em] text-[var(--text)]">Dikkat gerektiren işler</CardTitle>
            <CardDescription>Takip gerektiren dosyalar ve tarihler.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {riskAlerts.length === 0 ? (
              <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                Şu an kritik risk görünmüyor.
              </p>
            ) : (
              riskAlerts.map((alert) => (
                <p
                  key={alert.id}
                  className={cn(
                    'rounded-xl border px-4 py-3 text-sm',
                    alert.tone === 'critical'
                      ? 'border-[var(--error)] bg-[color-mix(in_srgb,var(--error)_8%,var(--surface))] text-[var(--text)]'
                      : 'border-[var(--warning)] bg-[color-mix(in_srgb,var(--warning)_8%,var(--surface))] text-[var(--text)]',
                  )}
                >
                  {alert.text}
                </p>
              ))
            )}
          </CardContent>
        </Card>
      </section>

      <section className={cn('space-y-4 motion-safe:transition-all motion-safe:duration-200', revealClass)}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-2xl tracking-[-0.01em] text-[var(--text)]">Devam Eden Dosyalar</h2>
            <p className="mt-1 text-sm text-slate-600">Son güncellenen açık dosyalarınız.</p>
          </div>
          <CaseLink
            href={('/dashboard/cases') as Route}
            className="rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-semibold tracking-[0.01em] text-[var(--text)] transition-colors hover:border-slate-300 hover:text-[var(--text)]"
          >
            Tüm Dosyaları Gör
          </CaseLink>
        </div>

        {isCasesError ? (
          <div className="rounded-xl border border-[var(--warning)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--text)]">
            {casesError instanceof Error ? casesError.message : 'Devam eden dosyalar yüklenemedi.'}
          </div>
        ) : isCasesLoading ? (
          <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={`ongoing-skeleton-${index}`} className="h-[154px] w-full rounded-xl" />
            ))}
          </div>
        ) : ongoingCases.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-5 py-6 text-sm text-slate-600">
            Devam eden dosya bulunamadı. Yeni çalışma başlatmak için dosya ekranına geçebilirsiniz.
          </div>
        ) : (
          <div className="grid gap-3 lg:grid-cols-2 xl:grid-cols-3">
            {ongoingCases.map((item, index) => {
              const activityDate = getLatestActivityDate(item);
              return (
                <article
                  key={item.id}
                  className={cn(
                    'rounded-xl border border-slate-200 bg-white px-4 py-4 shadow-[0_8px_22px_-24px_rgba(15,23,42,0.65)] transition-all duration-300 hover:-translate-y-0.5 hover:border-slate-300',
                    revealClass,
                  )}
                  style={{ transitionDelay: `${120 + index * 35}ms` }}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="line-clamp-2 text-sm font-semibold leading-snug text-[var(--text)]">{item.title}</h3>
                    <Badge variant={getStatusVariant(item.status)} className="shrink-0">
                      {getStatusLabel(item.status)}
                    </Badge>
                  </div>

                  <p className="mt-3 text-xs text-slate-500">{item.clientName || 'Müvekkil bilgisi eklenmedi.'}</p>
                  <p className="mt-1 text-xs text-slate-500" suppressHydrationWarning>
                    Son aktivite: {formatDateTR(activityDate)}
                  </p>

                  <div className="mt-4 flex items-center justify-between">
                    <span className="text-[11px] font-medium uppercase tracking-[0.09em] text-slate-600">Çalışma kartı</span>
                    <CaseLink
                      href={(`/dashboard/cases/${item.id}`) as Route}
                      className="text-xs font-semibold tracking-[0.01em] text-[var(--text)] transition-colors hover:text-[var(--text)]"
                    >
                      Detaya Git
                    </CaseLink>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        </section>
    </div>
  );
}
