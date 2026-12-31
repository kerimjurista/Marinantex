'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { BusinessCard } from '@/components/personalization/business-card';
import { PersonalizationPanel } from '@/components/personalization/personalization-panel';
import { PlanCard } from '@/components/personalization/plan-card';
import { ProfileCard, TextField } from '@/components/personalization/profile-card';
import { ProfileSections } from '@/components/personalization/profile-sections';
import { YearCard } from '@/components/personalization/year-card';
import { usePersonalization } from '@/components/personalization/provider';
import { StoragePanel } from '@/components/settings/storage-panel';
import { editLimit } from '@/lib/hukuk-ai/limits';

type Profile = {
  id: string;
  dailyLimit?: number | null;
  pro?: boolean;
  fullName: string;
  username: string | null;
};

export default function ProfilePage() {
  const { setName } = usePersonalization();
  const [profile, setProfile] = useState<Profile | null>(null);
  // Uç iki alanı birlikte yazar; kayıtlar sıraya girer ki biri diğerini eski değere döndürmesin.
  const latest = useRef<Profile | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  useEffect(() => {
    fetch('/api/dashboard/profile', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error())))
      .then((body: { profile: Profile }) => {
        latest.current = body.profile;
        setProfile(body.profile);
      })
      .catch(() => setFailed(true));
  }, []);

  function update(patch: { fullName?: string; username?: string }) {
    queue.current = queue.current.then(() => send(patch));
  }
  async function send(patch: { fullName?: string; username?: string }) {
    const current = latest.current;
    if (!current) return;
    const fullName = patch.fullName ?? current.fullName ?? '';
    const username = patch.username ?? current.username ?? '';
    if (fullName.length < 2) return setMessage({ text: 'Ad soyad en az 2 karakter olmalı.', error: true });
    if (username && username.length < 3) return setMessage({ text: 'Kullanıcı adı en az 3 karakter olmalı.', error: true });
    setMessage({ text: 'Kaydediliyor…' });
    try {
      const response = await fetch('/api/dashboard/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, username: username || undefined }),
      });
      const body = (await response.json()) as { profile?: Profile; error?: string };
      if (!response.ok || !body.profile) return setMessage({ text: body.error ?? 'Profil güncellenemedi.', error: true });
      const saved = body.profile;
      latest.current = { ...current, fullName: saved.fullName, username: saved.username };
      setProfile(latest.current);
      setName(saved.fullName);
      setMessage({ text: 'Hesabınıza kaydedildi.' });
    } catch {
      setMessage({ text: 'Profil güncellenemedi. Bağlantınızı kontrol edin.', error: true });
    }
  }

  const limit = profile?.dailyLimit;
  const account = (
    <div className="space-y-4">
      <ProfileCard note={message && <p role={message.error ? 'alert' : 'status'} className="text-sm">{message.text}</p>}>
        {profile && (
          <>
            <TextField id="full-name" text="Ad soyad" max={120} value={profile.fullName ?? ''} placeholder="Adınız ve soyadınız"
              commit={(fullName) => update({ fullName })} />
            <TextField id="username" text="Kullanıcı adı" max={40} value={profile.username ?? ''} placeholder="ornek.kullanici"
              clean={(value) => value.toLowerCase().replace(/[^a-z0-9._]/g, '')} commit={(username) => update({ username })} />
          </>
        )}
        {failed && <p role="alert" className="text-sm sm:col-span-2">Ad ve kullanıcı adı alınamadı. Sayfayı yenileyin.</p>}
      </ProfileCard>
      <YearCard />
    </div>
  );
  const plan = (
    <div className="space-y-4">
      {profile ? (
        <PlanCard title={limit === null ? 'Özel erişim' : profile.pro ? 'Lexlieu Pro' : 'Ücretsiz plan'} invite={limit !== null || profile.pro} pro={profile.pro}>
          {limit === undefined
            ? 'Günlük soru hakkınız şu an alınamadı.'
            : limit === null
              ? 'Standart plan kotasından muafsınız. Günlük ve dakikalık güvenlik sınırları ile sağlayıcı kotaları geçerlidir.'
              : `Günde ${limit} Noblerai sorusu ve UDF Editörü’nde ${editLimit(Boolean(profile.pro))} düzeltme. Her gece 00.00’da yenilenir.`}
        </PlanCard>
      ) : failed ? <p role="alert">Plan bilgisi alınamadı.</p> : <div role="status" aria-label="Plan bilgisi yükleniyor" className="h-24 animate-pulse rounded-2xl bg-[var(--border)]" />}
      {profile && <StoragePanel key={profile.id} />}
    </div>
  );

  return (
    <Suspense>
      <ProfileSections
        sections={[
          { id: 'profil', label: 'Profil', content: account },
          { id: 'gorunum', label: 'Görünüm', content: <PersonalizationPanel /> },
          { id: 'kartvizit', label: 'Kartvizit', content: <BusinessCard /> },
          { id: 'plan', label: 'Plan ve depolama', content: plan },
        ]}
      />
    </Suspense>
  );
}
