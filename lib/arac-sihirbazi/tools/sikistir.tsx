'use client';

import { isRasterLevel, levelOrder, type CompressLevel } from '../engine/compress-levels';
import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { CheckboxField } from '../ui/checkbox-field';
import { RadioGroup } from '../ui/radio-group';
import { infoBox, mutedText, warningBox } from '../ui/styles';
import { WizardShell } from '../ui/wizard-shell';
import type { ReadyFile, ToolModule } from './types';

const t = messages.options.compress;

export interface CompressOptions {
  /** null: kullanıcı seçmedi, belgeye göre önerilen seviye geçerlidir. */
  level: CompressLevel | null;
  textLossAccepted: boolean;
}

const orderFor = (files: readonly ReadyFile[]) => levelOrder(files[0]?.info.hasTextLayer ?? true);

export function chosenLevel(options: CompressOptions, files: readonly ReadyFile[]): CompressLevel {
  return options.level ?? orderFor(files)[0];
}

export const compressTool: ToolModule<CompressOptions> = {
  initialOptions: { level: null, textLossAccepted: false },
  Options: ({ options, onChange, files }) => {
    const order = orderFor(files);
    const level = chosenLevel(options, files);
    return (
      <div className="space-y-4">
        <p className={infoBox}>{files[0]?.info.hasTextLayer ? t.textDocument : t.scannedDocument}</p>
        <RadioGroup
          legend={t.level}
          value={level}
          options={order.map((value, index) => ({ value, label: index === 0 ? `${t.levels[value]} (${t.recommended})` : t.levels[value] }))}
          onChange={(next) => onChange({ ...options, level: next })}
        />
        <p className={`text-sm ${mutedText}`} aria-live="polite">
          {t.details[level]}
        </p>
        {isRasterLevel(level) ? (
          <div className={`${warningBox} space-y-2`}>
            <p>{t.rasterWarning}</p>
            <CheckboxField label={t.consent} checked={options.textLossAccepted} onChange={(textLossAccepted) => onChange({ ...options, textLossAccepted })} />
          </div>
        ) : null}
      </div>
    );
  },
  validate: (options, files) => (isRasterLevel(chosenLevel(options, files)) && !options.textLossAccepted ? t.consentNeeded : null),
  run: async ({ inputs, options, files, client, call }) => {
    const output = await client.call('compressPdf', inputs[0], { level: chosenLevel(options, files) }, call);
    return { ...output, operation: t.outputName, extension: 'pdf', mimeType: 'application/pdf', compareSize: true };
  },
};

export default function Sikistir({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={compressTool} />;
}
