import type { ReactNode } from 'react';
import Link from 'next/link';
import { PersonalSignup } from '@/components/auth/personal-signup';
import { SignupForm } from '@/components/auth/signup-form';
import { Button } from '@/components/ui/button';
import { createAdminClient } from '@/utils/supabase/admin';
import { AuthCinematicShell } from '@/components/auth/auth-cinematic-shell';

interface SignupPageProps {
  searchParams: Promise<{ invite?: string; next?: string; intro?:string;ref?:string }>;
}

interface SignupShellProps {
  title: string;
  description: string;
  children: ReactNode;
  scene?: 'neutral' | 'lawyer' | 'assistant' | 'client';
  roleLabel?: string;
  highlights?: string[];
}

function SignupShell({ title, description, children, scene, roleLabel, highlights }: SignupShellProps) {
  return (
    <AuthCinematicShell
      scene={scene ?? 'neutral'}
      roleLabel={roleLabel}
      title={title}
      description={description}
      highlights={highlights}
    >
      {children}
    </AuthCinematicShell>
  );
}

import {signupMode} from '@/lib/launch';
export default async function SignupPage({ searchParams }: SignupPageProps) {
  const params = await searchParams;
  const inviteToken = params.invite ?? '';

  if(signupMode()==='closed'||(!inviteToken&&signupMode()==='invite'))return <SignupShell title="Kayıt bilgisi" description={signupMode()==='closed'?'Yeni kayıtlar geçici olarak kapalı.':'Lütfen size gönderilen davet bağlantısını kullanın.'}><a href="/login">Giriş yap</a></SignupShell>;
  if (!inviteToken) {
    const topic=['Noblerai','Takvim','Belgeler'].find(x=>x===params.intro&&typeof params.ref==='string'&&/^[a-f0-9-]{36}$/.test(params.ref));
    return (
      <SignupShell
        title={topic?topic+' için ücretsiz üye ol':'Ücretsiz üye ol'}
        description="Kişisel hesabınızı Google ile veya e-postanıza gelen bağlantıyla açın. Davet kodu gerekmez."
        highlights={['Kişisel sohbet geçmişi', 'Günde 15 Noblerai sorusu', 'Büro erişimi ayrı davetle']}
      >
        <PersonalSignup next={params.next === '/tools/hukuk-ai' ? params.next : '/dashboard'} />
        <Link className="block text-center text-sm underline" href="/login?switch=1">
          Zaten üye misiniz? Giriş yapın
        </Link>
      </SignupShell>
    );
  }

  const adminSupabase = createAdminClient();
  const inviteResult = await adminSupabase
    .from('user_invites')
    .select('id, email, full_name, username, target_role, expires_at, accepted_at')
    .eq('token', inviteToken)
    .single();

  const inviteResultFallback =
    inviteResult.error?.code === '42703'
      ? await adminSupabase
          .from('user_invites')
          .select('id, email, target_role, expires_at, accepted_at')
          .eq('token', inviteToken)
          .single()
      : inviteResult;

  const invite = inviteResultFallback.data;
  const inviteError = inviteResultFallback.error;

  if (inviteError || !invite) {
    return (
      <SignupShell
        title="Geçersiz Davet"
        description="Davet bulunamadı. Lütfen yeni bir davet bağlantısı isteyin."
        highlights={['Bağlantı doğrulaması başarısız', 'Yeni davet ile yeniden deneyin', 'Destek için yöneticinize ulaşın']}
      >
        <Link href="/login?switch=1">
          <Button className="w-full">Giriş Sayfasına Dön</Button>
        </Link>
      </SignupShell>
    );
  }

  const inviteExpired = new Date(invite.expires_at).getTime() < Date.now();
  if (invite.accepted_at || inviteExpired) {
    return (
      <SignupShell
        title="Davet Süresi Dolmuş"
        description="Bu davet daha önce kullanılmış veya süresi dolmuş."
        highlights={['Güvenlik nedeniyle link kapatıldı', 'Yeni davet bağlantısı gerekli', 'Kayıt adımı yenilenmeli']}
      >
        <Link href="/login?switch=1">
          <Button className="w-full">Giriş Sayfasına Dön</Button>
        </Link>
      </SignupShell>
    );
  }

  const inviteRecord = invite as Record<string, unknown>;
  const prefilledEmail = typeof inviteRecord.email === 'string' ? inviteRecord.email : '';
  const prefilledFullName = typeof inviteRecord.full_name === 'string' ? inviteRecord.full_name : '';
  const prefilledUsername = typeof inviteRecord.username === 'string' ? inviteRecord.username : '';

  const targetRole = invite.target_role === 'lawyer' || invite.target_role === 'assistant' || invite.target_role === 'client'
    ? invite.target_role
    : 'neutral';

  const roleLabel = targetRole === 'lawyer' ? 'Avukat' : targetRole === 'assistant' ? 'Asistan' : targetRole === 'client' ? 'Müvekkil' : undefined;

  return (
    <SignupShell
      title="Kayıt Ol"
      description="Davetli hesabınızı oluşturun. Telefon numarası alanı zorunludur ve profil kaydınıza işlenir."
      scene={targetRole}
      roleLabel={roleLabel}
      highlights={['Telefon bilgisi ile profil tamamlanır', 'Hızlı ve güvenli hesap oluşturma', 'Giriş sonrası role özel çalışma alanı']}
    >
      <SignupForm
        inviteToken={inviteToken}
        prefilledEmail={prefilledEmail}
        prefilledFullName={prefilledFullName}
        prefilledUsername={prefilledUsername}
      />
      <Link href="/login?switch=1" className="inline-flex text-sm font-medium text-[var(--primary)] hover:underline">
        Hesabın var mı? Giriş yap
      </Link>
    </SignupShell>
  );
}
