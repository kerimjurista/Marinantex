import type { ReactNode } from 'react';
import type { Route } from 'next';
import Link from 'next/link';

/** Pro gerektiren bölümde ne olduğunu ve ne olmayacağını söyler. Kayıtlı içerik her durumda sahibinde kalır. */
export function ProNote({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--primary)] bg-[var(--surface)] p-4 text-sm">
      <div className="min-w-0 flex-1 basis-64">{children}</div>
      <Link href={'/dashboard/pro' as Route} className="inline-flex min-h-10 items-center rounded-lg border border-[var(--border)] px-4 font-semibold">Pro’yu incele</Link>
    </div>
  );
}
