import { Suspense } from 'react';
import { SiteStudio } from '@/components/site/studio/studio';

export const metadata = { title: 'Web sitem | Lexlieu' };

export default function SitePage() {
  return <Suspense><SiteStudio /></Suspense>;
}
