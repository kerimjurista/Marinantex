'use client';

import { useEffect, useState } from 'react';
import { formatDateTR } from '@/lib/date';
import { DAILY_EDITS, DAILY_QUESTIONS, PRO_EDITS, PRO_QUESTIONS } from '@/lib/hukuk-ai/limits';
import type { ProState } from '@/lib/pro';
import { PlanCard } from './plan-card';

/** Bürosu olmayan üyenin planı. Bilgi alınamazsa ücretsiz hakları gösterilir. */
export function MemberPlan() {
  const [state, setState] = useState<ProState | null>(null);
  useEffect(() => {
    fetch('/api/pro', { cache: 'no-store' }).then((response) => (response.ok ? response.json() : null)).then(setState, () => {});
  }, []);
  return (
    <PlanCard title={state?.pro ? 'Lexlieu Pro' : 'Ücretsiz plan'} pro={state?.pro}>
      {state?.pro ? `Günde ${PRO_QUESTIONS} Noblerai sorusu ve UDF Editörü’nde ${PRO_EDITS} düzeltme. Haklarınız ${formatDateTR(state.until!)} gününe kadar açık.`
        : `Günde ${DAILY_QUESTIONS} Noblerai sorusu ve UDF Editörü’nde ${DAILY_EDITS} düzeltme. Sohbetleriniz hesabınızda saklanır.`}
    </PlanCard>
  );
}
