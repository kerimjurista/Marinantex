'use client';

import { ToolCrash } from '@/lib/arac-sihirbazi/ui/tool-crash';

// Rota sınırı: bir araç çökerse yalnızca bu alan değişir; menü ve panelin geri kalanı çalışır.
export default function AracSihirbaziError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ToolCrash error={error} onRetry={reset} />;
}
