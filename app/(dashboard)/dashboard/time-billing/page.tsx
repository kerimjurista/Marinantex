import { Suspense } from 'react';
import { BillingLedger } from '@/components/dashboard/billing-ledger';
import { TimeSectionTabs } from '@/components/tools/time-section-tabs';

export default function TimeBillingPage() {
  return (
    <Suspense>
      <TimeSectionTabs current="tahsilat" />
      <BillingLedger />
    </Suspense>
  );
}
