'use client';

import type { AssistantAnalyticsPayload } from '@/types/assistant';

interface AssistantAnalyticsSummaryProps {
  data: AssistantAnalyticsPayload | null;
  loading?: boolean;
}

export function AssistantAnalyticsSummary({ data, loading }: AssistantAnalyticsSummaryProps) {
  if (loading) {
    return (
      <div className="mb-2 rounded-xl border border-[var(--main-border,var(--border))] bg-[var(--main-surface-2,var(--surface))] p-2 text-xs text-[var(--main-muted,var(--secondary))]">
        Analitik yükleniyor...
      </div>
    );
  }

  if (!data) {
    return null;
  }

  const maxDaily = Math.max(1, ...data.daily.map((item) => item.toolRuns));

  return (
    <div className="mb-2 rounded-xl border border-[var(--main-border,var(--border))] bg-[var(--main-surface-2,var(--surface))] p-2">
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.08em] text-[var(--main-muted,var(--secondary))]">Asistan analitik ({data.periodDays}g)</p>
      <div className="grid grid-cols-3 gap-2 text-[11px]">
        <div className="rounded-lg border border-[var(--main-border,var(--border))] p-1.5">
          <p className="text-[10px] text-[var(--main-muted,var(--secondary))]">Toplam işlem</p>
          <p className="font-semibold text-[var(--main-text,var(--text))]">{data.totals.toolRuns}</p>
        </div>
        <div className="rounded-lg border border-[var(--main-border,var(--border))] p-1.5">
          <p className="text-[10px] text-[var(--main-muted,var(--secondary))]">Başarılı</p>
          <p className="font-semibold text-emerald-700">{data.totals.toolSuccess}</p>
        </div>
        <div className="rounded-lg border border-[var(--main-border,var(--border))] p-1.5">
          <p className="text-[10px] text-[var(--main-muted,var(--secondary))]">Hata</p>
          <p className="font-semibold text-rose-700">{data.totals.toolFailed}</p>
        </div>
      </div>
      <div className="mt-2 text-[11px] text-[var(--main-muted,var(--secondary))]">
        Geri bildirim: {data.totals.feedbackUseful} yararlı / {data.totals.feedbackNotUseful} yetersiz
      </div>
      {data.topTools.length > 0 ? (
        <div className="mt-2">
          <p className="text-[10px] text-[var(--main-muted,var(--secondary))]">En çok kullanılan araçlar</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {data.topTools.slice(0, 5).map((item) => (
              <span
                key={item.toolName}
                className="inline-flex items-center rounded-full border border-[var(--main-border,var(--border))] px-2 py-0.5 text-[10px] text-[var(--main-text,var(--text))]"
              >
                {item.toolName} · {item.count}
              </span>
            ))}
          </div>
        </div>
      ) : null}
      {data.daily.length > 0 ? (
        <div className="mt-2">
          <p className="text-[10px] text-[var(--main-muted,var(--secondary))]">Günlük işlem yoğunluğu</p>
          <div className="mt-1 flex items-end gap-1">
            {data.daily.map((item) => (
              <div key={item.date} className="flex flex-1 flex-col items-center gap-1">
                <div
                  className="w-full rounded-sm bg-[color-mix(in_srgb,var(--primary),white_35%)]"
                  style={{
                    height: `${Math.max(6, Math.round((item.toolRuns / maxDaily) * 36))}px`,
                  }}
                  title={`${item.date}: ${item.toolRuns}`}
                />
                <span className="text-[9px] text-[var(--main-muted,var(--secondary))]">{item.date.slice(5)}</span>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
