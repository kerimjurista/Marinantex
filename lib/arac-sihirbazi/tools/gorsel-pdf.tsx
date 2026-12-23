'use client';

import { FIT_MODES, MARGINS_MM, ORIENTATIONS, PAGE_SIZES, type ImagePageOptions } from '../engine/image-layout';
import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { ImagePages } from '../ui/image-pages';
import { RadioGroup, toOptions } from '../ui/radio-group';
import { SelectField } from '../ui/select-field';
import { WizardShell } from '../ui/wizard-shell';
import type { ToolModule, ToolOptionsProps } from './types';

const t = messages.options.imageToPdf;

function ImageToPdfForm({ options, onChange, files }: ToolOptionsProps<ImagePageOptions>) {
  const ownSize = options.pageSize === 'gorsel';
  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <SelectField
          label={t.pageSize}
          hint={ownSize ? t.ownSizeHint : undefined}
          value={options.pageSize}
          options={toOptions(PAGE_SIZES, t.pageSizes)}
          onChange={(pageSize) => onChange({ ...options, pageSize })}
        />
        <SelectField
          label={t.orientation}
          value={options.orientation}
          options={toOptions(ORIENTATIONS, t.orientations)}
          disabled={ownSize}
          onChange={(orientation) => onChange({ ...options, orientation })}
        />
        <SelectField
          label={t.margin}
          value={options.marginMm}
          options={MARGINS_MM.map((value) => ({ value: value as number, label: t.margins[value] }))}
          onChange={(marginMm) => onChange({ ...options, marginMm })}
        />
      </div>
      {ownSize ? null : (
        <RadioGroup legend={t.fit} value={options.fit} options={toOptions(FIT_MODES, t.fits)} onChange={(fit) => onChange({ ...options, fit })} />
      )}
      <ImagePages files={files} options={options} />
    </div>
  );
}

export const imageToPdfTool: ToolModule<ImagePageOptions> = {
  initialOptions: { pageSize: 'a4', orientation: 'otomatik', fit: 'sigdir', marginMm: 0 },
  Options: ImageToPdfForm,
  ownPreview: true,
  validate: () => null,
  run: async ({ inputs, options, client, call }) => {
    const output = await client.call('imagesToPdf', inputs, { ...options }, call);
    return { bytes: output.bytes, pageCount: output.pageCount, operation: t.outputName, extension: 'pdf', mimeType: 'application/pdf' };
  },
};

export default function GorselPdf({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={imageToPdfTool} />;
}
