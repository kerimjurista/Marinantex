'use client';

import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { LivePreview } from '../ui/live-preview';
import { mutedText } from '../ui/styles';
import { WizardShell } from '../ui/wizard-shell';
import { getEngineClient } from '../worker/client';
import { describeNotes } from './document-notes';
import { StampLayout } from './stamp-shared';
import type { ToolModule, ToolOptionsProps } from './types';

const t = messages.options.udfToPdf;
type UdfOptions = Record<string, never>;

function UdfForm({ files }: ToolOptionsProps<UdfOptions>) {
  const file = files[0]?.file;
  return (
    <StampLayout
      controls={
        <div className="space-y-3 text-sm">
          <p className="font-medium">{t.heading}</p>
          <p className={mutedText}>{t.kept}</p>
          <p className={mutedText}>{t.check}</p>
        </div>
      }
      preview={
        file ? (
          <LivePreview
            file={file}
            settings=""
            build={async (input, signal) => {
              const output = await getEngineClient().call('udfToPdf', input, {}, { signal });
              return { ...output, notes: describeNotes(output.notes) };
            }}
          />
        ) : null
      }
    />
  );
}

export const udfToPdfTool: ToolModule<UdfOptions> = {
  initialOptions: {},
  Options: UdfForm,
  ownPreview: true,
  validate: () => null,
  run: async ({ inputs, client, call }) => {
    const output = await client.call('udfToPdf', inputs[0], {}, call);
    return { bytes: output.bytes, pageCount: output.pageCount, operation: t.outputName, extension: 'pdf', mimeType: 'application/pdf', notes: describeNotes(output.notes) };
  },
};

export default function UdfPdf({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={udfToPdfTool} />;
}
