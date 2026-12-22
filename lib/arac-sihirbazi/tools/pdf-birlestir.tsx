'use client';

import { useId } from 'react';
import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { WizardShell } from '../ui/wizard-shell';
import type { ToolModule, ToolOptionsProps } from './types';

const t = messages.options.merge;

export interface MergeOptions {
  insertBlankBetween: boolean;
}

function MergeOptionsForm({ options, onChange }: ToolOptionsProps<MergeOptions>) {
  const id = useId();
  return (
    <div className="flex items-start gap-2">
      <input
        id={id}
        type="checkbox"
        className="mt-0.5 h-5 w-5 shrink-0"
        checked={options.insertBlankBetween}
        aria-describedby={`${id}-ipucu`}
        onChange={(event) => onChange({ ...options, insertBlankBetween: event.target.checked })}
      />
      <div>
        <label htmlFor={id} className="text-sm font-medium">
          {t.insertBlank}
        </label>
        <p id={`${id}-ipucu`} className="text-xs text-[var(--main-muted,var(--secondary))]">
          {t.insertBlankHint}
        </p>
      </div>
    </div>
  );
}

export const mergeTool: ToolModule<MergeOptions> = {
  initialOptions: { insertBlankBetween: false },
  Options: MergeOptionsForm,
  validate: (_options, files) => (files.length < 2 ? t.needTwo : null),
  run: async ({ inputs, options, client, call }) => {
    const output = await client.call('mergePdfs', inputs, { insertBlankBetween: options.insertBlankBetween }, call);
    return { bytes: output.bytes, pageCount: output.pageCount, operation: t.outputName, extension: 'pdf', mimeType: 'application/pdf' };
  },
};

export default function PdfBirlestir({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={mergeTool} />;
}
