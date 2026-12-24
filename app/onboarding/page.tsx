import { redirect } from 'next/navigation';
import { createClient } from '@/utils/supabase/server';
import { OnboardingForm } from '@/components/auth/onboarding-form';
import { AuthCinematicShell } from '@/components/auth/auth-cinematic-shell';

interface OnboardingPageProps {
  searchParams: Promise<{ next?: string; as?: string }>;
}

function isSafeRedirect(pathname: string | undefined): pathname is string {
  if (!pathname) {
    return false;
  }

  return pathname.startsWith('/') && !pathname.startsWith('//') && !pathname.startsWith('/api');
}

export default async function OnboardingPage({ searchParams }: OnboardingPageProps) {
  const params = await searchParams;
  const lockedRole =
    params.as === 'lawyer' || params.as === 'assistant' || params.as === 'client' ? params.as : undefined;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/login?next=${encodeURIComponent('/onboarding')}`);
  }

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();

  if (profile?.role) {
    const destination = profile.role === 'client' ? '/portal/otp?next=%2Fportal' : '/dashboard';
    redirect(destination);
  }

  return (
    <AuthCinematicShell
      title="Profilinizi Tamamlayın"
      description="Hesabınızı kullanabilmek için birkaç temel bilgiye ihtiyacımız var. Bu adımı tamamladığınızda çalışma alanınız açılır."
      highlights={['Ad-soyad, telefon ve rol bilgisi', 'Rolünüze göre otomatik yönlendirme', 'Profil ayarlarından sonradan güncelleme']}
    >
      <OnboardingForm nextPath={isSafeRedirect(params.next) ? params.next : undefined} lockedRole={lockedRole}
        fullName={typeof user.user_metadata?.full_name === 'string' ? user.user_metadata.full_name : undefined} />
    </AuthCinematicShell>
  );
}
