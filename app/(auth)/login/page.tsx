import { AuthCinematicShell } from '@/components/auth/auth-cinematic-shell';
import { LoginRoleSwitcher } from '@/components/auth/login-role-switcher';

interface LoginPageProps {
  searchParams: Promise<{ next?: string; error?: string; error_description?: string; as?: string; switch?: string; v?: string }>;
}

type LoginRole = 'lawyer' | 'assistant' | 'client';
type AuthScene = 'neutral' | 'lawyer' | 'assistant' | 'client';

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const params = await searchParams;
  const hasError = Boolean(params.error || params.error_description);
  const selectedRole: LoginRole | null =
    params.as === 'lawyer' || params.as === 'assistant' || params.as === 'client'
      ? params.as
      : null;
  const scene: AuthScene =
    selectedRole === 'lawyer' || selectedRole === 'assistant' || selectedRole === 'client' ? selectedRole : 'neutral';
  const cardVariant = params.v === 'minimal' ? 'minimal' : 'stripe';

  return (
    <AuthCinematicShell
      scene={scene}
      cardVariant={cardVariant}
      hideIntro
      showTrustRow={false}
      showHighlights={false}
      footerNote={null}
    >
      <LoginRoleSwitcher
        nextPath={params.next}
        errorMessage={hasError ? params.error_description ?? 'Giriş doğrulaması başarısız oldu. Lütfen tekrar deneyin.' : null}
      />
    </AuthCinematicShell>
  );
}
