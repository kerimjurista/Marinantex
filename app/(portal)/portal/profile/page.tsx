import { PersonalizationPanel } from '@/components/personalization/personalization-panel';
import { ProfileCard } from '@/components/personalization/profile-card';
import { AppearanceSettingsPanel } from '@/components/settings/appearance-settings-panel';
import { requirePortalTwoFactor } from '@/lib/portal/two-factor';

export const metadata = { title: 'Profilim | Lexlieu' };

export default async function PortalProfilePage() {
  await requirePortalTwoFactor('/portal/profile');
  return (
    <div className="space-y-4">
      <ProfileCard />
      <PersonalizationPanel portal />
      <AppearanceSettingsPanel portal />
    </div>
  );
}
