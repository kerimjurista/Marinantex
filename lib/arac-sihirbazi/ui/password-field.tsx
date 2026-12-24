'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { CheckboxField } from './checkbox-field';
import { focusRing, mutedText } from './styles';

export interface PasswordFieldProps {
  label: string;
  hint?: string;
  /** Verilmezse "parolayı göster" kutusu çıkmaz. */
  showLabel?: string;
  describedBy: string;
  onInput: (value: string) => void;
}

/**
 * Parola kutusu. Denetimsizdir (uncontrolled): değer React durumuna hiç girmez, yalnızca onInput ile
 * verilir ve ekrandan kalkınca kutudan silinir.
 */
export function PasswordField({ label, hint, showLabel, describedBy, onInput }: PasswordFieldProps) {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const input = ref.current;
    return () => {
      if (input) input.value = '';
    };
  }, []);
  return (
    <div className="max-w-md space-y-2">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        ref={ref}
        id={id}
        type={visible ? 'text' : 'password'}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        data-1p-ignore
        data-lpignore="true"
        aria-describedby={hint ? `${id}-ipucu ${describedBy}` : describedBy}
        onInput={(event) => onInput(event.currentTarget.value)}
        className={cn(
          'min-h-[44px] w-full rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] bg-[var(--main-surface-3,var(--surface))] px-3 py-2 text-sm',
          focusRing,
        )}
      />
      {hint ? (
        <p id={`${id}-ipucu`} className={cn('text-xs', mutedText)}>
          {hint}
        </p>
      ) : null}
      {showLabel ? <CheckboxField label={showLabel} checked={visible} onChange={setVisible} /> : null}
    </div>
  );
}
