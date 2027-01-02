'use client';

import Link from 'next/link';
import type { Route } from 'next';
import { fieldValue, SHARED_FIELDS, type SharedField } from '@/lib/social/members';
import { usePersonalization } from './provider';

/** Kişi, LexWoow profilinde hangi bilgilerinin görüneceğini tek tek seçer. Başlangıçta hepsi kapalıdır. */
export function SharedFields() {
  const { account, settings, save } = usePersonalization();
  if (!account) return null;
  const toggle = (field: SharedField, on: boolean) =>
    save({ shared: on ? [...settings.shared, field] : settings.shared.filter((item) => item !== field) });

  return (
    <fieldset className="min-w-0 rounded-xl border border-[var(--border)] p-4">
      <legend className="px-1 text-sm font-semibold">LexWoow profilimde göster</legend>
      <p className="mb-3 text-xs text-[var(--secondary)]">
        İşaretlediğiniz bilgileri Lexlieu kullanan bütün avukatlar görür. İşareti kaldırınca hemen gizlenir.
      </p>
      <div className="grid gap-x-4 sm:grid-cols-2">
        {(Object.keys(SHARED_FIELDS) as SharedField[]).map((field) => {
          const value = fieldValue(field, settings, account.email);
          return (
            <label key={field} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 shrink-0 accent-[var(--primary)]"
                checked={settings.shared.includes(field)}
                onChange={(event) => toggle(field, event.target.checked)}
              />
              <span className="min-w-0">
                {SHARED_FIELDS[field]}
                <span className="block truncate text-xs text-[var(--secondary)]">{value || 'Henüz yazılmadı'}</span>
              </span>
            </label>
          );
        })}
      </div>
      <Link
        href={`/profile/${account.id}` as Route}
        className="mt-2 inline-block text-sm font-semibold text-[var(--primary)] underline"
      >
        Profilim nasıl görünüyor?
      </Link>
    </fieldset>
  );
}
