'use client';

import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { CheckboxField } from '../ui/checkbox-field';
import { WizardShell } from '../ui/wizard-shell';
import type { ToolModule, ToolOptionsProps } from './types';

const t = messages.options.merge;

export interface MergeOptions {
  insertBlankBetween: boolean;
  scaleToA4: boolean;
}

function MergeOptionsForm({ options, onChange }: ToolOptionsProps<MergeOptions>) {
  return (
    <>
      <CheckboxField
        label={t.insertBlank}
        hint={t.insertBlankHint}
        checked={options.insertBlankBetween}
        onChange={(insertBlankBetween) => onChange({ ...options, insertBlankBetween })}
      />
      <CheckboxField
        label={t.scaleToA4}
        hint={t.scaleToA4Hint}
        checked={options.scaleToA4}
        onChange={(scaleToA4) => onChange({ ...options, scaleToA4 })}
      />
    </>
  );
}

export const mergeTool: ToolModule<MergeOptions> = {
  initialOptions: { insertBlankBetween: false, scaleToA4: false },
  Options: MergeOptionsForm,
  validate: (_options, files) => (files.length < 2 ? t.needTwo : null),
  run: async ({ inputs, options, client, call }) => {
    const output = await client.call('mergePdfs', inputs, { ...options }, call);
    return { bytes: output.bytes, pageCount: output.pageCount, operation: t.outputName, extension: 'pdf', mimeType: 'application/pdf' };
  },
};

export default function PdfBirlestir({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={mergeTool} />;
}
