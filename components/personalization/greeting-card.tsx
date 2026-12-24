'use client';

import { useEffect, useState } from 'react';
import { WorkspaceLink } from '@/components/guest/context';
import { timeZone } from '@/lib/date';
import { callName, coverBackground, greeting } from '@/lib/personalization/settings';
import { usePersonalization } from './provider';
import { MyAvatar } from './user-avatar';

export function GreetingCard({ today }: { today: number | undefined }) {
  const { status, account, settings } = usePersonalization();
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const name = callName(settings, account?.name ?? '');
  const hour = now ? Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(now)) : 12;

  return (
    <section
      aria-label="Karşılama"
      className="flex min-h-[116px] items-center gap-4 rounded-[22px] p-5 sm:px-6"
      style={{ background: coverBackground(settings.cover, account?.coverVersion, true), color: '#fff' }}
    >
      {now && status !== 'loading' && (
        <>
          <MyAvatar size={68} className="border-2 border-white/60" />
          <div className="min-w-0 flex-1">
            <p className="text-sm">{now.toLocaleDateString('tr-TR', { timeZone, weekday: 'long', day: 'numeric', month: 'long' })}</p>
            <h2 className="truncate font-serif text-2xl">{name ? `${greeting(hour)}, ${name}` : greeting(hour)}</h2>
            <p className="text-sm">
              {today === undefined ? '\u00a0' : today ? `Bugün takviminizde ${today} kayıt var.` : 'Bugün için kayıtlı bir işiniz yok.'}
            </p>
          </div>
          <WorkspaceLink
            href="/dashboard/profile#kisisellestir"
            className="hidden shrink-0 rounded-full border border-white/60 px-4 py-2 text-xs font-semibold hover:bg-white/10 sm:block"
          >
            Kişiselleştir
          </WorkspaceLink>
        </>
      )}
    </section>
  );
}
