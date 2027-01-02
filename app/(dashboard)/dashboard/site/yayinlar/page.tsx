import { Suspense } from 'react';
import { SitePosts } from '@/components/site/studio/posts';

export const metadata = { title: 'Yayınlar | Web sitem | Lexlieu' };

export default function SitePostsPage() {
  return <Suspense><SitePosts /></Suspense>;
}
