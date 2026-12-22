'use client';

import { PdfEngineError } from '../engine/types';
import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { WizardShell } from '../ui/wizard-shell';
import { PageSelectionForm, parseSelection, type PageSelectionOptions } from './page-selection';
import type { ToolModule, ToolOptionsProps } from './types';

export { parseSelection } from './page-selection';

const t = messages.options.extract;

function ExtractOptionsForm(props: ToolOptionsProps<PageSelectionOptions>) {
  return <PageSelectionForm {...props} texts={t} tone="keep" />;
}

export const extractTool: ToolModule<PageSelectionOptions> = {
  initialOptions: { pages: '' },
  Options: ExtractOptionsForm,
  ownPreview: true,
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
