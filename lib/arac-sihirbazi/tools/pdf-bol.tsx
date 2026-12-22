'use client';

import { useId } from 'react';
import { planSplit, type SplitOptions } from '../engine/split-plan';
import { PdfEngineError } from '../engine/types';
import { describeError, toWizardError } from '../hooks/errors';
import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { CheckboxField } from '../ui/checkbox-field';
import { choiceInput, warningBox } from '../ui/styles';
import { TextField } from '../ui/text-field';
import { WizardShell } from '../ui/wizard-shell';
import type { ReadyFile, ToolModule, ToolOptionsProps } from './types';

const t = messages.options.split;

/** Bu sayıdan itibaren işlemden önce ayrıca onay istenir. */
export const MANY_PARTS = 200;

export interface SplitToolOptions {
  mode: SplitOptions['mode'];
  ranges: string;
  every: string;
  /** Kullanıcının onayladığı parça sayısı. Ayar değişip sayı farklılaşınca onay kendiliğinden düşer. */
  confirmedParts: number | null;
}

type Plan = { groups: number[][]; request: SplitOptions; error: null } | { groups: null; request: null; error: string };

export function planFor(options: SplitToolOptions, files: readonly ReadyFile[]): Plan {
  const pageCount = files[0]?.info.pageCount ?? 0;
  const fail = (error: string): Plan => ({ groups: null, request: null, error });
  let request: SplitOptions;
  if (options.mode === 'ranges') request = { mode: 'ranges', ranges: options.ranges };
  else if (options.mode === 'single') request = { mode: 'single' };
  else {
    const text = options.every.trim();
    if (!/^\d{1,6}$/.test(text) || Number(text) < 1) return fail(t.everyInvalid);
    request = { mode: 'everyN', n: Number(text) };
  }
  try {
    const groups = planSplit(pageCount, request);
    // Tek parça tüm belgeyi kapsıyorsa çıktı girdinin aynısı olurdu.
    if (groups.length === 1 && groups[0].length === pageCount) return fail(t.notSplit);
    return { groups, request, error: null };
  } catch (error) {
    return fail(describeError(toWizardError(error), { pageCount }));
  }
}

const MODES = ['ranges', 'everyN', 'single'] as const;

function SplitOptionsForm({ options, onChange, files, issueId }: ToolOptionsProps<SplitToolOptions>) {
  const id = useId();
  const pageCount = files[0]?.info.pageCount ?? 0;
  const { groups, error } = planFor(options, files);
  const parts = groups?.length ?? 0;
  const value = options.mode === 'ranges' ? options.ranges : options.every;
  const invalid = error !== null && value.trim().length > 0;
  return (
    <div className="space-y-4">
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">{t.modeLabel}</legend>
        {MODES.map((mode) => (
          <label key={mode} className="flex min-h-[44px] items-center gap-2 text-sm">
            <input
              type="radio"
              name={`${id}-mod`}
              className={choiceInput}
              checked={options.mode === mode}
              onChange={() => onChange({ ...options, mode })}
            />
            {t.modes[mode]}
          </label>
        ))}
      </fieldset>
      {options.mode !== 'single' ? (
        <div className="max-w-md space-y-1">
          {options.mode === 'ranges' ? (
            <TextField
              id={`${id}-aralik`}
              label={t.rangesLabel}
              hint={t.rangesHint(pageCount)}
              placeholder={t.rangesPlaceholder}
              value={options.ranges}
              invalid={invalid}
              describedBy={issueId}
              onChange={(ranges) => onChange({ ...options, ranges })}
            />
          ) : (
            <TextField
              id={`${id}-adet`}
              label={t.everyLabel}
              hint={t.everyHint(pageCount)}
              inputMode="numeric"
              value={options.every}
              invalid={invalid}
              describedBy={issueId}
              onChange={(every) => onChange({ ...options, every })}
            />
          )}
        </div>
      ) : null}
      <p className="min-h-5 text-sm font-medium" aria-live="polite">
        {parts > 0 && parts < MANY_PARTS ? t.summary(parts) : ''}
      </p>
      {parts >= MANY_PARTS ? (
        <div role="alert" className={`${warningBox} space-y-2`}>
          <p>{t.manyParts(parts)}</p>
          <CheckboxField
            label={t.manyPartsConsent(parts)}
            checked={options.confirmedParts === parts}
            onChange={(checked) => onChange({ ...options, confirmedParts: checked ? parts : null })}
          />
        </div>
      ) : null}
    </div>
  );
}

export const splitTool: ToolModule<SplitToolOptions> = {
  initialOptions: { mode: 'ranges', ranges: '', every: '10', confirmedParts: null },
  Options: SplitOptionsForm,
  validate: (options, files) => {
    const plan = planFor(options, files);
    if (!plan.groups) return plan.error;
    return plan.groups.length >= MANY_PARTS && options.confirmedParts !== plan.groups.length ? t.manyPartsNeeded : null;
  },
  highlightPages: (options, files) => {
    if (options.mode !== 'ranges') return null;
    const plan = planFor(options, files);
    return plan.groups ? new Set(plan.groups.flat()) : null;
  },
  run: async ({ inputs, options, files, client, call }) => {
    const plan = planFor(options, files);
    if (!plan.request) throw new PdfEngineError('INVALID_OPTIONS');
    const output = await client.call('splitPdfForDownload', inputs[0], plan.request, call);
    const zip = output.kind === 'zip';
    return {
      bytes: output.bytes,
      pageCount: output.pageCount,
      operation: zip ? t.outputName : t.singleOutputName,
      extension: zip ? 'zip' : 'pdf',
      mimeType: zip ? 'application/zip' : 'application/pdf',
    };
  },
};

export default function PdfBol({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={splitTool} />;
}
