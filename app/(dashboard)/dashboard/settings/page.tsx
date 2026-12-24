import {AccountTools} from '@/components/settings/account-tools';
import { AppearanceSettingsPanel } from '@/components/settings/appearance-settings-panel';
import { MyNobleraiPreferences } from '@/components/settings/noblerai-preferences';

export default function SettingsPage() {
  return (
    <div className="space-y-4">
      <AccountTools/>
      <AppearanceSettingsPanel />
      <MyNobleraiPreferences />
    </div>
  );
}
