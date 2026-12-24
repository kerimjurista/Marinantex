'use client';

import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { PasswordField } from '../ui/password-field';
import { warningBox } from '../ui/styles';
import { WizardShell } from '../ui/wizard-shell';
import type { ToolModule } from './types';

const t = messages.options.lock;
/** Standardın sınırı (engine/lock.ts). Türkçe harfler iki bayt tutar. */
const MAX_BYTES = 127;

export interface LockOptions {
  /** Kutulara her yazışta artar; ekranın yenilenmesi içindir. Parolanın kendisi burada DURMAZ. */
  edits: number;
}

// Parola yalnızca bu değişkenlerdedir: React durumuna, depolamaya ya da log'a yazılmaz. İşlem onu
// alırken siler; geri dönünce, iptalde ve sayfadan çıkınca forget() ile de silinir.
let secret = '';
let again = '';

function forget() {
  secret = '';
  again = '';
}

function takeSecret(): string {
  const value = secret;
  forget();
  return value;
}

export const lockTool: ToolModule<LockOptions> = {
  initialOptions: { edits: 0 },
  Options: ({ options, onChange, issueId }) => {
    const changed = () => onChange({ edits: options.edits + 1 });
    return (
      <>
        <PasswordField
          label={t.label}
          hint={t.hint}
          showLabel={t.show}
          describedBy={issueId}
          onInput={(value) => {
            secret = value;
            changed();
          }}
        />
        <PasswordField
          label={t.again}
          describedBy={issueId}
          onInput={(value) => {
            again = value;
            changed();
          }}
        />
        <p className={warningBox}>{t.warning}</p>
      </>
    );
  },
  validate: () => {
    if (!secret) return t.needed;
    if (new TextEncoder().encode(secret.normalize('NFKC')).length > MAX_BYTES) return t.tooLong;
    if (!again) return t.neededAgain;
    return secret === again ? null : t.different;
  },
  forget,
  run: async ({ inputs, client, call }) => {
    const output = await client.call('lockPdf', inputs[0], { password: takeSecret() }, call);
    return { ...output, operation: t.outputName, extension: 'pdf', mimeType: 'application/pdf', notes: [t.done], locked: true };
  },
};

export default function ParolaEkle({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={lockTool} />;
}
