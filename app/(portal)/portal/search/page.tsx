import { PortalSearchExplorer } from '@/components/portal/portal-search-explorer';
import { requirePortalTwoFactor } from '@/lib/portal/two-factor';

export default async function PortalSearchPage() {
  await requirePortalTwoFactor('/portal/search');
  return <PortalSearchExplorer />;
}
