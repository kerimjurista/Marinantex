'use client';

import { useEffect, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useFieldErrors } from '@/components/ui/field-errors';
import { Button } from '@/components/ui/button';
import { PersonalizationPanel } from '@/components/personalization/personalization-panel';
import { ProfileCard } from '@/components/personalization/profile-card';
import { BusinessCard } from '@/components/personalization/business-card';
import { YearCard } from '@/components/personalization/year-card';
import { usePersonalization } from '@/components/personalization/provider';
import { StoragePanel } from '@/components/settings/storage-panel';
import { NobleraiPreferences } from '@/components/settings/noblerai-preferences';
import { AppearanceSettingsPanel } from '@/components/settings/appearance-settings-panel';
import { DAILY_EDITS } from '@/lib/hukuk-ai/limits';

const USERNAME_PATTERN = /^[a-z0-9._]+$/;

type ProfilePayload = {
  profile: {
    id: string;
    dailyLimit?: number | null;
    fullName: string;
    username: string | null;
    email: string | null;
    role: 'lawyer' | 'assistant' | 'client';
  };
};

export default function ProfilePage() {
  const { setName } = usePersonalization();
  const [dailyLimit, setDailyLimit] = useState<number | null>();
  const [showPro, setShowPro] = useState(false);
  useEffect(() => {
    const syncPlan = () => setShowPro(window.location.hash === '#plan-detay');
    syncPlan();
    window.addEventListener('hashchange', syncPlan);
    return () => window.removeEventListener('hashchange', syncPlan);
  }, []);
  const [owner, setOwner] = useState('');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<string>('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const normalizedUsername = username.trim().toLowerCase();
  const usernameProvided = normalizedUsername.length > 0;
  const usernameValid =
    !usernameProvided || (normalizedUsername.length >= 3 && USERNAME_PATTERN.test(normalizedUsername));

  useEffect(() => {
    async function loadProfile() {
      setIsLoading(true);
      setMessage(null);

      try {
        const response = await fetch('/api/dashboard/profile', { cache: 'no-store' });
        const payload = (await response.json()) as ProfilePayload & { error?: string };

        if (!response.ok || !payload.profile) {
          setMessage(payload.error ?? 'Profil bilgisi yüklenemedi.');
          setIsLoading(false);
          return;
        }

        setOwner(payload.profile.id);
        setDailyLimit(payload.profile.dailyLimit);
        setFullName(payload.profile.fullName ?? '');
        setUsername(payload.profile.username ?? '');
        setEmail(payload.profile.email ?? '');
        setRole(payload.profile.role ?? '');
      } catch {
        setMessage('Profil bilgisi yüklenemedi.');
      } finally {
        setIsLoading(false);
      }
    }

    loadProfile().catch(() => {
      setMessage('Profil bilgisi yüklenemedi.');
      setIsLoading(false);
    });
  }, []);

  const problems = useFieldErrors();
  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (
      problems.check({
        fullName: fullName.trim().length < 2 && 'Ad soyad en az 2 karakter olmalı.',
        username: !usernameValid && 'Kullanıcı adı en az 3 karakter olmalıdır. Yalnızca a-z, 0-9, nokta ve alt çizgi kullanabilirsiniz.',
      })
    ) return;

    setIsSubmitting(true);
    setMessage(null);

    try {
      const response = await fetch('/api/dashboard/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          username: normalizedUsername || undefined,
        }),
      });

      const payload = (await response.json()) as ProfilePayload & { error?: string };

      if (!response.ok || !payload.profile) {
        setMessage(payload.error ?? 'Profil güncellenemedi.');
        return;
      }

      setFullName(payload.profile.fullName ?? fullName.trim());
      setName(payload.profile.fullName ?? fullName.trim());
      setUsername(payload.profile.username ?? '');
      setEmail(payload.profile.email ?? email);
      setRole(payload.profile.role ?? role);
      setMessage('Profil başarıyla güncellendi.');
    } catch {
      setMessage('Profil güncellenemedi.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <ProfileCard />
      <YearCard />
      <BusinessCard />
      <PersonalizationPanel />
      <section
        id="pro"
        className="scroll-mt-24 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 target:ring-2 target:ring-[var(--primary)]"
      >
        {isLoading ? <div role="status" aria-label="Plan bilgisi yükleniyor" className="h-16 animate-pulse rounded-xl bg-[var(--border)]" /> : dailyLimit === undefined ? <p>Plan bilgisi alınamadı.</p> : dailyLimit === null ? (
          <div>
            <h2 className="text-xl font-semibold">Noblerai · Özel erişim</h2>
            <p className="mt-1 text-sm">
              Standart plan kotasından muafsınız. Günlük ve dakikalık güvenlik sınırları ile sağlayıcı kotaları geçerlidir. Kalan hakkınızı Noblerai’de görebilirsiniz.
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium uppercase tracking-widest text-[var(--secondary)]">
                  Noblerai · Ücretsiz plan
                </p>
                <h2 className="mt-1 text-xl font-semibold">Günlük soru hakkınız</h2>
                <p className="mt-1 text-sm">Günde {dailyLimit} soru, ayrıca UDF Editörü’nde {DAILY_EDITS} düzeltme hakkınız var. Türkiye saatiyle 00.00’da yenilenir.</p>
              </div>
              <a
                aria-expanded={showPro}
                aria-controls="plan-detay"
                href="#plan-detay"
                className="rounded-xl border border-[var(--border)] px-4 py-2 text-sm font-semibold"
              >
                Pro’ya yükselt
              </a>
            </div>
            <div
              id="plan-detay"
              hidden={!showPro}
              className="mt-4 scroll-mt-24 border-t border-[var(--border)] pt-4 text-sm"
            >
              <h3 className="font-semibold">Daha fazla soru hakkı</h3>
              <p className="mt-1">Pro planı henüz satışa açılmadı. Mevcut planınızı kullanmaya devam edebilirsiniz.</p>
              <a className="mt-3 inline-block underline" href="#pro">
                Kapat
              </a>
            </div>
          </>
        )}
      </section>
      {owner && <StoragePanel key={owner} />}
      <Card className="border-[var(--border)] shadow-sm">
        <CardHeader>
          <CardTitle>Profil Ayarları</CardTitle>
          <p className="text-sm text-[var(--secondary)]">Adınızı, soyadınızı ve kullanıcı adınızı güncelleyin.</p>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-[var(--secondary)]">Yükleniyor...</p>
          ) : (
            <form noValidate onSubmit={saveProfile} className="space-y-3">
              <div>
                <label htmlFor="full-name" className="mb-1 block text-xs font-medium uppercase tracking-wide text-[var(--secondary)]">
                  Ad Soyad
                </label>
                <Input id="full-name" {...problems.field('fullName')}
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  minLength={2}
                  maxLength={120}
                  required
                />
                {problems.message('fullName')}
              </div>

              <div>
                <label htmlFor="username" className="mb-1 block text-xs font-medium uppercase tracking-wide text-[var(--secondary)]">
                  Kullanıcı adı
                </label>
                <Input id="username" {...problems.field('username')}
                  value={username}
                  onChange={(event) => setUsername(event.target.value.toLowerCase())}
                  placeholder="ornek.kullanici"
                  minLength={3}
                  maxLength={40}
                />
                <p className="mt-1 text-xs text-[var(--secondary)]">Opsiyonel. Sadece a-z, 0-9, . ve _ kullanın.</p>
                {problems.message('username') ?? (usernameProvided && !usernameValid ? (
                  <p className="mt-1 text-xs text-[var(--warning)]">Kullanıcı adı biçimi geçersiz.</p>
                ) : null)}
              </div>

              <div>
                <label htmlFor="email" className="mb-1 block text-xs font-medium uppercase tracking-wide text-[var(--secondary)]">
                  E-posta
                </label>
                <Input id="email" value={email} readOnly />
              </div>

              <div>
                <p className="mb-1 block text-xs font-medium uppercase tracking-wide text-[var(--secondary)]">
                  Rol
                </p>
                <output className="block py-2 font-medium">{
                    role === 'lawyer'
                      ? 'Avukat'
                      : role === 'assistant'
                        ? 'Asistan'
                        : role === 'client'
                          ? 'Müvekkil'
                          : '-'
                  }</output>
              </div>

              {message ? <p role="status" className="text-sm text-[var(--secondary)]">{message}</p> : null}

              <div className="flex justify-end">
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? 'Kaydediliyor...' : 'Kaydet'}
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      {owner && <NobleraiPreferences owner={owner} />}
      <AppearanceSettingsPanel />
    </div>
  );
}
