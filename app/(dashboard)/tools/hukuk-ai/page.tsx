import type { Viewport } from 'next';
import { headers } from 'next/headers';
import { Workspace } from '@/components/hukuk-ai/workspace';
import { requireInternalOfficeUser } from '@/lib/office/team-access';
import { createClient } from '@/utils/supabase/server';
import { createAdminClient } from '@/utils/supabase/admin';
import { personalMember } from '@/lib/security/personal-member';
import { historyState } from '@/lib/hukuk-ai/history.server';

export const metadata = {
  title: 'Noblerai | Lexlieu',
  description: 'Hukuki sorular, belge inceleme ve kişisel sohbet geçmişi.',
};
// Klavye açılınca sayfa kısalır; yazma alanı klavyenin altında kalmaz.
export const viewport: Viewport = { width: 'device-width', initialScale: 1, interactiveWidget: 'resizes-content' };
export default async function HukukAiPage() {
  const local = (await headers()).get('x-lexlieu-local');
  if (local === 'anonymous') return <Workspace visitor="guest" />;
  const personal = local === 'member';
  let owner: string, bureau: string, consent: unknown;
  if (personal) {
    const {
      data: { user },
    } = await (await createClient()).auth.getUser();
    if (!user || !personalMember(user))
      return <p role="alert">Oturum doğrulanamadı. Lütfen yeniden giriş yapın.</p>;
    owner = user.id;
    bureau = user.id;
    consent = user.user_metadata?.noblerai_v1;
  } else {
    const access = await requireInternalOfficeUser();
    if (!access.ok) return <p role="alert">{access.message}</p>;
    owner = access.userId;
    bureau = access.bureauId;
    consent = access.nobleraiChoice;
  }
  // Stream a scoped list with the page. A failed read falls back to the authenticated API.
  const initial = historyState(createAdminClient(), personal, owner, bureau, consent).catch(() => null);
  return <Workspace key={owner + bureau} owner={owner} initial={initial} />;
}
