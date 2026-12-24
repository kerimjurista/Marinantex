'use client';

import { useActionState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import type { Route } from 'next';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import type { ActionResult } from '@/types';
import { completeOnboardingAction } from '@/app/(auth)/actions';

interface OnboardingFormProps {
  nextPath?: string;
  lockedRole?: 'lawyer' | 'assistant' | 'client';
  fullName?: string;
}

const initialState: ActionResult<{ redirectTo: string }> = {
  success: false,
};

function getRoleLabel(role: 'lawyer' | 'assistant' | 'client'): string {
  if (role === 'lawyer') return 'Avukat';
  if (role === 'assistant') return 'Asistan';
  return 'Müvekkil';
}

export function OnboardingForm({ nextPath, lockedRole, fullName }: OnboardingFormProps) {
  const router = useRouter();
  const [state, formAction, isPending] = useActionState(completeOnboardingAction, initialState);

  useEffect(() => {
    if (state.success && state.data?.redirectTo) {
      router.push(state.data.redirectTo as Route);
      router.refresh();
    }
  }, [router, state]);

  return (
    <form action={formAction} className="space-y-3">
      <Input aria-label="Ad Soyad" name="fullName" placeholder="Ad Soyad" defaultValue={fullName} required minLength={2} maxLength={120} />
      <Input aria-label="Telefon"
        name="phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="Telefon (örn: +90 5XX XXX XX XX)"
        pattern={String.raw`^[+0-9()\-\s]+$`}
        required
        minLength={10}
        maxLength={40}
      />
      {lockedRole ? (
        <div className="space-y-2">
          <input type="hidden" name="role" value={lockedRole} />
          <div className="inline-flex items-center rounded-full border border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-surface-3,var(--surface)),transparent_4%)] px-3 py-1 text-xs font-semibold text-[var(--main-text,var(--text))]">
            Rol: {getRoleLabel(lockedRole)}
          </div>
        </div>
      ) : (
        <select aria-label="Rol"
          name="role"
          className="h-10 w-full rounded-md border border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-surface-3,var(--surface)),transparent_4%)] px-3 text-sm"
          required
        >
          <option value="">Rol seçin</option>
          <option value="client">Müvekkil</option>
          <option value="assistant">Asistan</option>
          <option value="lawyer">Avukat</option>
        </select>
      )}
      <input type="hidden" name="nextPath" value={nextPath ?? ''} />

      {state.error ? <p role="alert" className="field-error text-sm">{state.error}</p> : null}

      <Button type="submit" className="auth-cta w-full" disabled={isPending}>
        {isPending ? 'Kaydediliyor...' : 'Devam Et'}
      </Button>
      <p className="text-xs text-slate-500">
        Bu bilgiler profil kaydınızı oluşturmak için gereklidir. Telefon bilgisini daha sonra profil ayarlarından güncelleyebilirsiniz.
      </p>
    </form>
  );
}
