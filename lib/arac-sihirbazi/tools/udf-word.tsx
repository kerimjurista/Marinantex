'use client';

import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { WizardShell } from '../ui/wizard-shell';
import { createSwapTool } from './office-swap';

export const udfToWordTool = createSwapTool({
  op: 'udfToDocx',
  back: 'docxToPdf',
  texts: messages.options.udfToWord,
  extension: 'docx',
  mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
});

export default function UdfWord({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={udfToWordTool} />;
}
