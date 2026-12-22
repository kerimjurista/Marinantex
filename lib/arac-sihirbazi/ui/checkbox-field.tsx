import { useId } from 'react';
import { cn } from '@/lib/utils';
import { mutedText } from './styles';

/** Araç seçeneklerinde kullanılan, açıklamalı onay kutusu. */
export function CheckboxField({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (checked: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex items-start gap-2">
      <input
        id={id}
        type="checkbox"
        className="mt-0.5 h-5 w-5 shrink-0"
        checked={checked}
        aria-describedby={hint ? `${id}-ipucu` : undefined}
        onChange={(event) => onChange(event.target.checked)}
      />
      <div>
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        {hint ? (
          <p id={`${id}-ipucu`} className={cn('text-xs', mutedText)}>
            {hint}
          </p>
        ) : null}
      </div>
    </div>
  );
}
