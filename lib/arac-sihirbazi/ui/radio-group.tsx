import { useId } from 'react';
import { cn } from '@/lib/utils';
import { choiceInput } from './styles';

export interface RadioGroupProps<V extends string> {
  legend: string;
  value: V;
  options: readonly { value: V; label: string }[];
  /** 3: konum ızgarası (üç sütun); aksi halde alt alta. */
  columns?: 1 | 3;
  onChange: (value: V) => void;
}

export function RadioGroup<V extends string>({ legend, value, options, columns = 1, onChange }: RadioGroupProps<V>) {
  const name = useId();
  return (
    <fieldset className="min-w-0 space-y-1">
      <legend className="text-sm font-medium">{legend}</legend>
      <div className={cn(columns === 3 && 'grid grid-cols-3 gap-1.5')}>
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              'flex min-h-[44px] cursor-pointer items-center gap-2 text-sm',
              columns === 3 && 'rounded-[var(--radius-sm)] border px-2',
              columns === 3 && (option.value === value ? 'border-[var(--primary)]' : 'border-[var(--main-border,var(--border))]'),
            )}
          >
            <input type="radio" name={name} className={choiceInput} checked={option.value === value} onChange={() => onChange(option.value)} />
            <span className="min-w-0">{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** { a: 'A' } sözlüğünü, verilen sırayla seçenek listesine çevirir. */
export function toOptions<V extends string | number>(values: readonly V[], labels: { readonly [K in V]: string }): { value: V; label: string }[] {
  return values.map((value) => ({ value, label: labels[value] }));
}
