import { Suspense } from 'react';
import { TimeBillingCollectionPage } from '@/components/dashboard/time-billing-collection-page';

export default function TimeBillingPage() {
  return (
    <Suspense fallback={<div className="p-4 text-sm text-slate-500">Yükleniyor...</div>}>
      <TimeBillingCollectionPage />
    </Suspense>
  );
}
