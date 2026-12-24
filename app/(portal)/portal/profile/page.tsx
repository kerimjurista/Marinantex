import { PersonalizationPanel } from '@/components/personalization/personalization-panel';
import { ProfileCard } from '@/components/personalization/profile-card';
import { AppearanceSettingsPanel } from '@/components/settings/appearance-settings-panel';

export const metadata = { title: 'Profilim | Lexlieu' };

export default function PortalProfilePage() {
  return (
    <>
      <ProfileCard />
      <PersonalizationPanel portal />
      <AppearanceSettingsPanel portal />
    </>
  );
}
