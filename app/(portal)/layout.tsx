import Link from 'next/link';
import { logoutAndRedirectAction } from '@/app/(auth)/actions';
import { PortalNav } from '@/components/portal/portal-nav';
import { requirePortalClientAccess } from '@/lib/portal/access';

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const access = await requirePortalClientAccess();
  const logout = (
    <form action={logoutAndRedirectAction}>
      <button className="min-h-10 rounded-lg border px-3 text-sm font-medium" type="submit">
        Çıkış yap
      </button>
    </form>
  );
  if (!access.ok) {
    return (
      <main className="app-glass-shell grid min-h-screen place-items-center p-5">
        <section className="max-w-md space-y-4 rounded-2xl border bg-[var(--surface)] p-6">
          <h1 className="text-xl font-semibold">Müvekkil portalı açılamadı</h1>
          <p>{access.message} Büronuzdan hesap bağlantınızı kontrol etmesini isteyin.</p>
          {logout}
          <Link className="inline-block underline" href="/">
            Ana sayfaya dön
          </Link>
        </section>
      </main>
    );
  }

  return (
    <div className="app-glass-shell min-h-screen">
      <header className="app-glass-topbar border-b border-[var(--main-border,var(--border))] px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-2">
          <PortalNav />
          {logout}
        </div>
      </header>
      <main className="app-main-content mx-auto max-w-3xl space-y-4 p-4 sm:p-6">{children}</main>
    </div>
  );
}
