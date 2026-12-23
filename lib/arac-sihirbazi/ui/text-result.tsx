'use client';

import { useId, useState } from 'react';
import { Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { messages } from '../messages';
import { errorBox, focusRing, mutedText } from './styles';

const t = messages.wizard.result;
/** Yüzlerce sayfalık metni tek kutuda çizmek tarayıcıyı kilitler; ekranda yalnızca başı gösterilir. */
const PREVIEW_LENGTH = 20_000;

/** Çıkarılan metnin önizlemesi ve panoya kopyalama. */
export function TextResult({ text }: { text: string }) {
  const id = useId();
  const [copy, setCopy] = useState<'idle' | 'done' | 'failed'>('idle');
  const cut = text.length > PREVIEW_LENGTH;
  return (
    <section className="space-y-2">
      <label htmlFor={id} className="text-sm font-semibold">
        {t.text}
      </label>
      <textarea
        id={id}
        readOnly
        rows={10}
        value={cut ? text.slice(0, PREVIEW_LENGTH) : text}
        className={cn(
          'w-full rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] bg-[var(--main-surface-3,var(--surface))] p-3 text-sm',
          focusRing,
        )}
      />
      {cut ? <p className={cn('text-xs', mutedText)}>{t.textCut(PREVIEW_LENGTH)}</p> : null}
      <Button
        variant="outline"
        onClick={() => {
          setCopy('idle');
          // clipboard, güvenli olmayan bağlantıda (http) tanımsızdır; o da "kopyalanamadı" sayılır.
          Promise.resolve()
            .then(() => navigator.clipboard.writeText(text))
            .then(
              () => setCopy('done'),
              () => setCopy('failed'),
            );
        }}
      >
        <Copy className="mr-2 h-4 w-4" aria-hidden />
        {t.copy}
      </Button>
      <p role="status" className="min-h-5 text-sm">
        {copy === 'done' ? t.copied : ''}
      </p>
      {copy === 'failed' ? (
        <p role="alert" className={errorBox}>
          {t.copyFailed}
        </p>
      ) : null}
    </section>
  );
}
