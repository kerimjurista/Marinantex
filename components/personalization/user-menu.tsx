'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Contact, Gem, LogOut, Palette, Settings, UserCircle2 } from 'lucide-react';
import { logoutAndRedirectAction } from '@/app/(auth)/actions';
import { WorkspaceLink } from '@/components/guest/context';
import { PRESENCES } from '@/lib/personalization/settings';
import { usePersonalization } from './provider';
import { PresencePicker, useMyPresence } from './presence';
import { MyAvatar } from './user-avatar';

const ITEMS = [
  { href: '/dashboard/profile', label: 'Profilim', icon: UserCircle2 },
  { href: '/dashboard/profile?bolum=kartvizit', label: 'Kartvizitim', icon: Contact },
  { href: '/dashboard/profile?bolum=gorunum', label: 'Görünüm', icon: Palette },
  { href: '/dashboard/pro', label: 'Pro’ya geç', icon: Gem },
  { href: '/dashboard/settings', label: 'Ayarlar', icon: Settings },
] as const;

export function UserMenu() {
  const { account } = usePersonalization();
  const presence = useMyPresence();
  const staff = account?.role === 'lawyer' || account?.role === 'assistant';
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const item = 'flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm hover:bg-[color-mix(in_srgb,var(--surface),var(--primary)_10%)]';
  return (
    <div
      ref={box}
      className="relative"
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls="hesap-menusu"
        aria-label="Hesap menüsü"
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--main-border,var(--border))] bg-[var(--surface)] py-1 pl-1 pr-2.5"
      >
        <span className="relative">
          <MyAvatar />
          {staff && presence && (
            <span aria-hidden className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[var(--surface)]" style={{ background: PRESENCES[presence.state].color }} />
          )}
        </span>
        <ChevronDown size={16} aria-hidden className={open ? 'rotate-180' : ''} />
      </button>
      {open && (
        <div
          id="hesap-menusu"
          className="absolute right-0 z-40 mt-2 w-72 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1.5 text-[var(--text)] shadow-xl"
        >
          {account && (
            <div className="mb-1 border-b border-[var(--border)] px-3 pb-3 pt-2">
              <p className="truncate font-semibold">{account.name || 'Hesabım'}</p>
              <p className="truncate text-xs text-[var(--secondary)]">{account.email}</p>
            </div>
          )}
          {staff && (
            <div className="mb-1 border-b border-[var(--border)] px-3 pb-3 pt-1">
              <PresencePicker id="menu-durum" />
            </div>
          )}
          {ITEMS.filter((entry) => account || !entry.href.endsWith('=kartvizit')).map(({ href, label, icon: Icon }) => (
            <WorkspaceLink key={href} href={href} className={item} onClick={() => setOpen(false)}>
              <Icon size={17} aria-hidden />
              {label}
            </WorkspaceLink>
          ))}
          <form action={logoutAndRedirectAction} className="mt-1 border-t border-[var(--border)] pt-1">
            <button type="submit" className={item}>
              <LogOut size={17} aria-hidden />
              Çıkış yap
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
