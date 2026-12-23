'use client';

import dynamic from 'next/dynamic';
import { LoadingState } from '@/components/ui/loading-state';

// K6: sihirbaz kabuğu ve araç modülleri yalnızca tarayıcıda ve yalnızca araç sayfasında yüklenir.
export const ToolLoaderDynamic = dynamic(() => import('./tool-loader').then((m) => m.ToolLoader), {
  ssr: false,
  loading: () => <LoadingState />,
});
