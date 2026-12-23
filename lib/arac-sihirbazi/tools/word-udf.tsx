'use client';

import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { WizardShell } from '../ui/wizard-shell';
import { createSwapTool } from './office-swap';

export const wordToUdfTool = createSwapTool({
  op: 'docxToUdf',
  back: 'udfToPdf',
  texts: messages.options.wordToUdf,
  extension: 'udf',
  mimeType: 'application/octet-stream',
});

export default function WordUdf({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={wordToUdfTool} />;
}
