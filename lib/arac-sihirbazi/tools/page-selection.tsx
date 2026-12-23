'use client';

import { useId } from 'react';
import { formatPageRange, parsePageRange } from '../engine/range';
import { describeError, toWizardError } from '../hooks/errors';
import { messages } from '../messages';
import { PagePicker, type PickerTone } from '../ui/page-picker';
import { TextField } from '../ui/text-field';
import type { ReadyFile, ToolOptionsProps } from './types';

// Sayfa Çıkar ve Sayfa Sil'in ortak seçim formu. Tek doğru kaynak metindir ("1-5, 8, 11-");
// önizlemedeki tıklama metni günceller, metin de önizlemedeki seçimi. İkisi böylece hep aynıdır.

export interface PageSelectionOptions {
  pages: string;
}

type Parsed = { pages: number[]; error: null } | { pages: null; error: string };

export function parseSelection(text: string, files: readonly ReadyFile[]): Parsed {
  const pageCount = files[0]?.info.pageCount ?? 0;
  if (!text.trim()) return { pages: null, error: messages.options.picker.empty };
  try {
    return { pages: parsePageRange(text, pageCount), error: null };
  } catch (error) {
    return { pages: null, error: describeError(toWizardError(error), { pageCount }) };
  }
}

export interface PageSelectionTexts {
  label: string;
  placeholder: string;
  hint: (pageCount: number) => string;
  summary: (count: number, pageCount: number) => string;
}

const NONE: ReadonlySet<number> = new Set();

export function PageSelectionForm({
  options,
  onChange,
  files,
  issue,
  issueId,
  texts,
  tone,
}: ToolOptionsProps<PageSelectionOptions> & { texts: PageSelectionTexts; tone: PickerTone }) {
  const id = useId();
  const file = files[0];
  const pageCount = file?.info.pageCount ?? 0;
  const { pages } = parseSelection(options.pages, files);
  const touched = options.pages.trim().length > 0;
  return (
    <div className="space-y-4">
      <div className="max-w-md space-y-1">
        <TextField
          id={id}
          label={texts.label}
          hint={texts.hint(pageCount)}
          value={options.pages}
          placeholder={texts.placeholder}
          invalid={touched && issue !== null}
          describedBy={issueId}
          onChange={(value) => onChange({ pages: value })}
        />
        <p className="min-h-5 text-sm font-medium" aria-live="polite">
          {pages ? texts.summary(pages.length, pageCount) : ''}
        </p>
      </div>
      <PagePicker
        key={file?.id}
        file={file?.file}
        pageCount={pageCount}
        selected={pages ? new Set(pages) : NONE}
        tone={tone}
        onChange={(next) => onChange({ pages: formatPageRange(next) })}
      />
    </div>
  );
}
