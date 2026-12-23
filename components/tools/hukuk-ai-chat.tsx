'use client';
import { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { useGuest } from '@/components/guest/context';
import { createClient } from '@/utils/supabase/client';

const Workspace = dynamic(() => import('@/components/hukuk-ai/workspace').then(m => m.Workspace), {
  loading: () => <p role="status">Noblerai açılıyor…</p>,
});

/** Sunucu, kaydedilen belgenin sahibini hesapla karşılaştırır; bu yüzden gerçek kimlik gerekir. */
function MemberChat({ compact }: { compact?: boolean }) {
  const [owner, setOwner] = useState('');
  useEffect(() => {
    let left = false;
    const settle = (id?: string) => {
      if (!left) setOwner(id || 'office-panel');
    };
    void Promise.resolve()
      .then(() => createClient().auth.getSession())
      .then(({ data }) => settle(data.session?.user.id), () => settle());
    return () => {
      left = true;
    };
  }, []);
  return owner ? <Workspace compact={compact} owner={owner} /> : <p role="status">Noblerai açılıyor…</p>;
}

export function HukukAiChat({ compact }: { compact?: boolean }) {
  const guest = useGuest();
  if (guest && !guest.signedIn) return <Workspace compact={compact} visitor="guest" />;
  if (guest?.memberId) return <Workspace compact={compact} owner={guest.memberId} />;
  return <MemberChat compact={compact} />;
}
