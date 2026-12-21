import {AccountTools} from '@/components/settings/account-tools';
import { AppearanceSettingsPanel } from '@/components/settings/appearance-settings-panel';
import { AssistantOpsPanel } from '@/components/settings/assistant-ops-panel';

export default function SettingsPage() {
  return (
    <main className="space-y-4">
      <AccountTools/>
      <AppearanceSettingsPanel />
      <AssistantOpsPanel />
    </main>
  );
}
