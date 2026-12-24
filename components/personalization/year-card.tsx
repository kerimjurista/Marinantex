'use client';

import { useEffect, useState } from 'react';
import { coverBackground } from '@/lib/personalization/settings';
import type { YearSummary } from '@/lib/personalization/year';
import { usePersonalization } from './provider';

/** Gösterecek bir sayı yoksa hiç görünmez. */
export function YearCard() {
  const { account, settings } = usePersonalization();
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
    <section aria-label={`${summary.year} yılınız`} className="rounded-2xl p-5 shadow-sm sm:p-6"
      style={{ background: coverBackground(settings.cover, account?.coverVersion, true), color: '#fff' }}>
      <h2 className="font-serif text-2xl">{summary.year} yılınız</h2>
      <dl className="mt-4 flex flex-wrap gap-x-12 gap-y-4">
        {summary.items.map(({ label, value }) => (
          <div key={label} className="flex flex-col-reverse">
            <dt className="text-sm">{label}</dt>
            <dd className="font-serif text-4xl tabular-nums">{value.toLocaleString('tr-TR')}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-xs">Bu sayıları yalnızca siz görürsünüz.</p>
    </section>
  );
}
