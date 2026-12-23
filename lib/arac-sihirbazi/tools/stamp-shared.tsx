'use client';

import { useId, type ReactNode } from 'react';
import { findUnsupportedCharacters } from '../engine/charset';
import { visibleSize, type Size } from '../engine/geometry';
import { cleanStampText } from '../engine/stamp-layout';
import { messages } from '../messages';
import { RadioGroup } from '../ui/radio-group';
import { TextField } from '../ui/text-field';
import { parseSelection } from './page-selection';
import type { ReadyFile } from './types';

// İşaretleme araçlarının (filigran, sayfa numarası, metin, imza) ortak parçaları.

const t = messages.options.stamp;

/** Metin basılamıyorsa nedeni; basılabiliyorsa null. */
export function textIssue(text: string): string | null {
  const clean = cleanStampText(text);
  if (clean.trim().length === 0) return t.emptyText;
  const missing = findUnsupportedCharacters(clean);
  return missing.length > 0 ? t.unsupported(missing.slice(0, 8).join(' ')) : null;
}

/** Sayfanın ekranda görünen boyutu (punto). */
export function pageSizeOf(file: ReadyFile | undefined, page: number): Size {
  const size = file?.info.pageSizes[page - 1];
  return size ? visibleSize(size) : { width: 595.28, height: 841.89 };
}

export interface PageScope {
  scope: 'tum' | 'aralik';
  pages: string;
}

/** null: tüm sayfalar. Aralık hatalıysa error dolu döner. */
export function scopePages(scope: PageScope, files: readonly ReadyFile[]): { pages: number[] | null; error: string | null } {
  if (scope.scope === 'tum') return { pages: null, error: null };
  return parseSelection(scope.pages, files);
}

export function PageScopeField({ value, onChange, files, issueId }: { value: PageScope; onChange: (value: PageScope) => void; files: readonly ReadyFile[]; issueId: string }) {
  const id = useId();
  const { error } = scopePages(value, files);
  return (
    <div className="space-y-2">
      <RadioGroup
        legend={t.scope}
        value={value.scope}
        options={[
          { value: 'tum', label: t.scopeAll },
          { value: 'aralik', label: t.scopeRange },
        ]}
        onChange={(scope) => onChange({ ...value, scope })}
      />
      {value.scope === 'aralik' ? (
        <div className="space-y-1">
          <TextField
            id={id}
            label={t.range}
            hint={t.rangeHint(files[0]?.info.pageCount ?? 0)}
            placeholder={t.rangePlaceholder}
            value={value.pages}
            invalid={error !== null && value.pages.trim().length > 0}
            describedBy={issueId}
            onChange={(pages) => onChange({ ...value, pages })}
          />
        </div>
      ) : null}
    </div>
  );
}

/** Ayarlar solda, önizleme sağda; dar ekranda alt alta. */
export function StampLayout({ controls, preview }: { controls: ReactNode; preview: ReactNode }) {
  return (
    <div data-stamp-layout className="grid gap-6 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-4">{controls}</div>
      {/* Uzun ayar listesinde aşağı inerken önizleme görünür kalır. */}
      <div className="min-w-0 space-y-2 lg:sticky lg:top-20 lg:self-start">{preview}</div>
    </div>
  );
}
