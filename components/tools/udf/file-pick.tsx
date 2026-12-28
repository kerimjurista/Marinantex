'use client';

import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FileDrop } from '@/components/ui/file-drop';

/** Dosya seçme düğmesi; tarayıcının kendi dosya kutusu dile ve temaya uymaz. */
export function FilePick({ label, accept, disabled, onPick }: { label: string; accept: string; disabled?: boolean; onPick: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState('');
  const pick = (file: File | undefined) => {
    if (!file) return;
    setName(file.name);
    onPick(file);
  };
  return (
    <FileDrop disabled={disabled} onFiles={([file]) => pick(file)} className="space-y-1.5 text-sm">
      <p>{label}</p>
      <div className="flex min-w-0 items-center gap-3">
        <Button type="button" variant="outline" size="sm" disabled={disabled} className="shrink-0" onClick={() => input.current?.click()}>
          Dosya seç
        </Button>
        <span className="min-w-0 truncate text-[var(--secondary)]">{name || 'Dosya seçilmedi'}</span>
      </div>
      <input
        ref={input}
        type="file"
        aria-label={label}
        accept={accept}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          pick(file);
        }}
      />
    </FileDrop>
  );
}
