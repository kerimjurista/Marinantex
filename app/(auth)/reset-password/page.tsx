import { ResetPasswordForm } from '@/components/auth/reset-password-form';
import { first, safeNext } from '@/lib/auth/next-path';
import { AuthCinematicShell } from '@/components/auth/auth-cinematic-shell';

interface ResetPasswordPageProps {
  searchParams: Promise<{ as?: string; next?: string | string[] }>;
}

export default async function ResetPasswordPage({ searchParams }: ResetPasswordPageProps) {
  const params = await searchParams;
  const expectedRole =
    params.as === 'lawyer' || params.as === 'assistant' || params.as === 'client' ? params.as : undefined;

  const roleLabel = expectedRole === 'lawyer' ? 'Avukat' : expectedRole === 'assistant' ? 'Asistan' : expectedRole === 'client' ? 'Müvekkil' : undefined;

  return (
    <AuthCinematicShell
      roleLabel={roleLabel}
      title="Yeni Şifre Oluştur"
      description="Güvenli bağlantıyla açılan bu adımda şifrenizi güncelleyip tekrar giriş yapabilirsiniz."
      highlights={['Minimum 8 karakter güvenlik kuralı', 'Yeni şifreyi anında etkinleştirme', 'Hesaba güvenli geri dönüş']}
    >
      <ResetPasswordForm expectedRole={expectedRole} nextPath={safeNext(first(params.next)) ?? undefined} />
    </AuthCinematicShell>
  );
}
