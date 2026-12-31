'use client';

import { AppCrash } from '@/components/app-crash';

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <AppCrash error={error} retry={reset} home="/" />;
}
