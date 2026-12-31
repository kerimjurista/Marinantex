'use client';
import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { BetaNotice } from '@/components/beta-notice';
import { choice, decide } from '@/lib/browser-preferences';
/** Giriş ve üyelik ekranında yalnız gerekli üç bağlantı durur; kalanı ana sayfada ve /bilgi sayfasındadır. */
function AuthPrivacyLinks() {
  return (
    <nav aria-label="Hukuki bilgiler" className="auth-legal">
      <BetaNotice className="w-full text-center" />
      <a href="/bilgi#kvkk">KVKK Aydınlatma Metni</a>
      <a href="/bilgi#gizlilik">Gizlilik Politikası</a>
      <button type="button" onClick={() => window.dispatchEvent(new Event('lexlieu-settings'))}>
        Çerez Tercihleri
      </button>
    </nav>
  );
}
export function PrivacyLinks() {
  return (
    <nav
      aria-label="Hukuki bilgiler"
      className="flex flex-wrap justify-center gap-x-5 gap-y-3 py-5 text-sm underline underline-offset-4"
    >
      <a href="/bilgi#kvkk">KVKK Aydınlatma Metni</a>
      <a href="/bilgi#cerez">Çerez Aydınlatma Metni</a>
      <a href="/bilgi#gizlilik">Gizlilik Politikası</a>
      <button type="button" onClick={() => window.dispatchEvent(new Event('lexlieu-settings'))}>
        Çerez Tercihleri
      </button>
      <a href="/bilgi#basvuru">İlgili Kişi Başvurusu</a>
      <a href="/bilgi#misafir">Misafir erişimi</a>
    </nav>
  );
}
export function PrivacyControls() {
  const path = usePathname() ?? '';
  const [open, setOpen] = useState(false),
    [manage, setManage] = useState(false),
    [allow, setAllow] = useState(false),
    [failed, setFailed] = useState(false);
  useEffect(() => {
    const show = () => {
      setAllow(choice() === true);
      setManage(true);
      setOpen(true);
    };
    const sync = () => {
      setAllow(choice() === true);
      setOpen(choice() === null);
    };
    sync();
    window.addEventListener('storage', sync);
    window.addEventListener('lexlieu-settings', show);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('lexlieu-settings', show);
    };
  }, []);
  function save(value: boolean) {
    try {
      decide(value);
      setOpen(false);
      setManage(false);
    } catch {
      setFailed(true);
    }
  }
  return (
    <>
      {['/login', '/signup'].includes(path) && <AuthPrivacyLinks />}
      {path === '/dashboard/settings' && <PrivacyLinks />}
      {open && (
        <section
          aria-label="Çerez tercihleri"
          className="cookie-note fixed bottom-4 left-4 z-[90] flex max-h-[80dvh] w-[min(32rem,calc(100vw-2rem))] flex-col rounded-2xl border border-slate-300 bg-white p-4 text-sm leading-5 text-slate-800 shadow-xl sm:p-5 sm:leading-6"
        >
          {/* Büyük yazıda metin kayar, düğmeler hep görünür. */}
          <div className="min-h-0 overflow-auto">
            <h2 className="text-lg font-semibold">Bu cihazdaki tercihleriniz</h2>
            <p>
              Oturum ve talep ettiğiniz işlemler için gerekli kayıtları kullanıyoruz. İzninizle asistan
              kişiselleştirmesini, komut geçmişini ve haber tercihlerini bu tarayıcıda saklarız.{' '}
              <a href="/bilgi#cerez" target="_blank" rel="noopener noreferrer" className="underline">
                Çerez Aydınlatma Metni ↗︎
              </a>
            </p>
            {manage && (
              <div className="my-3">
                <p>Gerekli kayıtlar · Her zaman etkin</p>
                <label>
                  <input type="checkbox" checked={allow} onChange={(e) => setAllow(e.target.checked)} /> İşlevsel
                  kayıtların bu cihazda saklanmasına izin veriyorum.
                </label>
                <p>İzni kaldırmak yerel isteğe bağlı kayıtları siler. Hesap verileri ve oturum etkilenmez.</p>
              </div>
            )}
          </div>
          <div className="mt-3 grid shrink-0 grid-cols-[repeat(auto-fit,minmax(min(100%,5.5rem),1fr))] gap-2 sm:mt-4 [&_button]:rounded-lg [&_button]:border [&_button]:border-slate-400 [&_button]:p-2 [&_button:hover]:bg-slate-100">
            <button onClick={() => save(false)}>Tümünü Reddet</button>
            {manage ? (
              <button onClick={() => save(allow)}>Tercihleri Kaydet</button>
            ) : (
              <button onClick={() => setManage(true)}>Tercihleri Yönet</button>
            )}
            <button onClick={() => save(true)}>Tümünü Kabul Et</button>
          </div>
          {manage && (
            <button className="mt-3 shrink-0 underline" onClick={() => setOpen(false)}>
              Değiştirmeden kapat
            </button>
          )}
          {failed && <p>Tarayıcı kaydı engelledi. Tercihiniz kaydedilemedi.</p>}
        </section>
      )}
    </>
  );
}
