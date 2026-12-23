'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { messages } from '../messages';
import { errorBox, outlineLinkButton, panel } from './styles';

const t = messages.crash;

/** Araç çöktüğünde kartın yerine geçer. Hatanın metni gösterilmez; içinde belge bilgisi olabilir. */
export function ToolCrash({ error, onRetry }: { error: Error; onRetry: () => void }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  // İndirilemeyen kod parçası bellekte "başarısız" kalır; yalnızca sayfayı yenilemek yeniden indirir.
  const retry = error.name === 'ChunkLoadError' ? () => window.location.reload() : onRetry;
  return (
    <section className={cn(panel, 'space-y-4')} aria-labelledby="arac-hata-baslik">
      <h1 id="arac-hata-baslik" ref={headingRef} tabIndex={-1} className="text-lg font-semibold focus:outline-none">
        {t.heading}
      </h1>
      <p role="alert" className={errorBox}>
        {t.body}
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button onClick={retry}>{t.retry}</Button>
        <Link href={'/tools/arac-sihirbazi' as Route} className={outlineLinkButton}>
          {t.back}
        </Link>
      </div>
    </section>
  );
}
