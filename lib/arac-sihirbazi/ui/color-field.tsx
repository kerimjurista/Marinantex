import { useId } from 'react';
import { focusRing } from './styles';

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="flex items-center gap-3">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <input
        id={id}
        type="color"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`h-11 w-16 cursor-pointer rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] bg-transparent p-1 ${focusRing}`}
      />
    </div>
  );
}
