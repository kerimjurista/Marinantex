'use client';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { messages } from '../messages';
import { mutedText } from './styles';

const t = messages.wizard.process;

export function ProcessStep({ progress, onCancel }: { progress: number; onCancel: () => void }) {
  const value = Math.max(0, Math.min(100, Math.round(progress)));
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-sm">
        <span id="arac-ilerleme-etiket" className="font-medium">
          {t.progressLabel}
        </span>
        <span aria-hidden className="tabular-nums">
          {t.percent(value)}
        </span>
      </div>
      <div
        role="progressbar"
        aria-labelledby="arac-ilerleme-etiket"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        aria-valuetext={t.percent(value)}
        className="h-3 w-full overflow-hidden rounded-full bg-[color-mix(in_srgb,var(--primary)_15%,var(--surface))]"
      >
        <div className="h-full rounded-full bg-[var(--primary)] transition-[width] duration-200" style={{ width: `${value}%` }} />
      </div>
      <p className={cn('text-sm', mutedText)}>{t.keepOpen}</p>
      <Button variant="outline" onClick={onCancel}>
        {t.cancel}
      </Button>
    </div>
  );
}
