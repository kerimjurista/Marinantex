import { Suspense } from 'react';
import { SiteNewsletter } from '@/components/site/studio/newsletter';

export const metadata = { title: 'E-bülten | Web sitem | Lexlieu' };

export default function Page() {
  return <Suspense><SiteNewsletter /></Suspense>;
}
