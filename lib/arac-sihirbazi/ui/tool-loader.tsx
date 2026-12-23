'use client';

import { lazy, Suspense, useMemo } from 'react';
import { LoadingState } from '@/components/ui/loading-state';
import { getActiveTool } from '../registry';
import { toolModules } from '../tools';

/** Aracın modülünü (seçenekler + motor çağrısı) yalnızca o araç açılınca yükler. */
export function ToolLoader({ slug }: { slug: string }) {
  const definition = getActiveTool(slug);
  const load = definition ? toolModules[definition.slug] : undefined;
  const Tool = useMemo(() => (load ? lazy(load) : null), [load]);
  if (!definition || !Tool) return null;
  return (
    <Suspense fallback={<LoadingState />}>
      <Tool definition={definition} />
    </Suspense>
  );
}
