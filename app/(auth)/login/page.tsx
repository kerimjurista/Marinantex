import { AuthCinematicShell } from '@/components/auth/auth-cinematic-shell';
import { LoginRoleSwitcher } from '@/components/auth/login-role-switcher';

interface LoginPageProps {
  searchParams: Promise<{ next?: string; error?: string; error_description?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const hasError = Boolean(params.error || params.error_description);

  return (
    <AuthCinematicShell title="Giriş yap" highlights={[]} footerNote={null}>
      <LoginRoleSwitcher
        nextPath={params.next}
        errorMessage={hasError ? params.error_description ?? 'Giriş doğrulaması başarısız oldu. Lütfen tekrar deneyin.' : null}
      />
    </AuthCinematicShell>
  );
}
