import type { Metadata } from 'next';
import { Suspense } from 'react';
import { TrashWorkspace } from '@/components/dashboard/trash-workspace';

export const metadata: Metadata = { title: 'Çöp Kutusu' };

export default function TrashPage() {
  return (
    <Suspense>
      <TrashWorkspace />
    </Suspense>
  );
}
