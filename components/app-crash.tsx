'use client';

import { useEffect, useRef } from 'react';
import { isStaleCode, mayReload } from '@/lib/app-crash';

/** Çöken sayfanın yerine geçer. Hatanın metni gösterilmez; içinde dosya bilgisi olabilir. */
export function AppCrash({ error, retry, home = '/dashboard' }: { error: Error & { digest?: string }; retry: () => void; home?: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const stale = isStaleCode(error);
  useEffect(() => {
    heading.current?.focus();
    if (!stale) return;
    try {
      if (mayReload(window.sessionStorage, Date.now())) window.location.reload();
    } catch {
      // Tarayıcı kaydı kapalıysa kullanıcı düğmeyle yeniler.
    }
  }, [stale]);
  return (
    <section aria-labelledby="hata-baslik" className="mx-auto max-w-xl px-6 py-24">
      <p className="text-sm">Lexlieu</p>
      <h1 id="hata-baslik" ref={heading} tabIndex={-1} className="my-4 font-serif text-3xl focus:outline-none">
        {stale ? 'Yeni sürüm yayınlandı' : 'Bu sayfa açılamadı'}
      </h1>
      <p role="alert">
        {stale
          ? 'Devam etmek için sayfayı yenileyin.'
          : 'Beklenmeyen bir hata oldu. Daha önce kaydettiğiniz bilgiler durur. Yeniden deneyin; sorun sürerse “Hata bildir” ile yazın.'}
      </p>
      {error.digest && <p className="mt-2 text-sm">Hata kodu: {error.digest}</p>}
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" onClick={stale ? () => window.location.reload() : retry} className="min-h-11 rounded-lg bg-[#1a4447] px-5 font-semibold text-white">
          {stale ? 'Sayfayı yenile' : 'Yeniden dene'}
        </button>
        {/* Uygulamanın durumu bozulmuş olabilir; bağlantı sayfayı baştan yükler. */}
        <a href={home} className="inline-flex min-h-11 items-center rounded-lg border border-current px-5 font-semibold">
          {home === '/' ? 'Ana sayfa' : 'Genel bakış'}
        </a>
      </div>
    </section>
  );
}
