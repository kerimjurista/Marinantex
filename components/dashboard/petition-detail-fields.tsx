import { PETITION_DETAIL_FIELDS, type PetitionDetails } from '@/lib/dashboard/petition-details';
import { field, muted } from './action-menu';

/** Dilekçede kullanılan isteğe bağlı dosya bilgileri. `onChange` verilmezse değerler formdan okunur. */
export function PetitionDetailFields({ values, onChange, open }: {
  values: PetitionDetails;
  onChange?: (values: PetitionDetails) => void;
  open?: boolean;
}) {
  return (
    <details open={open} className="rounded-xl border border-[var(--border)] p-3 text-sm sm:col-span-2">
      <summary className="cursor-pointer font-medium">Dava bilgileri (isteğe bağlı)</summary>
      <p className={`mt-2 text-xs ${muted}`}>Boş bırakabilirsiniz. Yazdıklarınız, dilekçelerdeki “Dosyadan doldur” ile yerlerine geçer.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {PETITION_DETAIL_FIELDS.map(({ name, label, max, placeholder, wide }) => (
          <label key={name} className={wide ? 'sm:col-span-2' : undefined}>
            {label}
            <input
              name={name}
              maxLength={max}
              autoComplete="off"
              placeholder={placeholder}
              className={`${field} mt-1 block w-full`}
              {...(onChange ? { value: values[name], onChange: (event) => onChange({ ...values, [name]: event.target.value }) } : { defaultValue: values[name] })}
            />
          </label>
        ))}
      </div>
    </details>
  );
}
