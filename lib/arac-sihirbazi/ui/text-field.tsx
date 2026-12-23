import { cn } from '@/lib/utils';
import { focusRing, mutedText } from './styles';

export interface TextFieldProps {
  id: string;
  label: string;
  hint: string;
  value: string;
  placeholder?: string;
  inputMode?: 'numeric' | 'text';
  invalid?: boolean;
  disabled?: boolean;
  /** Kabuğun doğrulama mesajının id'si. */
  describedBy: string;
  onChange: (value: string) => void;
}

/** Araç seçeneklerinde kullanılan etiketli metin kutusu. */
export function TextField({ id, label, hint, value, placeholder, inputMode, invalid = false, disabled, describedBy, onChange }: TextFieldProps) {
  return (
    <>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        type="text"
        inputMode={inputMode}
        autoComplete="off"
        spellCheck={false}
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        aria-invalid={invalid}
        aria-describedby={`${id}-ipucu ${describedBy}`}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          'min-h-[44px] w-full rounded-[var(--radius-sm)] border bg-[var(--main-surface-3,var(--surface))] px-3 py-2 text-sm',
          invalid ? 'border-[var(--error)]' : 'border-[var(--main-border,var(--border))]',
          'disabled:cursor-not-allowed disabled:opacity-60',
          focusRing,
        )}
      />
      <p id={`${id}-ipucu`} className={cn('text-xs', mutedText)}>
        {hint}
      </p>
    </>
  );
}
