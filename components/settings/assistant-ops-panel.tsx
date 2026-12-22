'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, RefreshCcw, ShieldAlert } from 'lucide-react';
import type { AssistantOpsAnalyticsPayload } from '@/types/assistant';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/select';

type ScopeValue = 'mine' | 'bureau';

function percentage(value: number, total: number) {
  if (total <= 0) {
    return 0;
  }
  return Math.round((value / total) * 100);
}

export function AssistantOpsPanel() {
  const [days, setDays] = useState(7);
  const [scope, setScope] = useState<ScopeValue>('mine');

  const analyticsQuery = useQuery({
    queryKey: ['assistant', 'ops-analytics', days, scope],
    queryFn: async () => {
      const response = await fetch(`/api/admin/assistant-analytics?days=${days}&scope=${scope}`, {
        cache: 'no-store',
      });

      const payload = (await response.json().catch(() => null)) as { error?: string } | AssistantOpsAnalyticsPayload | null;
      if (!response.ok) {
        throw new Error(
          payload && typeof payload === 'object' && 'error' in payload && typeof payload.error === 'string'
            ? payload.error
            : 'Asistan operasyon analitiği alınamadı.',
        );
      }

      return payload as AssistantOpsAnalyticsPayload;
    },
    retry: false,
  });

  const data = analyticsQuery.data ?? null;
  const successRate = data ? percentage(data.totals.toolSuccess, data.totals.toolRuns) : 0;
  const feedbackTotal = data ? data.totals.feedbackUseful + data.totals.feedbackNotUseful : 0;
  const feedbackRate = data ? percentage(data.totals.feedbackUseful, feedbackTotal) : 0;

  const maxDailyRuns = useMemo(() => {
    if (!data || data.daily.length === 0) {
      return 1;
    }
    return Math.max(1, ...data.daily.map((item) => item.toolRuns));
  }, [data]);

  return (
    <Card className="border-[var(--main-border,var(--border))]">
      <CardHeader>
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-[var(--primary)]" />
              Asistan Operasyonları
            </CardTitle>
            <CardDescription>
              Komut başarı oranı, ekip kullanımı ve geri bildirim trendini tek panelden takip edin.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              aria-label="Analitik dönem seçimi"
              className="h-9 min-w-[110px] text-xs"
              value={String(days)}
              onChange={(event) => setDays(Number(event.target.value))}
            >
              <option value="7">Son 7 gün</option>
              <option value="14">Son 14 gün</option>
              <option value="30">Son 30 gün</option>
            </Select>
            <Select
              aria-label="Analitik kapsam seçimi"
              className="h-9 min-w-[130px] text-xs"
              value={scope}
              onChange={(event) => setScope(event.target.value as ScopeValue)}
            >
              <option value="bureau">Büro geneli</option>
              <option value="mine">Sadece benim</option>
            </Select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                void analyticsQuery.refetch();
              }}
              disabled={analyticsQuery.isFetching}
            >
              <RefreshCcw className={`h-4 w-4 ${analyticsQuery.isFetching ? 'animate-spin' : ''}`} />
              Yenile
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {analyticsQuery.isLoading ? (
          <div className="rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-surface-3,var(--surface)),transparent_4%)] p-4 text-sm text-[var(--main-muted,var(--secondary))]">
            Operasyon analitiği yükleniyor...
          </div>
        ) : null}

        {analyticsQuery.isError ? (
          <div className="rounded-[var(--radius-sm)] border border-[color-mix(in_srgb,var(--error),var(--surface)_58%)] bg-[color-mix(in_srgb,var(--error),var(--surface)_90%)] p-4 text-sm text-[color-mix(in_srgb,var(--error),var(--text)_35%)]">
            İşlem istatistiklerine şu anda erişilemiyor. Yenile düğmesiyle tekrar deneyebilirsiniz.
          </div>
        ) : null}

        {data ? (
          <>
            {data.degraded ? (
              <div className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[color-mix(in_srgb,var(--warning),var(--surface)_55%)] bg-[color-mix(in_srgb,var(--warning),var(--surface)_90%)] p-3 text-xs text-[color-mix(in_srgb,var(--warning),var(--text)_35%)]">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <p>{data.degradedReason ?? 'Kapsam otomatik olarak kişisel analitiğe indirildi.'}</p>
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-2 md:grid-cols-5">
              <div className="rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] p-3">
                <p className="text-[11px] text-[var(--main-muted,var(--secondary))]">Kapsamdaki kullanıcı</p>
                <p className="text-lg font-semibold text-[var(--main-text,var(--text))]">{data.totals.usersInScope}</p>
              </div>
              <div className="rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] p-3">
                <p className="text-[11px] text-[var(--main-muted,var(--secondary))]">Aktif kullanıcı</p>
                <p className="text-lg font-semibold text-[var(--main-text,var(--text))]">{data.totals.activeUsers}</p>
              </div>
              <div className="rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] p-3">
                <p className="text-[11px] text-[var(--main-muted,var(--secondary))]">Toplam işlem</p>
                <p className="text-lg font-semibold text-[var(--main-text,var(--text))]">{data.totals.toolRuns}</p>
              </div>
              <div className="rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] p-3">
                <p className="text-[11px] text-[var(--main-muted,var(--secondary))]">Başarı oranı</p>
                <p className="text-lg font-semibold text-emerald-700">%{successRate}</p>
              </div>
              <div className="rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] p-3">
                <p className="text-[11px] text-[var(--main-muted,var(--secondary))]">Yararlı geri bildirim</p>
                <p className="text-lg font-semibold text-[var(--main-text,var(--text))]">%{feedbackRate}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              <section className="rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--main-muted,var(--secondary))]">
                  En Çok Kullanılan Araçlar
                </p>
                {data.topTools.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {data.topTools.slice(0, 8).map((item) => (
                      <Badge key={item.toolName} variant="outline" className="gap-2">
                        <span>{item.toolName}</span>
                        <span className="text-[10px] text-[var(--main-muted,var(--secondary))]">
                          {item.count} · %{item.successRate}
                        </span>
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-[var(--main-muted,var(--secondary))]">Seçilen dönemde araç çalıştırılmadı.</p>
                )}
              </section>

              <section className="rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-[var(--main-muted,var(--secondary))]">
                  Günlük İşlem Yoğunluğu
                </p>
                {data.daily.length > 0 ? (
                  <div className="mt-2 flex items-end gap-1">
                    {data.daily.map((item) => (
                      <div key={item.date} className="flex flex-1 flex-col items-center gap-1">
                        <div
                          className="w-full rounded-sm bg-[color-mix(in_srgb,var(--primary),white_30%)]"
                          style={{
                            height: `${Math.max(8, Math.round((item.toolRuns / maxDailyRuns) * 42))}px`,
                          }}
                          title={`${item.date}: ${item.toolRuns} işlem`}
                        />
                        <span className="text-[10px] text-[var(--main-muted,var(--secondary))]">{item.date.slice(5)}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-2 text-sm text-[var(--main-muted,var(--secondary))]">Günlük yoğunluk verisi yok.</p>
                )}
              </section>
            </div>

            <section className="rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--main-muted,var(--secondary))]">
                Kullanıcı Bazlı Dağılım
              </p>
              {data.users.length > 0 ? (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full min-w-[520px] text-sm">
                    <thead>
                      <tr className="text-left text-[11px] uppercase tracking-wide text-[var(--text)]">
                        <th className="py-1.5 pr-2">Kullanıcı</th>
                        <th className="py-1.5 pr-2">Rol</th>
                        <th className="py-1.5 pr-2">İşlem</th>
                        <th className="py-1.5 pr-2">Hata</th>
                        <th className="py-1.5 pr-2">Yararlı</th>
                        <th className="py-1.5">Yetersiz</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.users.map((item) => (
                        <tr key={item.userId} className="border-t border-[var(--main-border,var(--border))]">
                          <td className="py-2 pr-2 font-medium text-[var(--main-text,var(--text))]">{item.displayName}</td>
                          <td className="py-2 pr-2 text-[var(--main-muted,var(--secondary))]">{item.role === 'lawyer' ? 'Avukat' : 'Asistan'}</td>
                          <td className="py-2 pr-2 text-[var(--main-text,var(--text))]">{item.toolRuns}</td>
                          <td className="py-2 pr-2 text-rose-700">{item.failed}</td>
                          <td className="py-2 pr-2 text-emerald-700">{item.useful}</td>
                          <td className="py-2 text-[var(--main-text,var(--text))]">{item.notUseful}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="mt-2 text-sm text-[var(--main-muted,var(--secondary))]">Kullanıcı bazlı veri bulunamadı.</p>
              )}
            </section>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
