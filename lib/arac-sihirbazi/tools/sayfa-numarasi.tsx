'use client';

import { useId, useState } from 'react';
import { NUMBER_FORMATS, NUMBER_POSITIONS, pageNumberText, placePageNumber, type NumberFormat, type NumberPosition } from '../engine/stamp-layout';
import { useStampFont } from '../hooks/use-stamp-font';
import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { CheckboxField } from '../ui/checkbox-field';
import { RadioGroup, toOptions } from '../ui/radio-group';
import { RangeField } from '../ui/range-field';
import { SelectField } from '../ui/select-field';
import { StampStage, StampText } from '../ui/stamp-stage';
import { errorBox, mutedText } from '../ui/styles';
import { TextField } from '../ui/text-field';
import { WizardShell } from '../ui/wizard-shell';
import { StampLayout } from './stamp-shared';
import type { ToolModule, ToolOptionsProps } from './types';

const t = messages.options.pageNumbers;
const s = messages.options.stamp;

export interface PageNumbersToolOptions {
  position: NumberPosition;
  start: string;
  format: NumberFormat;
  skipFirst: boolean;
  marginMm: number;
  fontSize: number;
}

const parseStart = (text: string): number | null => (/^\d{1,6}$/.test(text.trim()) ? Number(text) : null);

function PageNumbersForm({ options, onChange, files, issueId }: ToolOptionsProps<PageNumbersToolOptions>) {
  const id = useId();
  const file = files[0];
  const pageCount = file?.info.pageCount ?? 0;
  const [page, setPage] = useState(1);
  const font = useStampFont();
  const start = parseStart(options.start);
  const text = start === null ? null : pageNumberText(page, pageCount, { ...options, start });
  const update = (patch: Partial<PageNumbersToolOptions>) => onChange({ ...options, ...patch });
  return (
    <StampLayout
      controls={
        <>
          <RadioGroup legend={t.position} columns={3} value={options.position} options={toOptions(NUMBER_POSITIONS, s.positions)} onChange={(position) => update({ position })} />
          <SelectField label={t.format} value={options.format} options={toOptions(NUMBER_FORMATS, t.formats)} onChange={(format) => update({ format })} />
          <div className="space-y-1">
            <TextField
              id={id}
              label={t.start}
              hint={t.startHint}
              inputMode="numeric"
              value={options.start}
              invalid={start === null}
              describedBy={issueId}
              onChange={(value) => update({ start: value })}
            />
          </div>
          <CheckboxField label={t.skipFirst} hint={t.skipFirstHint} checked={options.skipFirst} onChange={(skipFirst) => update({ skipFirst })} />
          <RangeField label={t.margin} value={options.marginMm} min={3} max={40} format={s.millimetres} onChange={(marginMm) => update({ marginMm })} />
          <RangeField label={t.size} value={options.fontSize} min={6} max={36} format={s.points} onChange={(fontSize) => update({ fontSize })} />
        </>
      }
      preview={
        <>
          {font.status === 'failed' ? (
            <p role="alert" className={errorBox}>
              {s.fontFailed}
            </p>
          ) : null}
          <StampStage file={file?.file} pageCount={pageCount} page={page} onPageChange={setPage}>
            {(view) => {
              if (text === null || font.status !== 'ready') return null;
              const box = placePageNumber(view, font.measure(false)(text) * options.fontSize, options);
              return (
                <div data-page-number className="pointer-events-none absolute" style={{ left: box.x * view.scale, top: (view.height - box.y - box.height) * view.scale }}>
                  <StampText lines={[text]} size={box} fontSize={options.fontSize} scale={view.scale} bold={false} color="#000000" />
                </div>
              );
            }}
          </StampStage>
          <p role="status" className={`min-h-5 text-sm ${mutedText}`}>
            {start !== null && text === null ? t.noNumber : ''}
          </p>
        </>
      }
    />
  );
}

export const pageNumbersTool: ToolModule<PageNumbersToolOptions> = {
  initialOptions: { position: 'alt-orta', start: '1', format: 'sade', skipFirst: false, marginMm: 10, fontSize: 11 },
  Options: PageNumbersForm,
  ownPreview: true,
  validate: (options, files) => {
    if (parseStart(options.start) === null) return t.startInvalid;
    return options.skipFirst && (files[0]?.info.pageCount ?? 0) < 2 ? t.nothingLeft : null;
  },
  run: async ({ inputs, options, client, call }) => {
    const output = await client.call('addPageNumbers', inputs[0], { ...options, start: parseStart(options.start) ?? 1 }, call);
    return { bytes: output.bytes, pageCount: output.pageCount, operation: t.outputName, extension: 'pdf', mimeType: 'application/pdf' };
  },
};

export default function SayfaNumarasi({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={pageNumbersTool} />;
}
