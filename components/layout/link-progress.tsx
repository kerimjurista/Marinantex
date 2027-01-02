'use client';

import { useLinkStatus } from 'next/link';

/** Tıklanan menü öğesi hemen boyanır; yeni sayfa gelene kadar altında çizgi yürür. Yalnız bir bağlantının içinde kullanılır. */
export function LinkProgress() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <span role="status" className="pointer-events-none absolute inset-0 rounded-[inherit] bg-[color-mix(in_srgb,var(--primary)_14%,transparent)]">
      <span className="absolute inset-x-2 bottom-0 h-0.5 animate-pulse rounded-full bg-[var(--primary)]" />
      <span className="sr-only">Sayfa açılıyor</span>
    </span>
  );
}
