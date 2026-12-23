'use client';

import { useId, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import type { ReadyFile } from '../tools/types';
import { PageThumbnails } from './page-thumbnails';
import { actionBar, choiceInput, focusRing, infoBox, mutedText, warningBox } from './styles';

const t = messages.wizard.configure;

export interface ConfigureStepProps {
  definition: ToolDefinition;
  files: readonly ReadyFile[];
  /** Dosya tutamaçları (önizleme için), id -> File. */
  handles: ReadonlyMap<string, File>;
  options: ReactNode;
  issue: string | null;
  issueId: string;
  signed: boolean;
  consent: boolean;
  cancelled: boolean;
  highlight: ReadonlySet<number> | null;
  /** Araç kendi önizlemesini çiziyor; kabuğunki gösterilmez. */
  ownPreview?: boolean;
  onConsent: (value: boolean) => void;
  onBack: () => void;
  onStart: () => void;
}

export function ConfigureStep({
  definition,
  files,
  handles,
  options,
  issue,
  issueId,
  signed,
  consent,
  cancelled,
  highlight,
  ownPreview = false,
  onConsent,
  onBack,
  onStart,
}: ConfigureStepProps) {
  const consentId = useId();
  const selectId = useId();
  const [previewId, setPreviewId] = useState(files[0]?.id ?? '');
  const previewFile = files.find((file) => file.id === previewId) ?? files[0];
  const previewHandle = previewFile ? handles.get(previewFile.id) : undefined;
  const blocked = issue !== null || (signed && !consent);
  const reason = issue ?? (signed && !consent ? t.needConsent : null);

  const pageOps = definition.warnings.includes('pageOps') ? <p className={cn('text-xs', mutedText)}>{messages.wizard.warnings.pageOps}</p> : null;
  const actions = (
    <>
      <Button onClick={onStart} disabled={blocked} aria-describedby={reason ? issueId : undefined} className="!min-h-[52px] !px-8 !text-base">
        {t.start}
      </Button>
      <Button variant="outline" onClick={onBack}>
        {t.backToFiles}
      </Button>
      {reason ? (
        <p id={issueId} className={cn('text-sm max-sm:order-first', mutedText)}>
          {reason}
        </p>
      ) : null}
    </>
  );

  return (
    <div className="space-y-5">
      {cancelled ? (
        <p role="status" className={infoBox}>
          {t.cancelled}
        </p>
      ) : null}
      {signed ? (
        <div className={cn(warningBox, 'space-y-2')}>
          <p>{messages.wizard.warnings.signed}</p>
          <label htmlFor={consentId} className="flex items-start gap-2 font-medium">
            <input
              id={consentId}
              type="checkbox"
              className={cn(choiceInput, 'mt-0.5')}
              checked={consent}
              onChange={(event) => onConsent(event.target.checked)}
            />
            <span>{messages.wizard.warnings.signedConsent}</span>
          </label>
        </div>
      ) : null}

      {ownPreview ? (
        <>
          <div className="space-y-3">{options}</div>
          {pageOps}
          <div className={actionBar}>{actions}</div>
        </>
      ) : (
        // Geniş ekranda önizleme solda, ayarlar ve düğme sağdadır; telefonda ayarlar önce gelir.
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="space-y-4 lg:sticky lg:top-20 lg:order-2 lg:self-start">
            <div className="space-y-3">{options}</div>
            {pageOps}
            <div className="flex flex-col gap-2">{actions}</div>
          </div>
          <section aria-labelledby={`${selectId}-baslik`} className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
              <h3 id={`${selectId}-baslik`} className="text-sm font-semibold">
                {t.previewHeading}
              </h3>
              {files.length > 1 ? (
                <label className="flex flex-col gap-1 text-sm sm:flex-row sm:items-center sm:gap-2">
                  <span className={mutedText}>{t.previewFile}</span>
                  <select
                    id={selectId}
                    value={previewFile?.id}
                    onChange={(event) => setPreviewId(event.target.value)}
                    className={cn(
                      'min-h-[44px] max-w-full rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] bg-[var(--main-surface-3,var(--surface))] px-3 text-sm sm:max-w-xs',
                      focusRing,
                    )}
                  >
                    {files.map((file, index) => (
                      <option key={file.id} value={file.id}>
                        {index + 1}. {file.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>
            {previewFile && previewHandle ? (
              <PageThumbnails
                key={previewFile.id}
                file={previewHandle}
                pageSizes={previewFile.info.pageSizes}
                highlight={previewFile.id === files[0]?.id ? highlight : null}
              />
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}
