'use client';

import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { messages } from '../messages';
import { focusRing, mutedText } from './styles';

const t = messages.wizard.select.paste;

/** Dosyası olmayan kullanıcı metni doğrudan yazar ya da yapıştırır; kutudaki metin .txt dosyası gibi işlenir. */
export function PasteText({ onFiles }: { onFiles: (files: File[]) => void }) {
  const id = useId();
  const [text, setText] = useState('');
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="text-sm font-medium">
        {t.label}
      </label>
      <textarea
        id={id}
        rows={8}
        value={text}
        aria-describedby={`${id}-ipucu`}
        onChange={(event) => setText(event.target.value)}
        className={cn('w-full rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] bg-[var(--main-surface-3,var(--surface))] px-3 py-2 text-sm', focusRing)}
      />
      <p id={`${id}-ipucu`} className={cn('text-xs', mutedText)}>
        {t.hint}
      </p>
      <Button variant="outline" disabled={text.trim().length === 0} onClick={() => onFiles([new File([text], t.fileName, { type: 'text/plain' })])}>
        {t.use}
      </Button>
    </div>
  );
}
