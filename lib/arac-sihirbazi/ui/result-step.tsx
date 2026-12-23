'use client';

import { useState } from 'react';
import { ChevronDown, CircleCheck, Download } from 'lucide-react';
import { cn } from '@/lib/utils';
import { sizeChange } from '../hooks/size-change';
import type { WizardResult } from '../hooks/wizard-machine';
import { formatBytes, messages } from '../messages';
import { ResultActions } from './result-actions';
import { focusRing, infoBox, mutedText, outlineLinkButton, primaryLinkButton, warningBox } from './styles';
import { TextResult } from './text-result';

const t = messages.wizard.result;
const pages = messages.wizard.badges.pages;
const bigButton = '!min-h-[64px] !px-12 !text-lg max-sm:w-full';

export function ResultStep({ result, sourceCaseId, onNew }: { result: WizardResult; sourceCaseId: string | null; onNew: () => void }) {
  // Kaydederken yeni işleme geçilirse kullanıcı sonucu göremez; o sırada kilitlenir. İndirme hep açıktır.
  const [busy, setBusy] = useState(false);
  const { original } = result;
  const change = original ? sizeChange(result.before.size, result.size) : null;
  const keepOriginal = change !== null && !change.smaller;
  return (
    <div className="space-y-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <CircleCheck className="h-12 w-12 text-[var(--primary)]" aria-hidden />
        <div className="space-y-1">
          <p className="text-xl font-semibold">{t.ready}</p>
          <p className={cn('text-sm', mutedText)}>
            <span className="break-all">{result.fileName}</span>
            <span className="whitespace-nowrap"> · {formatBytes(result.size)}</span>
            {result.pageCount !== null ? <span className="whitespace-nowrap"> · {pages(result.pageCount)}</span> : null}
          </p>
          {change?.smaller && change.percent ? <p className="font-semibold">{t.smaller(change.percent)}</p> : null}
        </div>
        {keepOriginal ? (
          <div role="status" className={warningBox}>
            <p className="font-semibold">{t.notSmaller}</p>
            <p>{t.notSmallerDetail(change.percent)}</p>
          </div>
        ) : null}
        {original && keepOriginal ? (
          <a href={original.url} download={original.fileName} className={cn(primaryLinkButton, bigButton)}>
            <Download className="h-5 w-5" aria-hidden />
            {t.downloadOriginal}
          </a>
        ) : null}
        <a href={result.url} download={result.fileName} className={keepOriginal ? outlineLinkButton : cn(primaryLinkButton, bigButton)}>
          <Download className="h-5 w-5" aria-hidden />
          {keepOriginal ? t.downloadAnyway : t.download}
        </a>
      </div>

      {result.text !== null ? <TextResult text={result.text} /> : null}
      {result.notes.length > 0 ? (
        <ul className={cn(infoBox, 'space-y-1')}>
          {result.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}
      <ResultActions result={result} sourceCaseId={sourceCaseId} busy={busy} onBusy={setBusy} onNew={onNew} />

      <details className="group text-sm">
        <summary className={cn('mx-auto flex min-h-[44px] w-fit cursor-pointer items-center gap-1 underline-offset-2 hover:underline', mutedText, focusRing)}>
          {t.details}
          <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="mx-auto max-w-md space-y-3 pt-2">
          {/* Genel stil (.lex-workspace table) telefonda 560px en az genişlik verir; bu küçük tablo sığar. */}
          <table className="w-full max-w-md text-left text-sm" style={{ minWidth: 0 }}>
            <caption className="sr-only">{t.comparison}</caption>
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
          <p className={mutedText}>{t.original}</p>
        </div>
      </details>
    </div>
  );
}
