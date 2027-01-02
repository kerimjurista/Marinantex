import type { ReactNode } from 'react';
import { SiteGate } from '@/components/site/studio/site-gate';
import { betaAllowed, betaLocked } from '@/lib/site/beta.server';
import { createClient } from '@/utils/supabase/server';

/** Beta aşamasında bölümün bütün sayfaları parolanın arkasındadır; sayfalar parola girilmeden gönderilmez. */
export default async function SiteLayout({ children }: { children: ReactNode }) {
  if (!betaLocked()) return children;
  const user = await createClient().then((client) => client.auth.getUser()).then(({ data }) => data.user, () => null);
  return user && (await betaAllowed(user.id)) ? children : <SiteGate signedIn={Boolean(user)} />;
}
