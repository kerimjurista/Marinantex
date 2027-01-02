import { Suspense } from 'react';
import { SiteMessages } from '@/components/site/studio/messages';

export const metadata = { title: 'Mesajlar | Web sitem | Lexlieu' };

export default function Page() {
  return <Suspense><SiteMessages /></Suspense>;
}
