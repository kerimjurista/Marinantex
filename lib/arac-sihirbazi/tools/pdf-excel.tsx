'use client';

import { EXCEL_CONTENTS, type PdfToExcelOptions } from '../engine/excel-options';
import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { RadioGroup } from '../ui/radio-group';
import { mutedText } from '../ui/styles';
import { WizardShell } from '../ui/wizard-shell';
import { getEngineClient } from '../worker/client';
import { describeNotes } from './document-notes';
import { ConvertPreview, ocrNotes, pageSelection, PagesField } from './from-pdf';
import { StampLayout } from './stamp-shared';
import type { ToolModule, ToolOptionsProps } from './types';

const t = messages.options.fromPdf.excel;

export interface PdfToExcelToolOptions {
  /** Boş: tüm sayfalar. */
  pages: string;
  content: PdfToExcelOptions['content'];
}

function PdfExcelForm({ options, onChange, files, issueId }: ToolOptionsProps<PdfToExcelToolOptions>) {
  return (
    <StampLayout
      controls={
        <div className="space-y-4 text-sm">
          <RadioGroup legend={t.content} value={options.content} options={EXCEL_CONTENTS.map((value) => ({ value, label: t.contents[value] }))} onChange={(content) => onChange({ ...options, content })} />
          <PagesField pages={options.pages} files={files} issueId={issueId} onChange={(pages) => onChange({ ...options, pages })} />
          <p className={mutedText}>{t.check}</p>
        </div>
      }
      preview={
        <ConvertPreview
          files={files}
          pages={options.pages}
          settings={options.content}
          blocked={files[0]?.info.hasTextLayer ? null : t.scanned}
          build={async (input, pages, signal) => {
            const client = getEngineClient();
            const output = await client.call('pdfToXlsx', input, { content: options.content, pages }, { signal });
            const shown = await client.call('xlsxToPdf', output.bytes, { orientation: 'otomatik', gridLines: true }, { signal });
            return { bytes: shown.bytes, pageCount: shown.pageCount, notes: options.content === 'tablolar' ? [t.found(output.tables)] : [] };
          }}
        />
      }
    />
  );
}

export const pdfToExcelTool: ToolModule<PdfToExcelToolOptions> = {
  initialOptions: { pages: '', content: 'tablolar' },
  Options: PdfExcelForm,
  ownPreview: true,
  validate: (options, files) => pageSelection(options.pages, files).error,
  recovery: { code: 'NO_TABLES', hint: t.recoveryHint, label: t.recoveryLabel, apply: (options) => (options.content === 'hepsi' ? null : { ...options, content: 'hepsi' }) },
  run: async ({ inputs, options, files, client, call }) => {
    const output = await client.call('pdfToXlsx', inputs[0], { content: options.content, pages: pageSelection(options.pages, files).pages ?? [] }, call);
    return {
      bytes: output.bytes,
      pageCount: null,
      operation: t.outputName,
      extension: 'xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      notes: [...(output.tables > 0 ? [t.found(output.tables)] : []), ...ocrNotes(output), ...describeNotes(output.notes)],
    };
  },
};

export default function PdfExcel({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={pdfToExcelTool} />;
}
