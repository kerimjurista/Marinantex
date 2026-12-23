'use client';

import { useId } from 'react';
import { formatPageRange } from '../engine/range';
import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { CheckboxField } from '../ui/checkbox-field';
import { infoBox, warningBox } from '../ui/styles';
import { TextField } from '../ui/text-field';
import { WizardShell } from '../ui/wizard-shell';
import { parseSelection } from './page-selection';
import type { ReadyFile, ToolModule, ToolOptionsProps } from './types';

const t = messages.options.extractText;

export interface ExtractTextToolOptions {
  /** Boş: tüm sayfalar. */
  pages: string;
  ocr: boolean;
}

function selection(options: ExtractTextToolOptions, files: readonly ReadyFile[]) {
  return options.pages.trim() ? parseSelection(options.pages, files) : { pages: [], error: null };
}

/** Windows Not Defteri Türkçe harfleri ve satırları doğru göstersin: UTF-8 BOM + CRLF. */
export function toTextFile(text: string): Uint8Array {
  return new TextEncoder().encode(`\uFEFF${text.replace(/\r?\n/g, '\r\n')}`);
}

function ExtractTextForm({ options, onChange, files, issueId }: ToolOptionsProps<ExtractTextToolOptions>) {
  const id = useId();
  return (
    <div className="space-y-4">
      {!files[0]?.info.hasTextLayer && !options.ocr ? <p className={infoBox}>{t.scanned}</p> : null}
      <div className="max-w-md space-y-1">
        <TextField
          id={id}
          label={t.pages}
          hint={t.pagesHint(files[0]?.info.pageCount ?? 0)}
          placeholder={t.pagesPlaceholder}
          value={options.pages}
          invalid={selection(options, files).error !== null}
          describedBy={issueId}
          onChange={(pages) => onChange({ ...options, pages })}
        />
      </div>
      <CheckboxField label={t.ocr} hint={t.ocrHint} checked={options.ocr} onChange={(ocr) => onChange({ ...options, ocr })} />
      {options.ocr ? <p className={warningBox}>{t.ocrSlow}</p> : null}
    </div>
  );
}

export const extractTextTool: ToolModule<ExtractTextToolOptions> = {
  initialOptions: { pages: '', ocr: false },
  Options: ExtractTextForm,
  validate: (options, files) => selection(options, files).error,
  highlightPages: (options, files) => {
    const { pages } = selection(options, files);
    return pages?.length ? new Set(pages) : null;
  },
  recovery: {
    code: 'NO_TEXT_LAYER',
    hint: t.recoveryHint,
    label: t.recoveryLabel,
    apply: (options) => (options.ocr ? null : { ...options, ocr: true }),
  },
  run: async ({ inputs, options, files, client, call }) => {
    const output = await client.call('extractText', inputs[0], { pages: selection(options, files).pages ?? [], ocr: options.ocr }, call);
    const notes: string[] = [];
    if (output.ocrPages.length > 0) notes.push(t.ocrUsed(formatPageRange(output.ocrPages)));
    if (output.unsurePages.length > 0) notes.push(t.unsure(formatPageRange(output.unsurePages)));
    if (output.emptyPages.length > 0) notes.push(t.emptyPages(formatPageRange(output.emptyPages)));
    return {
      bytes: toTextFile(output.text),
      text: output.text,
      pageCount: output.pageTexts.length,
      operation: t.outputName,
      extension: 'txt',
      mimeType: 'text/plain;charset=utf-8',
      notes,
    };
  },
};

export default function MetinCikar({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={extractTextTool} />;
}
