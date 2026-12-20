import { ForgotPasswordForm } from '@/components/auth/forgot-password-form';
import { GoogleAuthButton } from '@/components/auth/google-auth-button';
import { AuthCinematicShell } from '@/components/auth/auth-cinematic-shell';

interface ForgotPasswordPageProps {
  searchParams: Promise<{ as?: string; next?: string; email?: string }>;
}

export default async function ForgotPasswordPage({ searchParams }: ForgotPasswordPageProps) {
  const params = await searchParams;
  const expectedRole =
    params.as === 'lawyer' || params.as === 'assistant' || params.as === 'client' ? params.as : undefined;

  const roleLabel = expectedRole === 'lawyer' ? 'Avukat' : expectedRole === 'assistant' ? 'Asistan' : expectedRole === 'client' ? 'Müvekkil' : undefined;

  return (
    <AuthCinematicShell
      scene={expectedRole ?? 'neutral'}
      roleLabel={roleLabel}
      title="Şifremi Unuttum"
      description="Kayıtlı e-postanızı girin, şifre yenileme bağlantısını gönderelim. Dilerseniz doğrudan Google ile de devam edebilirsiniz."
      highlights={['Güvenli e-posta doğrulaması', 'Tek bağlantı ile şifre yenileme', 'Rol bazlı erişim koruması']}
    >
      {expectedRole ? <GoogleAuthButton nextPath={params.next} /> : null}

      {expectedRole ? (
        <div className="flex items-center gap-3 text-xs uppercase tracking-[0.08em] text-[var(--main-muted,var(--secondary))]">
          <span className="h-px flex-1 bg-[var(--main-border,var(--border))]" />
          veya
          <span className="h-px flex-1 bg-[var(--main-border,var(--border))]" />
        </div>
      ) : null}

      <ForgotPasswordForm
        expectedRole={expectedRole}
        nextPath={params.next}
        initialEmail={params.email}
        humanA={Math.floor(Math.random() * 8) + 2}
        humanB={Math.floor(Math.random() * 8) + 2}
      />
    </AuthCinematicShell>
  );
}
