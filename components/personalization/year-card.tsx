'use client';

import { useEffect, useState } from 'react';
import type { YearSummary } from '@/lib/personalization/year';
import { usePersonalization } from './provider';

/** Gösterecek bir sayı yoksa hiç görünmez. */
export function YearCard() {
  const { account } = usePersonalization();
  const [summary, setSummary] = useState<YearSummary | null>(null);
  const id = account?.id;
  const staff = account?.role === 'lawyer' || account?.role === 'assistant';
  useEffect(() => {
    setSummary(null);
    if (!id || !staff) return;
    const controller = new AbortController();
    fetch('/api/profile/year', { cache: 'no-store', signal: controller.signal })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: YearSummary | null) => setSummary(body))
      .catch(() => {});
    return () => controller.abort();
  }, [id, staff]);
  if (!summary?.items.length) return null;
  return (
    <section aria-label={`${summary.year} yılınız`} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm sm:px-6">
      <h2 className="font-semibold">{summary.year} yılınız</h2>
      <dl className="mt-3 flex flex-wrap gap-x-10 gap-y-3">
        {summary.items.map(({ label, value }) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="text-sm">{label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{value.toLocaleString('tr-TR')}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
