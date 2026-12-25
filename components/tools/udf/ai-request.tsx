'use client';

import { useEffect, useState } from 'react';
import type { AiAction } from '@/lib/udf/ai-edit';

const consentKey = (owner: string) => `lexlieu:udf-ai-consent:${owner}`;

export function hasConsent(owner: string): boolean {
  try {
    return window.localStorage.getItem(consentKey(owner)) === '1';
  } catch {
    return false;
  }
}

export function giveConsent(owner: string) {
  try {
    window.localStorage.setItem(consentKey(owner), '1');
  } catch {
    // Kaydedilemezse bir sonraki sefer yeniden sorulur.
  }
}

export function ConsentText() {
  return (
    <>
      <p>
        Aşağıdaki metin dış yapay zekâ hizmetinde (Cloudflare Workers AI) işlenir. Cloudflare, bu metni model eğitiminde kullanmadığını ve işlem bitince saklamadığını belirtiyor. <strong>Metin yine de yurt dışındaki sunuculara gidebilir.</strong>
      </p>
      <p>
        Ad soyad, kimlik, telefon, IBAN ve dosya numaraları etiketle gizlenir, asılları bu tarayıcıda kalır. Tek başına yazılmış adlar ve olayın ayrıntıları gizlenmez. Göndermeden önce okuyun.
      </p>
    </>
  );
}

/** Güvenlik kutusu isteniyor mu; öğrenilene kadar `null`. */
export function useChallenge(): boolean | null {
  const [required, setRequired] = useState<boolean | null>(null);
  useEffect(() => {
    let open = true;
    fetch('/api/noblerai/challenge', { cache: 'no-store' })
      .then((response) => response.json())
      .then((data: { required?: boolean }) => data.required === true)
      .catch(() => false)
      .then((value) => {
        if (open) setRequired(value);
      });
    return () => {
      open = false;
    };
  }, []);
  return required;
}

type Request = { action: AiAction; text: string; around?: string; request?: string };
/** Seçili metni gönderir. Durdurulursa `AbortError` fırlatır; öteki hataların iletisi kullanıcıya gösterilebilir. */
export async function requestEdit({ action, text, around = '', request = '' }: Request, token: string, signal: AbortSignal): Promise<{ answer: string; left: number | null }> {
  const response = await fetch('/api/hukuk-ai/edit', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { 'x-turnstile-token': token } : {}) },
    body: JSON.stringify({ action, text, around, request }),
    signal,
  });
  const payload = (await response.json().catch(() => null)) as { answer?: string; left?: number; error?: string } | null;
  if (!response.ok || !payload?.answer) throw new Error(payload?.error ?? 'Yanıt alınamadı. Tekrar deneyin.');
  return { answer: payload.answer, left: payload.left ?? null };
}

export const failureText = (cause: unknown) =>
  cause instanceof TypeError ? 'Bağlantı kurulamadı. İnternetinizi kontrol edip tekrar deneyin.' : cause instanceof Error ? cause.message : 'Yanıt alınamadı.';
