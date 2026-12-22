import { useId } from 'react';
import { cn } from '@/lib/utils';
import { focusRing, mutedText } from './styles';

export interface RangeFieldProps {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Değerin okunur hali: "%30", "45°". */
  format: (value: number) => string;
  disabled?: boolean;
  onChange: (value: number) => void;
}

/** Etiketli kaydırıcı. Değer her zaman geçerli aralıkta kaldığı için ayrıca doğrulanmaz. */
export function RangeField({ label, hint, value, min, max, step = 1, format, disabled = false, onChange }: RangeFieldProps) {
  const id = useId();
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <label htmlFor={id} className="font-medium">
          {label}
        </label>
        <span className={cn('tabular-nums', mutedText)} aria-hidden>
          {format(value)}
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={format(value)}
        aria-describedby={hint ? `${id}-ipucu` : undefined}
        onChange={(event) => onChange(Number(event.target.value))}
        className={cn('h-11 w-full accent-[var(--primary)] disabled:opacity-60 sm:h-8', focusRing)}
      />
      {hint ? (
        <p id={`${id}-ipucu`} className={cn('text-xs', mutedText)}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
