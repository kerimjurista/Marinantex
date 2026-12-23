'use client';

import { PdfEngineError } from '../engine/types';
import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { PasswordField } from '../ui/password-field';
import { infoBox } from '../ui/styles';
import { WizardShell } from '../ui/wizard-shell';
import type { ToolModule } from './types';

const t = messages.options.unlock;

export interface UnlockOptions {
  /** Kutuya her yazışta artar; ekranın yenilenmesi içindir. Parolanın kendisi burada DURMAZ. */
  edits: number;
}

// Parola yalnızca bu değişkendedir: React durumuna, depolamaya ya da log'a yazılmaz. İşlem onu
// alırken siler; geri dönünce, iptalde ve sayfadan çıkınca forget() ile de silinir.
let secret = '';

function takeSecret(): string {
  const value = secret;
  secret = '';
  return value;
}

/** Dosya başına yanlış deneme sayısı. Dosya bırakılınca kendiliğinden silinir. */
const failures = new WeakMap<File, number>();

export const unlockTool: ToolModule<UnlockOptions> = {
  initialOptions: { edits: 0 },
  ownPreview: true,
  Options: ({ options, onChange, files, issueId }) =>
    files[0]?.info.encrypted ? (
      <>
        <PasswordField
          label={t.label}
          hint={t.hint}
          showLabel={t.show}
          describedBy={issueId}
          onInput={(value) => {
            secret = value;
            onChange({ edits: options.edits + 1 });
          }}
        />
        <p className={infoBox}>{t.onlyKnown}</p>
      </>
    ) : null,
  validate: (_options, files) => {
    if (files[0] && !files[0].info.encrypted) return t.notEncrypted;
    return secret ? null : t.needed;
  },
  forget: () => {
    secret = '';
  },
  run: async ({ inputs, files, client, call }) => {
    const { file } = files[0];
    try {
      const output = await client.call('unlockPdf', inputs[0], { password: takeSecret() }, call);
      failures.delete(file);
      return { ...output, operation: t.outputName, extension: 'pdf', mimeType: 'application/pdf', notes: [t.done] };
    } catch (error) {
      if (!(error instanceof PdfEngineError) || error.code !== 'WRONG_PASSWORD') throw error;
      const attempts = (failures.get(file) ?? 0) + 1;
      failures.set(file, attempts);
      throw new PdfEngineError('WRONG_PASSWORD', { ...error.details, attempts });
    }
  },
};

export default function ParolaKaldir({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={unlockTool} />;
}
