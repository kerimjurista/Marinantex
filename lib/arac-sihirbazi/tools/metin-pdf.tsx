'use client';

import { FONT_FAMILIES } from '../engine/font-families';
import { MAX_TEXT_SIZE, MIN_TEXT_SIZE, TEXT_MARGINS_MM, TEXT_PAGE_SIZES, TEXT_SPACINGS, type TextToPdfOptions } from '../engine/text-layout';
import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { CheckboxField } from '../ui/checkbox-field';
import { LivePreview } from '../ui/live-preview';
import { toOptions } from '../ui/radio-group';
import { RangeField } from '../ui/range-field';
import { SelectField } from '../ui/select-field';
import { WizardShell } from '../ui/wizard-shell';
import { getEngineClient } from '../worker/client';
import { describeNotes } from './document-notes';
import { StampLayout } from './stamp-shared';
import type { ToolModule, ToolOptionsProps } from './types';

const t = messages.options.textToPdf;

function TextToPdfForm({ options, onChange, files }: ToolOptionsProps<TextToPdfOptions>) {
  const file = files[0]?.file;
  return (
    <StampLayout
      controls={
        <>
          <SelectField label={t.family} value={options.family} options={toOptions(FONT_FAMILIES, messages.options.fonts)} onChange={(family) => onChange({ ...options, family })} />
          <RangeField label={t.size} value={options.fontSize} min={MIN_TEXT_SIZE} max={MAX_TEXT_SIZE} format={messages.options.stamp.points} onChange={(fontSize) => onChange({ ...options, fontSize })} />
          <SelectField
            label={t.spacing}
            value={options.spacing}
            options={TEXT_SPACINGS.map((value) => ({ value: value as number, label: value.toLocaleString('tr-TR') }))}
            onChange={(spacing) => onChange({ ...options, spacing })}
          />
          <SelectField
            label={t.margin}
            value={options.marginMm}
            options={TEXT_MARGINS_MM.map((value) => ({ value: value as number, label: t.millimetres(value) }))}
            onChange={(marginMm) => onChange({ ...options, marginMm })}
          />
          <SelectField label={t.pageSize} value={options.pageSize} options={toOptions(TEXT_PAGE_SIZES, t.pageSizes)} onChange={(pageSize) => onChange({ ...options, pageSize })} />
          <CheckboxField label={t.justify} checked={options.justify} onChange={(justify) => onChange({ ...options, justify })} />
          <CheckboxField label={t.pageNumbers} checked={options.pageNumbers} onChange={(pageNumbers) => onChange({ ...options, pageNumbers })} />
        </>
      }
      preview={
        file ? (
          <LivePreview
            file={file}
            settings={JSON.stringify(options)}
            build={async (input, signal) => {
              const output = await getEngineClient().call('textToPdf', input, { ...options }, { signal });
              return { ...output, notes: describeNotes(output.notes) };
            }}
          />
        ) : null
      }
    />
  );
}

export const textToPdfTool: ToolModule<TextToPdfOptions> = {
  initialOptions: { family: 'serif', fontSize: 12, spacing: 1.5, marginMm: 25, pageSize: 'a4', justify: false, pageNumbers: false },
  Options: TextToPdfForm,
  ownPreview: true,
  validate: () => null,
  run: async ({ inputs, options, client, call }) => {
    const output = await client.call('textToPdf', inputs[0], { ...options }, call);
    return { bytes: output.bytes, pageCount: output.pageCount, operation: t.outputName, extension: 'pdf', mimeType: 'application/pdf', notes: describeNotes(output.notes) };
  },
};

export default function MetinPdf({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={textToPdfTool} />;
}
