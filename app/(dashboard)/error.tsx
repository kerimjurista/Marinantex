'use client';

import { AppCrash } from '@/components/app-crash';

// Menü ve üst çubuk yerinde kalır; yalnız çöken sayfa değişir.
export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <AppCrash error={error} retry={reset} />;
}
