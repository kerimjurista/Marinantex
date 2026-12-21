'use client';
import { useEffect, useState } from 'react';
import { createClient } from '@/utils/supabase/client';

export function AccountIdentity({ member }: { member: boolean }) {
  const [email, setEmail] = useState(''),
    [error, fail] = useState(false),
    [busy, lock] = useState(false),
    [status, set] = useState('');
  useEffect(() => {
    if (!member) return;
    let active = true;
    async function load() {
      try {
        const {
          data: { user },
        } = await createClient().auth.getUser();
        if (!user?.email) throw Error();
        if (active) setEmail(user.email);
      } catch {
        if (active) fail(true);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [member]);
  if (!member)
    return (
      <div className="flex flex-wrap gap-4">
        <span>Misafir oturumu</span>
        <a className="underline" href="/login">
          Giriş yap
        </a>
        <a className="underline" href="/signup">
          Üye ol
        </a>
      </div>
    );
  async function submit(description: string) {
    lock(true);
    set('');
    try {
      const res = await fetch('/api/issue-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category: 'Diğer', page: '/dashboard/settings', description }),
      });
      if (!res.ok || !(await res.json()).ok) throw Error();
      set('Talebiniz inceleme için kaydedildi. Hesabınızda henüz değişiklik yapılmadı.');
    } catch {
      set('Talep kaydedilemedi. Oturumunuzu kontrol edin veya veri işleme sayfasındaki iletişim kanalını kullanın.');
    } finally {
      lock(false);
    }
  }
  return (
    <div className="space-y-3">
      <p>E-posta · {email || (error ? 'Oturum doğrulanamadı.' : 'Yükleniyor…')}</p>
      <div className="flex flex-wrap gap-3">
        <a href="/forgot-password" className="rounded-lg border px-3 py-2">
          Şifre yenileme
        </a>
        <a href="/bilgi#kvkk" className="rounded-lg border px-3 py-2">
          Veri işleme bilgileri
        </a>
      </div>
      <p className="text-sm">Destek talepleri hesabınızla ilişkilendirilir. Bu alan resmî başvuru kanalı değildir.</p>
      {['KVKK kapsamında verilerim hakkında bilgi almak istiyorum.', 'Hesabımın silinmesini talep ediyorum.'].map(
        (description, i) => (
          <details key={description} className="rounded-lg border p-3">
            <summary className={'cursor-pointer font-medium ' + (i ? 'text-red-700' : '')}>
              {i ? 'Hesap silme talebi' : 'KVKK veri talebi'}
            </summary>
            <p className="my-2">{description}</p>
            {i === 1 && <p className="mb-2 text-sm">Silme işlemi otomatik yapılmaz. Talep incelemeye alınır.</p>}
            <button
              type="button"
              disabled={!email || busy}
              className="rounded-lg border px-3 py-2 disabled:opacity-60"
              onClick={() => submit(description)}
            >
              {i ? 'Silme talebini gönder' : 'Veri talebini gönder'}
            </button>
          </details>
        ),
      )}
      <p role="status">{status}</p>
    </div>
  );
}
