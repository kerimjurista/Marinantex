'use client';

import { useCallback, useEffect, useId, useState } from 'react';

type Problems = Record<string, string | false | null | undefined>;

// Hata mesajını alanına bağlar ve gönderimde odağı ilk hatalı alana taşır.
export function useFieldErrors() {
  const scope = useId();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [first, setFirst] = useState<{ name: string } | null>(null);

  useEffect(() => {
    if (first) document.querySelector<HTMLElement>(`[data-error-field="${scope}${first.name}"]`)?.focus();
  }, [first, scope]);

  /** Alanları ekrandaki sırasıyla verin. Hata varsa true döner. */
  const check = useCallback((problems: Problems = {}) => {
    const found = Object.entries(problems).filter((entry): entry is [string, string] => Boolean(entry[1]));
    setErrors(Object.fromEntries(found));
    setFirst(found.length ? { name: found[0][0] } : null);
    return found.length > 0;
  }, []);

  const field = (name: string) => ({
    'data-error-field': scope + name,
    'aria-invalid': errors[name] ? true : undefined,
    'aria-describedby': errors[name] ? scope + name + '-hata' : undefined,
    // Alan düzeltilmeye başlanınca eski hata ekranda kalmaz.
    onInput: () => {
      if (errors[name]) setErrors((all) => Object.fromEntries(Object.entries(all).filter(([key]) => key !== name)));
    },
  });

  const message = (name: string) =>
    errors[name] ? (
      <p id={scope + name + '-hata'} role="alert" className="field-error mt-1 text-sm font-medium normal-case tracking-normal">
        {errors[name]}
      </p>
    ) : null;

  return { check, field, message };
}
