'use client';

import { useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { sizeChange } from '../hooks/size-change';
import type { WizardResult } from '../hooks/wizard-machine';
import { formatBytes, messages } from '../messages';
import { ResultActions } from './result-actions';
import { infoBox, mutedText, outlineLinkButton, primaryLinkButton, warningBox } from './styles';
import { TextResult } from './text-result';

const t = messages.wizard.result;
const pages = messages.wizard.badges.pages;

export function ResultStep({ result, sourceCaseId, onNew }: { result: WizardResult; sourceCaseId: string | null; onNew: () => void }) {
  // Kaydederken yeni işleme geçilirse kullanıcı sonucu göremez; o sırada kilitlenir. İndirme hep açıktır.
  const [busy, setBusy] = useState(false);
  const { original } = result;
  const change = original ? sizeChange(result.before.size, result.size) : null;
  const keepOriginal = change !== null && !change.smaller;
  return (
    <div className="space-y-5">
      <p className="font-medium">{t.ready}</p>
      {change?.smaller && change.percent ? <p className="text-lg font-semibold">{t.smaller(change.percent)}</p> : null}
      {keepOriginal ? (
        <div role="status" className={warningBox}>
          <p className="font-semibold">{t.notSmaller}</p>
          <p>{t.notSmallerDetail(change.percent)}</p>
        </div>
      ) : null}
      {result.notes.map((note) => (
        <p key={note} className={infoBox}>
          {note}
        </p>
      ))}
      {result.text !== null ? <TextResult text={result.text} /> : null}
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
        <dt className={mutedText}>{t.fileName}</dt>
        <dd className="break-all font-medium">{result.fileName}</dd>
        <dt className={mutedText}>{t.size}</dt>
        <dd>{formatBytes(result.size)}</dd>
        {result.pageCount !== null ? (
          <>
            <dt className={mutedText}>{t.pageCount}</dt>
            <dd>{result.pageCount}</dd>
          </>
        ) : null}
      </dl>

      {/* Genel stil (.lex-workspace table) telefonda 560px en az genişlik verir; bu küçük tablo sığar. */}
      <table className="w-full max-w-md text-left text-sm" style={{ minWidth: 0 }}>
        <caption className={cn('mb-2 text-left font-semibold')}>{t.comparison}</caption>
        <thead>
          <tr className={mutedText}>
            <th scope="col" className="py-1 pr-4 font-normal">
              <span className="sr-only">{t.comparison}</span>
            </th>
            <th scope="col" className="py-1 pr-4 font-normal">
              {t.before}
            </th>
            <th scope="col" className="py-1 font-normal">
              {t.after}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-[var(--main-border,var(--border))]">
            <th scope="row" className={cn('py-1 pr-4 font-normal', mutedText)}>
              {t.size}
            </th>
            <td className="py-1 pr-4">
              {formatBytes(result.before.size)} <span className={mutedText}>({t.inputSummary(result.before.files)})</span>
            </td>
            <td className="py-1">{formatBytes(result.size)}</td>
          </tr>
          <tr className="border-t border-[var(--main-border,var(--border))]">
            <th scope="row" className={cn('py-1 pr-4 font-normal', mutedText)}>
              {t.pageCount}
            </th>
            <td className="py-1 pr-4">{result.before.pageCount !== null ? pages(result.before.pageCount) : '—'}</td>
            <td className="py-1">{result.pageCount !== null ? pages(result.pageCount) : '—'}</td>
          </tr>
        </tbody>
      </table>

      <p className={cn('text-sm', mutedText)}>{t.original}</p>

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        {original && keepOriginal ? (
          <a href={original.url} download={original.fileName} className={primaryLinkButton}>
            <Download className="h-4 w-4" aria-hidden />
            {t.downloadOriginal}
          </a>
        ) : null}
        <a href={result.url} download={result.fileName} className={keepOriginal ? outlineLinkButton : primaryLinkButton}>
          <Download className="h-4 w-4" aria-hidden />
          {keepOriginal ? t.downloadAnyway : t.download}
        </a>
        <Button variant="outline" disabled={busy} onClick={onNew}>
          {t.newRun}
        </Button>
      </div>

      <ResultActions result={result} sourceCaseId={sourceCaseId} busy={busy} onBusy={setBusy} />
    </div>
  );
}
