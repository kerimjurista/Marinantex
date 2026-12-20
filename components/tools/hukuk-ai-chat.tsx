'use client';
import dynamic from 'next/dynamic';

const Workspace = dynamic(() => import('@/components/hukuk-ai/workspace').then(m => m.Workspace), {
  loading: () => <p role="status">Noblerai açılıyor…</p>,
});

export function HukukAiChat({compact}: {compact?: boolean}) {
  return <Workspace compact={compact} owner="office-panel" />;
}
