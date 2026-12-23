'use client';

import { EXCEL_ORIENTATIONS, type ExcelToPdfOptions } from '../engine/excel-options';
import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { CheckboxField } from '../ui/checkbox-field';
import { LivePreview } from '../ui/live-preview';
import { SelectField } from '../ui/select-field';
import { mutedText } from '../ui/styles';
import { WizardShell } from '../ui/wizard-shell';
import { getEngineClient } from '../worker/client';
import { describeNotes } from './document-notes';
import { StampLayout } from './stamp-shared';
import type { ToolModule, ToolOptionsProps } from './types';

const t = messages.options.excelToPdf;

function ExcelForm({ options, onChange, files }: ToolOptionsProps<ExcelToPdfOptions>) {
  const file = files[0]?.file;
  return (
    <StampLayout
      controls={
        <div className="space-y-4 text-sm">
          <SelectField label={t.orientation} value={options.orientation} options={EXCEL_ORIENTATIONS.map((value) => ({ value, label: t.orientations[value] }))} onChange={(orientation) => onChange({ ...options, orientation })} />
          <CheckboxField label={t.gridLines} hint={t.gridLinesHint} checked={options.gridLines} onChange={(gridLines) => onChange({ ...options, gridLines })} />
          <p className={mutedText}>{t.check}</p>
        </div>
      }
      preview={
        file ? (
          <LivePreview
            file={file}
            settings={JSON.stringify(options)}
            build={async (input, signal) => {
              const output = await getEngineClient().call('xlsxToPdf', input, options, { signal });
              return { ...output, notes: describeNotes(output.notes) };
            }}
          />
        ) : null
      }
    />
  );
}

export const excelToPdfTool: ToolModule<ExcelToPdfOptions> = {
  initialOptions: { orientation: 'otomatik', gridLines: false },
  Options: ExcelForm,
  ownPreview: true,
  validate: () => null,
  run: async ({ inputs, options, client, call }) => {
    const output = await client.call('xlsxToPdf', inputs[0], options, call);
    return { bytes: output.bytes, pageCount: output.pageCount, operation: t.outputName, extension: 'pdf', mimeType: 'application/pdf', notes: describeNotes(output.notes) };
  },
};

export default function ExcelPdf({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={excelToPdfTool} />;
}
