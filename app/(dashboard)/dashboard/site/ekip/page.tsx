import { Suspense } from 'react';
import { SiteTeam } from '@/components/site/studio/team';

export const metadata = { title: 'Ekip | Web sitem | Lexlieu' };

export default function Page() {
  return <Suspense><SiteTeam /></Suspense>;
}
