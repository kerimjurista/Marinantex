'use client';

import { ImagePlus } from 'lucide-react';
import { useId } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useObjectUrl, useStampImage, type StampImage } from '../hooks/use-stamp-image';
import { messages } from '../messages';
import { errorBox, mutedText, warningBox } from './styles';

const t = messages.options.stampImage;

export function StampImageField({ label, image, onChange }: { label: string; image: StampImage | null; onChange: (image: StampImage | null) => void }) {
  const id = useId();
  const { choose, clear, checking, error } = useStampImage(onChange);
  const url = useObjectUrl(image?.file);
  return (
    <div className="space-y-2">
      <p id={`${id}-etiket`} className="text-sm font-medium">
        {label}
      </p>
      {image && url ? (
        <div className="flex items-center gap-3 rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] p-2" style={{ backgroundColor: '#fff' }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- tarayıcıdaki yerel dosya; sunucuya gitmez */}
          <img src={url} alt={t.alt} className="h-14 max-w-[9rem] object-contain" />
          <span className="min-w-0 break-all text-xs" style={{ color: '#334155' }}>{image.file.name}</span>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <label
          className={cn(
            'inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] px-4 text-sm font-semibold',
            'focus-within:ring-2 focus-within:ring-[var(--focus-ring,var(--primary))] focus-within:ring-offset-2',
          )}
        >
          <ImagePlus className="h-4 w-4" aria-hidden />
          <input
            type="file"
            className="sr-only"
            accept=".png,image/png"
            aria-describedby={`${id}-etiket ${id}-ipucu`}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void choose(file);
            }}
          />
          {image ? t.change : t.choose}
        </label>
        {image ? (
          <Button variant="ghost" onClick={clear}>
            {t.remove}
          </Button>
        ) : null}
      </div>
      <p id={`${id}-ipucu`} className={cn('text-xs', mutedText)}>
        {t.hint}
      </p>
      {checking ? (
        <p role="status" className={cn('text-sm', mutedText)}>
          {t.checking}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className={errorBox}>
          {error}
        </p>
      ) : null}
      {image && !image.transparent ? (
        <p role="status" className={warningBox}>
          {t.opaque}
        </p>
      ) : null}
    </div>
  );
}
