'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Bug, ChevronsUpDown, LogIn, LogOut } from 'lucide-react';
import { logoutAndRedirectAction } from '@/app/(auth)/actions';
import { OPEN_ISSUE_REPORT } from '@/components/issue-report';
import { useGuest, WorkspaceLink } from '@/components/guest/context';
import { accountNav } from '@/components/layout/workspace-nav';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { PRESENCES } from '@/lib/personalization/settings';
import { cn } from '@/lib/utils';
import { usePersonalization } from './provider';
import { PresencePicker, useMyPresence } from './presence';
import { MyAvatar } from './user-avatar';

const WIDTH = 288;
const GAP = 8;

/** Yan menünün altındaki tek düğme: hesap sayfaları, durum, görünüm ve çıkış burada toplanır. */
export function UserMenu({ expanded, path, onNavigate }: {
  /** Yan menü açık mı; daraltılmışken yalnız avatar görünür. */
  expanded: boolean;
  path: string;
  onNavigate: () => void;
}) {
  const guest = useGuest();
  const { account, settings } = usePersonalization();
  const presence = useMyPresence();
  const staff = account?.role === 'lawyer' || account?.role === 'assistant';
  const visitor = Boolean(guest && !guest.signedIn);
  const [place, setPlace] = useState<{ left: number; bottom: number } | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const pages = accountNav(settings, !guest);
  const name = account?.name || (visitor ? 'Hesap ve görünüm' : 'Hesabım');
  const here = pages.some(({ href }) => href === path);

  useEffect(() => {
    if (!place) return;
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!panel.current?.contains(target) && !button.current?.contains(target)) setPlace(null);
    };
    const close = () => setPlace(null);
    document.addEventListener('pointerdown', onPointer);
    window.addEventListener('resize', close);
    panel.current?.querySelector<HTMLElement>('a[href]')?.focus();
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      window.removeEventListener('resize', close);
    };
  }, [place]);
  // Yan menü daralınca ya da açılınca düğme yer değiştirir.
  useEffect(() => setPlace(null), [expanded, path]);

  const toggle = () => {
    if (place) return setPlace(null);
    const rect = button.current!.getBoundingClientRect();
    setPlace(
      expanded
        ? { left: Math.max(GAP, Math.min(rect.left, window.innerWidth - WIDTH - GAP)), bottom: window.innerHeight - rect.top + GAP }
        : { left: rect.right + GAP, bottom: Math.max(GAP, window.innerHeight - rect.bottom) },
    );
  };
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      // Telefonda yan menünün kendisi açık kalır.
      event.preventDefault();
      setPlace(null);
      button.current?.focus();
    }
    if (event.key !== 'Tab') return;
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),select,input:checked')];
    if (document.activeElement !== (event.shiftKey ? items[0] : items.at(-1))) return;
    event.preventDefault();
    (event.shiftKey ? items.at(-1) : items[0])?.focus();
  };
  const leave = () => {
    setPlace(null);
    onNavigate();
  };

  const row = 'flex min-h-[40px] w-full items-center gap-3 rounded-lg px-2.5 text-left text-sm hover:bg-[color-mix(in_srgb,var(--text)_7%,var(--surface))]';
  const block = 'border-t border-[var(--border)] p-1.5';
  return (
    <>
      <button
        ref={button}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={Boolean(place)}
        aria-label="Hesap menüsü"
        title={expanded ? undefined : 'Hesap menüsü'}
        onClick={toggle}
        className={cn(
          'flex min-h-[48px] items-center gap-2.5 rounded-xl text-sm text-[var(--text)] hover:bg-[color-mix(in_srgb,var(--text)_7%,var(--surface))]',
          expanded ? 'w-full px-2 text-left' : 'w-12 justify-center',
          (place || here) && 'bg-[color-mix(in_srgb,var(--text)_7%,var(--surface))]',
        )}
      >
        <span className="relative shrink-0">
          <MyAvatar size={32} />
          {staff && presence && (
            <span aria-hidden className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-[var(--surface)]" style={{ background: PRESENCES[presence.state].color }} />
          )}
        </span>
        {expanded && (
          <>
            <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
            <ChevronsUpDown size={16} aria-hidden className="shrink-0 text-[var(--secondary)]" />
          </>
        )}
      </button>
      {place &&
        createPortal(
          <div
            ref={panel}
            role="dialog"
            aria-label="Hesap menüsü"
            onKeyDown={keys}
            style={{ left: place.left, bottom: place.bottom, width: WIDTH, maxHeight: `calc(100dvh - ${place.bottom + GAP}px)` }}
            className="fixed z-[60] max-w-[calc(100vw-16px)] overflow-y-auto overscroll-contain rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] shadow-2xl"
          >
            {account && (
              <div className="border-b border-[var(--border)] px-4 py-3">
                <p className="truncate text-sm font-semibold">{account.name || 'Hesabım'}</p>
                <p className="truncate text-xs text-[var(--secondary)]">{account.email}</p>
              </div>
            )}
            <nav aria-label="Hesap" className="p-1.5">
              {pages.map(({ href, label, icon: Icon }) => (
                <WorkspaceLink
                  key={href}
                  href={href}
                  aria-current={path === href ? 'page' : undefined}
                  className={cn(row, path === href && 'bg-[color-mix(in_srgb,var(--text)_7%,var(--surface))] font-semibold')}
                  onClick={leave}
                >
                  <Icon size={17} aria-hidden className="shrink-0 text-[var(--secondary)]" />
                  {label}
                </WorkspaceLink>
              ))}
            </nav>
            {staff && (
              <div className={block}>
                <PresencePicker />
              </div>
            )}
            <div className={cn(block, 'px-2.5 pt-2.5')}>
              <ThemeToggle />
            </div>
            <div className={block}>
              {visitor ? (
                <a href="/login?switch=1" className={row}>
                  <LogIn size={17} aria-hidden className="shrink-0 text-[var(--secondary)]" />
                  Giriş yap
                </a>
              ) : (
                <>
                <button
                  type="button"
                  className={row}
                  onClick={() => {
                    leave();
                    window.dispatchEvent(new Event(OPEN_ISSUE_REPORT));
                  }}
                >
                  <Bug size={17} aria-hidden className="shrink-0 text-[var(--secondary)]" />
                  Hata bildir
                </button>
                <form action={logoutAndRedirectAction}>
                  <button type="submit" className={row}>
                    <LogOut size={17} aria-hidden className="shrink-0 text-[var(--secondary)]" />
                    Çıkış yap
                  </button>
                </form>
                </>
              )}
            </div>
          </div>,
          document.querySelector('.lex-workspace') ?? document.body,
        )}
    </>
  );
}
