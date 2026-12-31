'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';

const sitekey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
type Widget = {
  render: (host: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};
let loading: Promise<Widget> | undefined;
function loadWidget() {
  const api = () => (window as Window & { turnstile?: Widget }).turnstile;
  const existing = api();
  if (existing) return Promise.resolve(existing);
  return (loading ??= new Promise<Widget>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      reject(new Error('Turnstile unavailable'));
    };
    const timer = setTimeout(fail, 15000);
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    script.async = true;
    script.onerror = fail;
    script.onload = () => {
      clearTimeout(timer);
      const widget = api();
      if (widget) resolve(widget);
      else fail();
    };
    document.head.appendChild(script);
  }).catch((error) => {
    loading = undefined;
    throw error;
  }));
}

export function BotCheck({
  action,
  onToken,
  cycle,
}: {
  action: string;
  onToken: (token: string) => void;
  cycle: unknown;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [attempt, retry] = useState(0);
  const [failed, setFailed] = useState(false);
  const visible = action === 'signup';
  useEffect(() => {
    const target = host.current;
    if (!sitekey || !target) return;
    let alive = true;
    let remove: (() => void) | undefined;
    onToken('');
    setFailed(false);
    function fail() {
      if (alive) {
        onToken('');
        setFailed(true);
      }
      return true;
    }
    loadWidget()
      .then((api) => {
        if (!alive) return;
        const id = api.render(target, {
          sitekey,
          action,
          appearance: visible ? 'always' : 'interaction-only',
          size: target.clientWidth > 0 && target.clientWidth < 300 ? 'compact' : 'flexible',
          language: 'tr',
          // Kutu cihazın değil uygulamanın temasını izler.
          theme: document.documentElement.dataset.theme === 'dark-mode' ? 'dark' : 'light',
          callback: (value: string) => {
            if (alive) {
              setFailed(false);
              onToken(value);
            }
          },
          'expired-callback': () => {
            if (alive) onToken('');
          },
          'error-callback': fail,
          // Kutu bir süre işaretlenmezse Cloudflare onu kendisi yeniler; bu bir yükleme hatası değildir.
          'timeout-callback': () => {
            if (alive) onToken('');
          },
        });
        remove = () => api.remove(id);
      })
      .catch(fail);
    return () => {
      alive = false;
      remove?.();
    };
  }, [action, onToken, cycle, attempt, visible]);
  if (!sitekey) return null;
  return (
    <>
      <div ref={host} className={visible ? 'min-h-[65px] w-full' : undefined} />
      {failed && (
        <small role="alert" className="block text-sm">
          Doğrulama yüklenemedi.{' '}
          <button type="button" className="font-semibold underline" onClick={() => retry((n) => n + 1)}>
            Tekrar dene
          </button>
        </small>
      )}
    </>
  );
}
export const needsCheck = Boolean(sitekey);

/**
 * Güvenlik kontrolü bitmeden basılan düğme sessiz kalmaz: istek bekletilir, kontrol bitince aynı form gönderilir.
 * Kontrolün kendisi sunucuda yapılmaya devam eder.
 */
export function useBotGate() {
  const form = useRef<HTMLFormElement>(null);
  const [proof, setProof] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    if (proof) {
      setWaiting(false);
      form.current?.requestSubmit();
      return;
    }
    const timer = setTimeout(() => setLate(true), 15000);
    return () => {
      clearTimeout(timer);
      setLate(false);
    };
  }, [waiting, proof]);
  return {
    form,
    proof,
    setProof,
    waiting,
    /** Kontrol bitmediyse gönderimi durdurur ve bekletir. */
    hold(event: FormEvent) {
      if (!needsCheck || proof) return false;
      event.preventDefault();
      setWaiting(true);
      return true;
    },
    /** Bekleyen form değiştirilirse kendiliğinden gönderilmez. */
    cancel: () => setWaiting(false),
    message: late ? (
      <p role="alert" className="field-error text-sm">
        Güvenlik kontrolü tamamlanamadı. Sayfayı yenileyin veya Google ile devam edin.
      </p>
    ) : null,
  };
}
