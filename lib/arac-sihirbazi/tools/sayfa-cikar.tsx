'use client';

import { useId } from 'react';
import { cn } from '@/lib/utils';
import { parsePageRange } from '../engine/range';
import { PdfEngineError } from '../engine/types';
import { describeError, toWizardError } from '../hooks/errors';
import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { focusRing } from '../ui/styles';
import { WizardShell } from '../ui/wizard-shell';
import type { ReadyFile, ToolModule, ToolOptionsProps } from './types';

const t = messages.options.extract;

export interface ExtractOptions {
  pages: string;
}

type Parsed = { pages: number[]; error: null } | { pages: null; error: string };

export function parseSelection(text: string, files: readonly ReadyFile[]): Parsed {
  const pageCount = files[0]?.info.pageCount ?? 0;
  try {
    return { pages: parsePageRange(text, pageCount), error: null };
  } catch (error) {
    return { pages: null, error: describeError(toWizardError(error), { pageCount }) };
  }
}

function ExtractOptionsForm({ options, onChange, files, issue, issueId }: ToolOptionsProps<ExtractOptions>) {
  const id = useId();
  const pageCount = files[0]?.info.pageCount ?? 0;
  const parsed = parseSelection(options.pages, files);
  const touched = options.pages.trim().length > 0;
  return (
    <div className="max-w-md space-y-1">
      <label htmlFor={id} className="text-sm font-medium">
        {t.label}
      </label>
      <input
        id={id}
        type="text"
        autoComplete="off"
        spellCheck={false}
        value={options.pages}
        placeholder={t.placeholder}
        aria-invalid={touched && issue !== null}
        aria-describedby={`${id}-ipucu ${issueId}`}
        onChange={(event) => onChange({ pages: event.target.value })}
        className={cn(
          'min-h-[44px] w-full rounded-[var(--radius-sm)] border bg-[var(--main-surface-3,var(--surface))] px-3 py-2 text-sm',
          touched && issue ? 'border-[var(--error)]' : 'border-[var(--main-border,var(--border))]',
          focusRing,
        )}
      />
      <p id={`${id}-ipucu`} className="text-xs text-[var(--main-muted,var(--secondary))]">
        {t.hint(pageCount)}
      </p>
      {parsed.pages ? (
        <p className="text-sm font-medium" aria-live="polite">
          {t.selected(parsed.pages.length)}
        </p>
      ) : null}
    </div>
  );
}

export const extractTool: ToolModule<ExtractOptions> = {
  initialOptions: { pages: '' },
  Options: ExtractOptionsForm,
  validate: (options, files) => parseSelection(options.pages, files).error,
  highlightPages: (options, files) => {
    const parsed = parseSelection(options.pages, files);
    return parsed.pages ? new Set(parsed.pages) : null;
  },
  run: async ({ inputs, options, files, client, call }) => {
    const parsed = parseSelection(options.pages, files);
    if (!parsed.pages) throw new PdfEngineError('INVALID_RANGE');
    const output = await client.call('extractPages', inputs[0], { pages: parsed.pages }, call);
    return { bytes: output.bytes, pageCount: output.pageCount, operation: t.outputName, extension: 'pdf', mimeType: 'application/pdf' };
  },
};

export default function SayfaCikar({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={extractTool} />;
}
