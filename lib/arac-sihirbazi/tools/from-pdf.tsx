'use client';

import { useId, type ReactNode } from 'react';
import { formatPageRange } from '../engine/range';
import { messages } from '../messages';
import { CheckboxField } from '../ui/checkbox-field';
import { LivePreview, type LiveResult } from '../ui/live-preview';
import { infoBox, mutedText, warningBox } from '../ui/styles';
import { TextField } from '../ui/text-field';
import { getEngineClient } from '../worker/client';
import { describeNotes } from './document-notes';
import { parseSelection } from './page-selection';
import { StampLayout } from './stamp-shared';
import type { ReadyFile, ToolModule, ToolOptionsProps, ToolOutput } from './types';

// PDF'ten Word, UDF ve Excel'e dönüştüren araçların ortak parçaları: sayfa seçimi, OCR ve önizleme.
// Önizleme gerçek çıktıdır: üretilen dosya yeniden PDF'e çevrilip gösterilir.

const t = messages.options.fromPdf;
const scan = messages.options.extractText;

/** Uzun belgede önizleme beklenmesin diye yalnızca baştaki sayfalar çevrilir. */
const PREVIEW_PAGES = 10;

export function pageSelection(pages: string, files: readonly ReadyFile[]) {
  return pages.trim() ? parseSelection(pages, files) : { pages: [] as number[], error: null };
}

export function PagesField({ pages, files, issueId, onChange }: { pages: string; files: readonly ReadyFile[]; issueId: string; onChange: (pages: string) => void }) {
  const id = useId();
  return (
    <TextField
      id={id}
      label={scan.pages}
      hint={t.pagesHint(files[0]?.info.pageCount ?? 0)}
      placeholder={scan.pagesPlaceholder}
      value={pages}
      invalid={pageSelection(pages, files).error !== null}
      describedBy={issueId}
      onChange={onChange}
    />
  );
}

/** Seçili sayfaların baştaki bölümünü dönüştürüp gösterir. */
export function ConvertPreview({ files, pages, settings, blocked = null, build }: { files: readonly ReadyFile[]; pages: string; settings: string; blocked?: string | null; build: (input: Uint8Array, pages: number[], signal: AbortSignal) => Promise<LiveResult> }) {
  const [file] = files;
  const selected = pageSelection(pages, files);
  if (!file) return null;
  const message = blocked ?? (selected.error ? t.previewInvalid : null);
  if (message) return <p className={infoBox}>{message}</p>;
  const all = selected.pages?.length ? selected.pages : Array.from({ length: file.info.pageCount ?? 1 }, (_, index) => index + 1);
  const shown = all.slice(0, PREVIEW_PAGES);
  return (
    <div className="space-y-2">
      {shown.length < all.length ? <p className={infoBox}>{t.previewPart(PREVIEW_PAGES)}</p> : null}
      <LivePreview file={file.file} settings={`${settings}|${shown.join(',')}`} build={(input, signal) => build(input, shown, signal)} />
    </div>
  );
}

export interface FromPdfOptions {
  /** Boş: tüm sayfalar. */
  pages: string;
  ocr: boolean;
}

interface Target {
  op: 'pdfToDocx' | 'pdfToUdf';
  back: 'docxToPdf' | 'udfToPdf';
  texts: { kept: string; check: string; outputName: string };
  extension: 'docx' | 'udf';
  mimeType: string;
}

export function ocrNotes(output: { ocrPages: readonly number[]; unsurePages: readonly number[]; emptyPages: readonly number[] }): string[] {
  const notes: string[] = [];
  if (output.ocrPages.length > 0) notes.push(scan.ocrUsed(formatPageRange([...output.ocrPages])));
  if (output.unsurePages.length > 0) notes.push(scan.unsure(formatPageRange([...output.unsurePages])));
  if (output.emptyPages.length > 0) notes.push(scan.emptyPages(formatPageRange([...output.emptyPages])));
  return notes;
}

export function createFromPdfTool({ op, back, texts, extension, mimeType }: Target): ToolModule<FromPdfOptions> {
  function FromPdfForm({ options, onChange, files, issueId }: ToolOptionsProps<FromPdfOptions>): ReactNode {
    const scanned = !files[0]?.info.hasTextLayer;
    return (
      <StampLayout
        controls={
          <div className="space-y-4 text-sm">
            <PagesField pages={options.pages} files={files} issueId={issueId} onChange={(pages) => onChange({ ...options, pages })} />
            {scanned && !options.ocr ? <p className={infoBox}>{scan.scanned}</p> : null}
            <CheckboxField label={scan.ocr} hint={scan.ocrHint} checked={options.ocr} onChange={(ocr) => onChange({ ...options, ocr })} />
            {options.ocr ? <p className={warningBox}>{scan.ocrSlow}</p> : null}
            <p className={mutedText}>{texts.kept}</p>
            <p className={mutedText}>{texts.check}</p>
          </div>
        }
        preview={
          <ConvertPreview
            files={files}
            pages={options.pages}
            settings={op}
            blocked={options.ocr ? t.previewOcr : scanned ? t.previewScanned : null}
            build={async (input, pages, signal) => {
              const client = getEngineClient();
              const output = await client.call(op, input, { pages }, { signal });
              const shown = await client.call(back, output.bytes, {}, { signal });
              return { bytes: shown.bytes, pageCount: shown.pageCount, notes: describeNotes(output.notes) };
            }}
          />
        }
      />
    );
  }

  return {
    initialOptions: { pages: '', ocr: false },
    Options: FromPdfForm,
    ownPreview: true,
    validate: (options, files) => pageSelection(options.pages, files).error,
    recovery: { code: 'NO_TEXT_LAYER', hint: scan.recoveryHint, label: scan.recoveryLabel, apply: (options) => (options.ocr ? null : { ...options, ocr: true }) },
    run: async ({ inputs, options, files, client, call }): Promise<ToolOutput> => {
      const output = await client.call(op, inputs[0], { pages: pageSelection(options.pages, files).pages ?? [], ocr: options.ocr }, call);
      return { bytes: output.bytes, pageCount: null, operation: texts.outputName, extension, mimeType, notes: [...ocrNotes(output), ...describeNotes(output.notes)] };
    },
  };
}
