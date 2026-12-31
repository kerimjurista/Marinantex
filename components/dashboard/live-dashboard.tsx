'use client';

import { BetaNotice } from '@/components/beta-notice';
import { GreetingCard } from '@/components/personalization/greeting-card';
import { usePersonalization } from '@/components/personalization/provider';
import type { WidgetId } from '@/lib/personalization/settings';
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
import { fetchDashboardCases, type DashboardCaseItem } from '@/lib/queries';
import { formatDateTR } from '@/lib/date';
import { AGENDA_RANGE, agendaDay, attentionItems, fetchAgendaRecords, recordHref, type AgendaRecord } from '@/lib/dashboard/attention';
import { hasHolidays, holidaysBetween } from '@/lib/deadlines/holidays';
import { cn } from '@/lib/utils';

const WEEKDAY_LABELS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'] as const;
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
  caseId?: string | null;
  caseTitle: string | null;
};

type CalendarApiResponse = {
  items?: Array<{
    id: string;
    source: CalendarSource;
    eventKind: CalendarEventKind;
    when: string;
    title: string;
    caseId?: string | null;
    caseTitle?: string | null;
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

function recordLabel({ source, eventKind }: Pick<MiniCalendarDayItem, 'source' | 'eventKind'>): string {
  if (source === 'holiday') return 'Resmî Tatil';
  if (source === 'task_deadline') return 'Görev';
  if (source === 'limitation_acceptance') return 'Süre';
  if (eventKind === 'hearing') return 'Duruşma';
  if (eventKind === 'deadline') return 'Son Gün';
  if (eventKind === 'service') return 'Tebligat';
  if (eventKind === 'delivery') return 'Teslim';
  return 'Hatırlatma';
}

interface LocalData {
  cases: DashboardCaseItem[];
  events: Array<MiniCalendarDayItem & AgendaRecord>;
}

export function LiveDashboard() {
  const guest=useGuest();
  const localRecords:LocalData|undefined=useMemo(()=>guest?{cases:guest.files(),events:guest.events().filter(e=>!e.undated&&e.status!=='done')}:undefined,[guest]);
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

  const { data: liveAgenda, dataUpdatedAt: agendaUpdatedAt, isLoading: isAgendaLoading, isError: isAgendaError, refetch: retryAgenda } = useQuery({
    queryKey: [scope, 'attention'],
    queryFn: fetchAgendaRecords,
    enabled: !localRecords,
  });
  // Rozetler bütün açık ve devam eden dosyalardan hesaplanır.
  const { data: activeFiles, isError: isActiveError } = useQuery({
    queryKey: [scope, 'active-cases', localRecords?.cases],
    queryFn: () => (guest?.list ?? fetchDashboardCases)({ quickView: 'active', page: 1, pageSize: 100 }),
  });
  const allActive = activeFiles && activeFiles.items.length === activeFiles.pagination.total;
  // Yüzden çok etkin dosyada sayı, kartın açtığı listenin toplamından okunur.
  const { data: staleCases, isError: isStaleError } = useQuery({
    queryKey: [scope, 'stale-cases', localRecords?.cases],
    enabled: isActiveError || Boolean(activeFiles && !allActive),
    queryFn: () => (guest?.list ?? fetchDashboardCases)({ quickView: 'high_risk', page: 1, pageSize: 1 }),
  });
  const staleCaseCount = allActive
    ? activeFiles.items.filter((item) => Date.parse(item.updatedAt) < Date.now() - 10 * 86400000).length
    : staleCases?.pagination.total;
  const agendaRecords = localRecords?.events ?? liveAgenda;
  const overviewData = useMemo(() => {
    const { upcoming, lateCount } = attentionItems(agendaRecords ?? []);
    return { lateCount, deadlines: upcoming.map(({ id, title, when }) => ({ id, title, date: when })) };
  }, [agendaRecords]);
  const summary = useMemo(() => {
    const deadlines = overviewData.deadlines;

    const criticalDeadlineCount = deadlines.filter((item) => {
      const days = toDaysUntil(item.date);
      return days >= 0 && days <= 3;
    }).length;

    const upcomingDeadlineCount = deadlines.filter((item) => {
      const days = toDaysUntil(item.date);
      return days >= 0 && days <= 7;
    }).length;

    // Dosyaların tamamı tek yanıtta gelmediyse eksik sayı gösterilmez.
    const missingContextCount =
      activeFiles && allActive
        ? activeFiles.items.filter((item) => !item.lastNoteAt && !item.lastTaskAt).length
        : 0;
    const nextDeadline = deadlines
      .filter((item) => toDaysUntil(item.date) >= 0)
      .sort((left, right) => new Date(left.date).getTime() - new Date(right.date).getTime())[0];

    return {
      activeCaseCount: activeFiles?.pagination.total,
      criticalDeadlineCount,
      upcomingDeadlineCount,
      missingContextCount,
      nextDeadline,
      rows: [
        ...(overviewData.lateCount > 0
          ? [{
              title: 'Geciken görevler',
              detail: 'Son tarihi geçmiş, tamamlanmamış görevler.',
              value: overviewData.lateCount,
              href: '/dashboard/tasks',
              tone: 'critical' as const,
            }]
          : []),
        {
          title: 'Yaklaşan duruşma ve görevler',
          detail: 'Bugün ve önümüzdeki üç gündeki kayıtlar.',
          value: criticalDeadlineCount,
          href: '/dashboard/calendar?gorunum=liste',
          tone: criticalDeadlineCount > 0 ? ('critical' as const) : ('success' as const),
        },
        {
          title: '7 günlük takip',
          detail: 'Önümüzdeki yedi gündeki duruşma, görev ve süreler.',
          value: upcomingDeadlineCount,
          href: '/dashboard/calendar?gorunum=liste',
          tone: upcomingDeadlineCount > 0 ? ('warning' as const) : ('success' as const),
        },
        {
          title: 'Güncellenmeyen dosyalar',
          detail: isStaleError ? 'Sayı alınamadı. Listeyi açın.' : '10 günden uzun süredir güncellenmeyen açık dosyalar.',
          value: staleCaseCount ?? (isStaleError ? '—' : '…'),
          href: '/dashboard/cases?view=high_risk',
          tone: staleCaseCount !== 0 ? ('warning' as const) : ('success' as const),
        },
      ],
    };
  }, [overviewData, activeFiles, allActive, staleCaseCount, isStaleError]);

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

  // İşaretler görünen bütün günler için, toplamlar yalnız seçili ay için hesaplanır.
  const gridFrom = dateKey(monthGridDays[0]);
  const gridTo = dateKey(monthGridDays[monthGridDays.length - 1]);

  // Görünen günler zaten okunan aralıktaysa sunucuya ikinci kez sorulmaz.
  const covered = gridFrom >= agendaDay(-AGENDA_RANGE.back) && gridTo <= agendaDay(AGENDA_RANGE.ahead) && !isAgendaError;
  const { data: miniCalendarData, isPending: isMiniCalendarLoading, isError: isMiniCalendarError, refetch: retryMiniCalendar } = useQuery<MiniCalendarData, Error>({
    queryKey: [scope, 'mini-calendar-markers', gridFrom, gridTo, ...(localRecords ? [localRecords.events] : covered ? [agendaUpdatedAt] : [])],
    enabled: Boolean(localRecords || !covered || liveAgenda),
    queryFn: async () => {
      let calendarItems: NonNullable<CalendarApiResponse['items']>;
      const known = localRecords?.events ?? (covered ? liveAgenda : undefined);
      if (known) {
        calendarItems = (known as NonNullable<CalendarApiResponse['items']>).filter(({ when }) => {
          const day = dateKeyFromIso(when);
          return day && day >= gridFrom && day <= gridTo;
        });
      } else {
        const response = await fetch(`/api/dashboard/calendar?from=${encodeURIComponent(gridFrom)}&to=${encodeURIComponent(gridTo)}`, {
          cache: 'no-store',
        });
        const payload = (await response.json()) as CalendarApiResponse;
        if (!response.ok) {
          throw new Error(payload.error ?? 'Takvim verisi alınamadı.');
        }
        calendarItems = payload.items ?? [];
      }
      // Tablosu hazır yıllar sunucuya sorulmaz.
      let holidays: Array<{ id: string; date: string; name: string }> = holidaysBetween(gridFrom, gridTo);
      if (!localRecords && ![gridFrom, gridTo].every((day) => hasHolidays(day))) {
        const response = await fetch(`/api/dashboard/calendar/holidays?from=${gridFrom}&to=${gridTo}`, { cache: 'no-store' });
        if (response.ok) holidays = ((await response.json()) as { items?: typeof holidays }).items ?? holidays;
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

      calendarItems.forEach((item) => {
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
          caseId: item.caseId ?? null,
          caseTitle: item.caseTitle ?? null,
        });
      });

      holidays.forEach((item) => {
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

      itemsByDay.forEach((items, day) => {
        if (day < monthFrom || day > monthTo) return;
        for (const item of items) {
          if (item.source === 'holiday') dayCounts.holiday += 1;
          else if (item.source === 'task_deadline') dayCounts.task += 1;
          else if (item.eventKind === 'hearing') dayCounts.hearing += 1;
          else dayCounts.other += 1;
        }
      });

      return {
        markersByDay,
        itemsByDay,
        dayCounts,
      };
    },
  });

  function changeMonth(step: number) {
    const next = new Date(monthAnchor.getFullYear(), monthAnchor.getMonth() + step, 1);
    const today = istanbulKey();
    setMonthAnchor(next);
    setSelectedMiniDayKey(today.startsWith(format(next, 'yyyy-MM')) ? today : dateKey(next));
  }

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

  const revealClass = isReady ? 'translate-y-0 opacity-100' : 'translate-y-1.5 opacity-0';
  const summaryError = isAgendaError && !agendaRecords ? 'Özet verisi alınamadı.' : null;
  const { settings: personal } = usePersonalization();
  const shows = (id: WidgetId) => !personal.hiddenWidgets.includes(id);
  const leftColumn = shows('priorities');
  const rightColumn = shows('calendar');
  const todayCount = agendaRecords?.filter((item) => istanbulKey(item.when) === todayKey).length;
  return (
    <div className="space-y-6">
      {shows('greeting') && <GreetingCard today={todayCount} />}
      <BetaNotice className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm text-[var(--text)]" />
      {!leftColumn && !rightColumn && (
        <p className="text-sm text-[var(--text)]">
          Genel bakıştaki bölümleri gizlediniz.{' '}
          <Link href={'/dashboard/profile?bolum=gorunum' as Route} className="font-semibold underline">Bölümleri seç</Link>
        </p>
      )}
      {guest && !guest.signedIn && (
        <p className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm">
          Örnek verilerle geziyorsunuz. Değişiklikler kaydedilmez.
        </p>
      )}
      {(leftColumn || rightColumn) && <section className={cn('grid gap-4', 'motion-safe:transition-all motion-safe:duration-200', revealClass)}>
        {leftColumn && <div className="flex min-w-0 flex-col gap-4">
        {shows('priorities') && <Card className="rounded-[22px] border-slate-200 bg-white shadow-[0_10px_28px_-26px_rgba(15,23,42,0.5)]">
          <CardHeader>
            <CardTitle className="font-serif text-2xl tracking-[-0.01em] text-[var(--text)]">Günün Öncelikleri</CardTitle>
            <CardDescription className="text-slate-600">
              Yaklaşan son tarihler ve işlem bekleyen dosyalar.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {summaryError ? (
              <div className="rounded-xl border border-[var(--warning)] bg-[var(--surface)] px-4 py-3 text-sm text-[var(--text)]">
                {summaryError}{' '}
                <button type="button" onClick={() => void retryAgenda()} className="font-semibold underline underline-offset-4">Tekrar dene</button>
              </div>
            ) : isAgendaLoading ? (
              <div className="space-y-3">
                {Array.from({ length: 3 }).map((_, index) => (
                  <Skeleton key={`today-skeleton-${index}`} className="h-[74px] w-full rounded-xl" />
                ))}
              </div>
            ) : (
              <>
                <div className="priority-grid">{summary.rows.map((row) => (
                  <div key={row.title} className="relative flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[var(--text)]">
                        {row.href ? <Link href={row.href as Route} className="underline-offset-4 after:absolute after:inset-0 hover:underline">{row.title}</Link> : row.title}
                      </p>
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
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3">
                  {summary.activeCaseCount !== undefined && <Badge variant="blue">{summary.activeCaseCount} aktif dosya</Badge>}
                  {summary.missingContextCount > 0 && (
                    <Badge variant="orange">{summary.missingContextCount} dosyada not veya görev yok</Badge>
                  )}
                  <span className="text-xs text-slate-600">
                    Sonraki tarih:{' '}
                    {summary.nextDeadline ? `${formatDateTR(summary.nextDeadline.date)} (${summary.nextDeadline.title})` : 'Planlı kayıt yok'}
                  </span>
                </div>
              </>
            )}
          </CardContent>
        </Card>}

        </div>}

        {rightColumn && <div className="flex min-w-0 flex-col gap-4">
        {shows('calendar') && <Card className="rounded-[22px] border-slate-200 bg-white shadow-[0_10px_28px_-26px_rgba(15,23,42,0.5)]">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="font-serif text-xl tracking-[-0.01em] text-[var(--text)]">Takvim</CardTitle>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => changeMonth(-1)}
                  className="grid min-h-9 min-w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:border-slate-300 max-md:min-h-11 max-md:min-w-11"
                  aria-label="Önceki ay"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => changeMonth(1)}
                  className="grid min-h-9 min-w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:border-slate-300 max-md:min-h-11 max-md:min-w-11"
                  aria-label="Sonraki ay"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>
            <CardDescription>{format(monthAnchor, 'MMMM yyyy', { locale: tr })}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-x-8 gap-y-3 lg:grid-cols-[minmax(0,1fr)_minmax(260px,340px)]">
            <div className="min-w-0 space-y-2">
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
                      'relative flex h-10 items-center justify-center rounded-lg text-xs transition-colors',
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
                        {dayMarker?.task ? <span className="h-1.5 w-1.5 rounded-full bg-violet-500" /> : null}
                        {dayMarker?.holiday ? <span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> : null}
                        {dayMarker?.other ? <span className="h-1.5 w-1.5 rounded-full bg-slate-500" /> : null}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
            {isMiniCalendarLoading ? <div role="status" className="mt-2 h-10 rounded-lg bg-slate-100 motion-safe:animate-pulse">
              <span className="sr-only">Takvim işaretleri yükleniyor…</span></div> : isMiniCalendarError ? null :
            <div className="flex flex-wrap gap-x-2 gap-y-1 pt-1 text-[11px] text-slate-500">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-blue-500" />
                  Duruşma ({miniCalendarData?.dayCounts.hearing ?? 0})
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-violet-500" />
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
            </div>

            <div aria-live="polite" className="self-start rounded-xl border border-slate-200 bg-slate-50 px-3 py-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Seçili Gün</p>
              <p className="mt-1 text-sm font-semibold text-slate-800">{formatDayLabel(selectedMiniDayKey)}</p>
              {isMiniCalendarError ? (
                <p role="alert" className="mt-2 text-sm text-[var(--text)]">
                  Takvim kayıtları alınamadı.{' '}
                  <button type="button" onClick={() => void retryMiniCalendar()} className="font-semibold underline underline-offset-4">Tekrar dene</button>
                </p>
              ) : isMiniCalendarLoading ? (
                <p className="mt-2 text-xs text-slate-500">Kayıtlar yükleniyor…</p>
              ) : selectedMiniDayItems.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">Bu gün için kayıt bulunmuyor.</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {selectedMiniDayItems.map((item) => (
                    <li key={`mini-day-item-${item.id}`} className="relative rounded-lg border border-slate-200 bg-white px-2.5 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-500">{formatTimeLabel(item.when, item.source)}</span>
                        <Badge variant={item.eventKind === 'hearing' ? 'blue' : item.eventKind === 'deadline' ? 'critical' : 'muted'}>
                          {recordLabel(item)}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs font-medium text-slate-800">
                        {item.source === 'holiday' ? item.title : (
                          <Link href={recordHref(item, Boolean(guest)) as Route} className="underline-offset-4 after:absolute after:inset-0 hover:underline">{item.title}</Link>
                        )}
                      </p>
                      {item.caseTitle ? <p className="mt-0.5 text-[11px] text-slate-500">{item.caseTitle}</p> : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardContent>
        </Card>}
        </div>}
      </section>}
    </div>
  );
}
