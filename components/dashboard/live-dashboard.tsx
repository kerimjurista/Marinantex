'use client';

import { BetaNotice } from '@/components/beta-notice';
import { GreetingCard } from '@/components/personalization/greeting-card';
import { usePersonalization } from '@/components/personalization/provider';
import type { WidgetId } from '@/lib/personalization/settings';
import { todayKey as istanbulKey, calendarLabel, formatTimeTR } from '@/lib/date';
import {useGuest,WorkspaceLink as Link} from '@/components/guest/context';
import type { Route } from 'next';
import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchDashboardCases, type DashboardCaseItem } from '@/lib/queries';
import { formatDateTR } from '@/lib/date';
import { attentionItems, fetchAgendaRecords, recordHref, type AgendaRecord } from '@/lib/dashboard/attention';
import { holidaysBetween } from '@/lib/deadlines/holidays';
import { cn } from '@/lib/utils';

type RowTone = 'critical' | 'warning' | 'success' | 'neutral';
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

function recordLabel({ source, eventKind }: AgendaRecord): string {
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
  events: AgendaRecord[];
}

export function LiveDashboard() {
  const guest=useGuest();
  const localRecords:LocalData|undefined=useMemo(()=>guest?{cases:guest.files(),events:guest.events().filter(e=>!e.undated&&e.status!=='done')}:undefined,[guest]);
  const scope = localRecords ? 'portfolio-localRecords' : 'dashboard';
  const [isReady, setIsReady] = useState(false);
  useEffect(() => {
    setIsReady(true);
  }, []);

  const { data: liveAgenda, isLoading: isAgendaLoading, isError: isAgendaError, refetch: retryAgenda } = useQuery({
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
    return { lateCount, upcoming, deadlines: upcoming.map(({ id, title, when }) => ({ id, title, date: when })) };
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
              href: '/dashboard/tasks?durum=geciken',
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

  const [todayKey, setTodayKey] = useState(() => istanbulKey());
  useEffect(() => {
    function syncDay() {
      const next = istanbulKey();
      setTodayKey(next);
    }
    const timer = window.setInterval(syncDay, 30000);
    window.addEventListener('focus', syncDay);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', syncDay);
    };
  }, []);

  const revealClass = isReady ? 'translate-y-0 opacity-100' : 'translate-y-1.5 opacity-0';
  const summaryError = isAgendaError && !agendaRecords ? 'Özet verisi alınamadı.' : null;
  const { settings: personal } = usePersonalization();
  const shows = (id: WidgetId) => !personal.hiddenWidgets.includes(id);
  const leftColumn = shows('priorities');
  const rightColumn = shows('calendar');
  const todayItems = overviewData.upcoming.filter((item) => istanbulKey(item.when) === todayKey);
  const nextItem = overviewData.upcoming.find((item) => istanbulKey(item.when) > todayKey);
  const holiday = holidaysBetween(todayKey, todayKey).map(({ name }) => name).join(', ');
  const todayCount = agendaRecords && todayItems.length;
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
                <div className="flex flex-wrap items-center gap-2">
                  {summary.activeCaseCount !== undefined && <Badge variant="blue">{summary.activeCaseCount} aktif dosya</Badge>}
                  {summary.missingContextCount > 0 && (
                    <Badge variant="orange">{summary.missingContextCount} dosyada not veya görev yok</Badge>
                  )}
                  {!rightColumn && (
                    <span className="text-xs text-slate-600">
                      Sonraki tarih:{' '}
                      {summary.nextDeadline ? `${formatDateTR(summary.nextDeadline.date)} (${summary.nextDeadline.title})` : 'Planlı kayıt yok'}
                    </span>
                  )}
                </div>
              </>
            )}
          </CardContent>
        </Card>}

        </div>}

        {rightColumn && <div className="flex min-w-0 flex-col gap-4">
        {shows('calendar') && <Card className="rounded-[22px] border-slate-200 bg-white shadow-[0_10px_28px_-26px_rgba(15,23,42,0.5)]">
          <CardHeader className="pb-3">
            <div className="flex items-baseline justify-between gap-4">
              <CardTitle className="font-serif text-2xl tracking-[-0.01em] text-[var(--text)]">Bugün</CardTitle>
              <Link href={'/dashboard/calendar' as Route} className="shrink-0 py-1 text-sm font-semibold text-[var(--text)] underline underline-offset-4">Takvimi aç</Link>
            </div>
            <CardDescription className="text-slate-600">{calendarLabel(todayKey)}{holiday && ` · ${holiday}`}</CardDescription>
          </CardHeader>
          <CardContent>
            {summaryError ? (
              <p role="alert" className="text-sm text-[var(--text)]">
                Takvim kayıtları alınamadı.{' '}
                <button type="button" onClick={() => void retryAgenda()} className="font-semibold underline underline-offset-4">Tekrar dene</button>
              </p>
            ) : !agendaRecords ? (
              <div role="status"><span className="sr-only">Kayıtlar yükleniyor…</span><Skeleton className="h-14 w-full rounded-xl" /></div>
            ) : todayItems.length ? (
              <ul className="divide-y divide-[var(--border)]">
                {todayItems.map((item) => (
                  <li key={item.id} className="relative flex items-start gap-4 py-3 first:pt-0 last:pb-0">
                    <time dateTime={item.when} className="w-12 shrink-0 text-sm font-semibold tabular-nums text-[var(--text)]">{formatTimeTR(item.when)}</time>
                    <div className="min-w-0 flex-1">
                      <Link href={recordHref(item, Boolean(guest)) as Route} className="text-sm font-semibold text-[var(--text)] underline-offset-4 [overflow-wrap:anywhere] after:absolute after:inset-0 hover:underline">{item.title}</Link>
                      {item.caseTitle ? <p className="text-xs text-slate-600">{item.caseTitle}</p> : null}
                    </div>
                    <Badge variant={item.eventKind === 'hearing' ? 'blue' : item.source === 'timeline_event' ? 'muted' : 'critical'}>{recordLabel(item)}</Badge>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-[var(--text)]">
                Bugün için kayıtlı bir işiniz yok.
                {nextItem && (
                  <>
                    {' '}Sıradaki: {formatDateTR(nextItem.when)},{' '}
                    <Link href={recordHref(nextItem, Boolean(guest)) as Route} className="font-semibold underline underline-offset-4">{nextItem.title}</Link>
                  </>
                )}
              </p>
            )}
          </CardContent>
        </Card>}
        </div>}
      </section>}
    </div>
  );
}
