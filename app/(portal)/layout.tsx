import Link from 'next/link';
import { logoutAndRedirectAction } from '@/app/(auth)/actions';
import { isWithinBusinessHours } from '@/lib/portal/availability';
import { PortalAccountLink } from '@/components/personalization/portal-account-link';
import { requirePortalClientAccess } from '@/lib/portal/access';

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const access = await requirePortalClientAccess();
  const logout = (
    <form action={logoutAndRedirectAction}>
      <button className="rounded-lg border px-4 py-2 text-sm font-medium" type="submit">
        Çıkış yap
      </button>
    </form>
  );
  if (!access.ok) {
    return (
      <main className="app-glass-shell grid min-h-screen place-items-center p-5">
        <section className="max-w-md space-y-4 rounded-2xl border bg-[var(--surface)] p-6">
          <h1 className="text-xl font-semibold">Müvekkil portalı açılamadı</h1>
          <p>
            Hesabınızın büro ve müvekkil kaydı doğrulanamadı. Büro yöneticinizden hesap bağlantınızı kontrol etmesini
            isteyin.
          </p>
          {logout}
          <Link className="inline-block underline" href="/">
            Ana sayfaya dön
          </Link>
        </section>
      </main>
    );
  }

  const isAvailable = isWithinBusinessHours();

  return (
    <div className="app-glass-shell min-h-screen">
      <header className="app-glass-topbar border-b border-[var(--main-border,var(--border))] px-6 py-4">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-semibold text-[var(--primary)]">Müvekkil Portalı</h1>
          <nav className="flex flex-wrap items-center gap-3 text-sm text-[var(--main-muted,var(--secondary))]">
            <Link href="/portal" className="hover:text-[var(--main-text,var(--text))]">
              Ana Sayfa
            </Link>
            <Link href="/portal/documents" className="hover:text-[var(--main-text,var(--text))]">
              Belgeler
            </Link>
            <Link href="/portal/search" className="hover:text-[var(--main-text,var(--text))]">
              Arama
            </Link>
            <PortalAccountLink />
            {logout}
          </nav>
        </div>
      </header>
      <main className="app-main-content mx-auto max-w-5xl p-4 sm:p-6">
        <div className="mb-4 rounded-xl border border-[var(--main-border,var(--border))] bg-[var(--main-surface-1,var(--surface))] px-4 py-2 text-xs text-[var(--main-text,var(--text))]">
          {isAvailable
            ? 'Mesai saatleri içindesiniz (09:00-18:00). Talepleriniz öncelikli işlenir.'
            : 'Şu an mesai dışındasınız. Mesajlarınız kaydedilir, ilk mesai saatinde önceliklenir.'}
        </div>
        {children}
      </main>
    </div>
  );
}
