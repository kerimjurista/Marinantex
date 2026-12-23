'use client';

import { PdfEngineError } from '../engine/types';
import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { WizardShell } from '../ui/wizard-shell';
import { PageSelectionForm, parseSelection, type PageSelectionOptions } from './page-selection';
import type { ToolModule, ToolOptionsProps } from './types';

const t = messages.options.remove;

function RemoveOptionsForm(props: ToolOptionsProps<PageSelectionOptions>) {
  return <PageSelectionForm {...props} texts={t} tone="remove" />;
}

export const removeTool: ToolModule<PageSelectionOptions> = {
  initialOptions: { pages: '' },
  Options: RemoveOptionsForm,
  ownPreview: true,
  validate: (options, files) => {
    const parsed = parseSelection(options.pages, files);
    if (!parsed.pages) return parsed.error;
    // Tüm sayfalar silinirse geriye boş PDF kalırdı (EMPTY_RESULT); işlem hiç başlatılmaz.
    return parsed.pages.length >= (files[0]?.info.pageCount ?? 0) ? t.allSelected : null;
  },
  run: async ({ inputs, options, files, client, call }) => {
    const parsed = parseSelection(options.pages, files);
    if (!parsed.pages) throw new PdfEngineError('INVALID_RANGE');
    const output = await client.call('removePages', inputs[0], { pages: parsed.pages }, call);
    return { bytes: output.bytes, pageCount: output.pageCount, operation: t.outputName, extension: 'pdf', mimeType: 'application/pdf' };
  },
};

export default function SayfaSil({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={removeTool} />;
}
