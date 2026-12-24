import { AuthCinematicShell } from '@/components/auth/auth-cinematic-shell';
import { loginErrorMessage } from '@/lib/auth/messages';
import { LoginRoleSwitcher } from '@/components/auth/login-role-switcher';

interface LoginPageProps {
  searchParams: Promise<{ next?: string; error?: string; error_code?: string }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;

  return (
    <AuthCinematicShell title="Giriş yap" highlights={[]} footerNote={null}>
      <LoginRoleSwitcher
        nextPath={params.next}
        errorMessage={loginErrorMessage(params.error, params.error_code)}
      />
    </AuthCinematicShell>
  );
}
