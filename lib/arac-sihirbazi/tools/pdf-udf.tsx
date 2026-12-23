'use client';

import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { WizardShell } from '../ui/wizard-shell';
import { createFromPdfTool } from './from-pdf';

export const pdfToUdfTool = createFromPdfTool({
  op: 'pdfToUdf',
  back: 'udfToPdf',
  texts: messages.options.fromPdf.udf,
  extension: 'udf',
  mimeType: 'application/octet-stream',
});

export default function PdfUdf({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={pdfToUdfTool} />;
}
