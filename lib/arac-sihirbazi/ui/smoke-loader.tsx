'use client';

import dynamic from 'next/dynamic';
import { LoadingState } from '@/components/ui/loading-state';

// pdf-lib ve pdf.js yalnızca bu sayfada ve yalnızca tarayıcıda yüklenir.
export const SmokeLoader = dynamic(() => import('./smoke-test').then((m) => m.SmokeTest), {
  ssr: false,
  loading: () => <LoadingState />,
});
