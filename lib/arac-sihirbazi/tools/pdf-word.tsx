'use client';

import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { WizardShell } from '../ui/wizard-shell';
import { createFromPdfTool } from './from-pdf';

export const pdfToWordTool = createFromPdfTool({
  op: 'pdfToDocx',
  back: 'docxToPdf',
  texts: messages.options.fromPdf.word,
  extension: 'docx',
  mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
});

export default function PdfWord({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={pdfToWordTool} />;
}
