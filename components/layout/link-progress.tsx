'use client';

import { useLinkStatus } from 'next/link';

/** Tıklanan menü öğesinin altında, yeni sayfa gelene kadar yürüyen çizgi. Yalnız bir bağlantının içinde kullanılır. */
export function LinkProgress() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <span role="status" className="absolute inset-x-2 bottom-0 h-0.5 animate-pulse rounded-full bg-[var(--primary)]">
      <span className="sr-only">Sayfa açılıyor</span>
    </span>
  );
}
