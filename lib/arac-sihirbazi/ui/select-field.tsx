import { useId } from 'react';
import { cn } from '@/lib/utils';
import { focusRing, mutedText } from './styles';

export interface SelectFieldProps<V extends string | number> {
  label: string;
  hint?: string;
  value: V;
  options: readonly { value: V; label: string }[];
  disabled?: boolean;
  onChange: (value: V) => void;
}

/** Araç seçeneklerinde kullanılan etiketli açılır liste. */
export function SelectField<V extends string | number>({ label, hint, value, options, disabled = false, onChange }: SelectFieldProps<V>) {
  const id = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        aria-describedby={hint ? `${id}-ipucu` : undefined}
        onChange={(event) => {
          const next = options.find((option) => String(option.value) === event.target.value);
          if (next) onChange(next.value);
        }}
        className={cn(
          'min-h-[44px] w-full rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] bg-[var(--main-surface-3,var(--surface))] px-3 text-sm disabled:opacity-60',
          focusRing,
        )}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {hint ? (
        <p id={`${id}-ipucu`} className={cn('text-xs', mutedText)}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
