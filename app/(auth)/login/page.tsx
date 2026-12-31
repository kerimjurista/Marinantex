import { cookies } from 'next/headers';
import { AuthCinematicShell } from '@/components/auth/auth-cinematic-shell';
import { loginErrorMessage } from '@/lib/auth/messages';
import { SHORT_SESSION, isShortSession } from '@/lib/auth/remember';
import { first, safeNext } from '@/lib/auth/next-path';
import { LoginRoleSwitcher } from '@/components/auth/login-role-switcher';

interface LoginPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;

  return (
    <AuthCinematicShell title="Giriş yap" highlights={[]} footerNote={null}>
      <LoginRoleSwitcher
        remembered={!isShortSession((await cookies()).get(SHORT_SESSION)?.value)}
        nextPath={safeNext(first(params.next)) ?? undefined}
        errorMessage={loginErrorMessage(first(params.error), first(params.error_code))}
      />
    </AuthCinematicShell>
  );
}
