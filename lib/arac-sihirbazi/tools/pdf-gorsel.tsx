'use client';

import { useId } from 'react';
import { DPI_OPTIONS, LARGE_OUTPUT_BYTES, planRaster, type RasterDpi, type RasterFormat } from '../engine/raster-plan';
import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { CheckboxField } from '../ui/checkbox-field';
import { toOptions } from '../ui/radio-group';
import { SelectField } from '../ui/select-field';
import { warningBox } from '../ui/styles';
import { TextField } from '../ui/text-field';
import { WizardShell } from '../ui/wizard-shell';
import { parseSelection } from './page-selection';
import type { ReadyFile, ToolModule, ToolOptionsProps } from './types';

const t = messages.options.pdfToImage;

export interface PdfToImageOptions {
  format: RasterFormat;
  dpi: RasterDpi;
  /** Boş: tüm sayfalar. */
  pages: string;
  /** Onaylanan tahmini boyut. Ayar değişip tahmin farklılaşınca onay kendiliğinden düşer. */
  confirmedBytes: number | null;
}

export function rasterPlanFor(options: PdfToImageOptions, files: readonly ReadyFile[]) {
  const info = files[0]?.info;
  const all = Array.from({ length: info?.pageCount ?? 0 }, (_, index) => index + 1);
  const { pages, error } = options.pages.trim() ? parseSelection(options.pages, files) : { pages: all, error: null };
  const plan = planRaster({ pageSizes: info?.pageSizes ?? [], hasTextLayer: info?.hasTextLayer ?? true }, pages ?? [], options.dpi, options.format);
  return { ...plan, pages, error, large: plan.estimatedBytes > LARGE_OUTPUT_BYTES };
}

function PdfToImageForm({ options, onChange, files, issueId }: ToolOptionsProps<PdfToImageOptions>) {
  const id = useId();
  const { pages, error, estimatedBytes, large, oversizedPage } = rasterPlanFor(options, files);
  const showSummary = pages !== null && oversizedPage === null;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label={t.format} value={options.format} options={toOptions(['png', 'jpg'] as const, t.formats)} onChange={(format) => onChange({ ...options, format })} />
        <SelectField label={t.dpi} value={options.dpi} options={toOptions(DPI_OPTIONS, t.dpis)} onChange={(dpi) => onChange({ ...options, dpi })} />
      </div>
      <div className="max-w-md space-y-1">
        <TextField
          id={id}
          label={t.pages}
          hint={t.pagesHint(files[0]?.info.pageCount ?? 0)}
          placeholder={t.pagesPlaceholder}
          value={options.pages}
          invalid={error !== null}
          describedBy={issueId}
          onChange={(value) => onChange({ ...options, pages: value })}
        />
      </div>
      <p className="min-h-5 text-sm font-medium" aria-live="polite">
        {showSummary ? t.summary(pages.length, estimatedBytes) : ''}
      </p>
      {showSummary && large ? (
        <div role="alert" className={`${warningBox} space-y-2`}>
          <p>{t.large(estimatedBytes)}</p>
          <CheckboxField
            label={t.largeConsent}
            checked={options.confirmedBytes === estimatedBytes}
            onChange={(checked) => onChange({ ...options, confirmedBytes: checked ? estimatedBytes : null })}
          />
        </div>
      ) : null}
    </div>
  );
}

export const pdfToImageTool: ToolModule<PdfToImageOptions> = {
  initialOptions: { format: 'png', dpi: 150, pages: '', confirmedBytes: null },
  Options: PdfToImageForm,
  validate: (options, files) => {
    const plan = rasterPlanFor(options, files);
    if (plan.error) return plan.error;
    if (plan.oversizedPage !== null) return t.oversized(plan.oversizedPage);
    return plan.large && options.confirmedBytes !== plan.estimatedBytes ? t.largeNeeded : null;
  },
  highlightPages: (options, files) => {
    if (!options.pages.trim()) return null;
    const { pages } = rasterPlanFor(options, files);
    return pages ? new Set(pages) : null;
  },
  run: async ({ inputs, options, files, client, call }) => {
    const { pages } = rasterPlanFor(options, files);
    const output = await client.call('renderPages', inputs[0], { pages: pages ?? [], dpi: options.dpi, format: options.format }, call);
    return {
      bytes: output.bytes,
      pageCount: output.pageCount,
      operation: t.outputName,
      extension: output.kind,
      mimeType: output.kind === 'zip' ? 'application/zip' : output.kind === 'png' ? 'image/png' : 'image/jpeg',
    };
  },
};

export default function PdfGorsel({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={pdfToImageTool} />;
}
