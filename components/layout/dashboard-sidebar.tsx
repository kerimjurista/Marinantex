'use client';

import { useEffect, useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { useGuest, WorkspaceLink as Link } from '@/components/guest/context';
import { usePathname } from 'next/navigation';
import { LinkProgress } from './link-progress';
import type { Route } from 'next';
import { Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { UserMenu } from '@/components/personalization/user-menu';
import { usePersonalization } from '@/components/personalization/provider';
import { NAV_INK, NAV_PARENTS, sidebarNav } from './workspace-nav';
import { useUiStore } from '@/store/ui-store';
import { Logo } from '@/components/brand/Logo';
import { cn } from '@/lib/utils';

/** Kayıtlı genişlik ilk boyamadan önce uygulanır; sunucuda çalışmaz. */
const useBeforePaint = typeof window === 'undefined' ? useEffect : useLayoutEffect;

export function DashboardSidebar() {
  const { isSidebarOpen, toggleSidebar, setSidebarOpen } = useUiStore();
  const pathname = usePathname();
  const guest = useGuest();
  const { settings } = usePersonalization();
  const navGroups = sidebarNav(settings, !guest);
  const safePathname = guest?.path ?? pathname ?? '';
  useBeforePaint(() => {
    const mobile = window.matchMedia('(max-width: 767px)');
    // Mobilde menü kapalı başlar; masaüstünde kayıtlı daraltma tercihi uygulanır.
    const apply = () => {
      setSidebarOpen(mobile.matches ? false : !useUiStore.getState().sidebarCollapsed);
      // app/layout.tsx ilk boyama için koyar; bundan sonra genişliği bileşen belirler.
      delete document.documentElement.dataset.menu;
    };
    if (useUiStore.persist.hasHydrated()) apply();
    else void Promise.resolve(useUiStore.persist.rehydrate()).then(apply);
    mobile.addEventListener('change', apply);
    return () => mobile.removeEventListener('change', apply);
  }, [setSidebarOpen, safePathname]);

  // Kısa ekranda açık sayfanın satırı menünün görünmeyen kısmında kalmasın.
  const menu = useRef<HTMLElement>(null);
  useEffect(() => {
    menu.current?.querySelector('a[aria-current=page]')?.scrollIntoView({ block: 'nearest' });
  }, [safePathname, isSidebarOpen]);

  // Telefonda menü bir pencere gibi davranır: odak içeri girer, içeride döner, kapanınca açan düğmeye gelir.
  const opener = useRef<HTMLButtonElement>(null);
  const drawer = useRef<HTMLElement>(null);
  const closeDrawer = () => {
    setSidebarOpen(false);
    requestAnimationFrame(() => opener.current?.focus());
  };
  const openDrawer = () => {
    setSidebarOpen(true);
    requestAnimationFrame(() => drawer.current?.querySelector<HTMLElement>('button[aria-expanded]')?.focus());
  };
  const drawerKeys = (event: KeyboardEvent<HTMLElement>) => {
    if (!isSidebarOpen || !window.matchMedia('(max-width: 767px)').matches || event.defaultPrevented) return;
    if (event.key === 'Escape') closeDrawer();
    if (event.key !== 'Tab') return;
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),select,input')].filter((item) => item.getClientRects().length);
    const edge = event.shiftKey ? items[0] : items.at(-1);
    if (document.activeElement !== edge) return;
    event.preventDefault();
    (event.shiftKey ? items.at(-1) : items[0])?.focus();
  };

  return (
    <>
    <button ref={opener} type="button" className="fixed left-2 top-3 z-[25] rounded-lg border bg-white p-2 md:hidden"
      aria-label="Menüyü aç" aria-expanded={isSidebarOpen} aria-controls="workspace-sidebar" onClick={openDrawer}>
      <Menu size={20}/>
    </button>
    {isSidebarOpen && <button type="button" aria-label="Menüyü kapat" className="menu-shade fixed inset-0 z-[29] bg-black/35 md:hidden" onClick={closeDrawer}/>}
    <aside id="workspace-sidebar" ref={drawer}
      onKeyDown={drawerKeys}
      className={cn(
        // Genişlik geçişinde içerik sıkışmaz, kenardan kırpılır (clip, sticky davranışını bozmaz).
        'relative !z-30 self-stretch shrink-0 border-r border-[var(--border)] md:overflow-x-clip motion-safe:transition-[width] duration-200',
        isSidebarOpen
          ? 'max-md:!fixed max-md:inset-y-0 max-md:left-0 max-md:w-[min(85vw,300px)] max-md:shadow-2xl md:w-[var(--sidebar-width)]'
          : 'hidden md:block md:w-[var(--sidebar-collapsed-width)]',
      )}
    >
      <div data-narrow={!isSidebarOpen || undefined} className={cn('side app-glass-sidebar sticky top-0 flex h-[100dvh] max-h-[100dvh] min-h-0 flex-col overflow-hidden', isSidebarOpen && 'md:w-[calc(var(--sidebar-width)-1px)]')}>
        <div className="side-top">
          <Link href="/" aria-label="Lexlieu" className="side-brand">
            <Logo alt="" width={34} height={34} />
            {isSidebarOpen && <span>Lexlieu</span>}
          </Link>
          <button
            type="button"
            aria-expanded={isSidebarOpen}
            aria-label={isSidebarOpen ? 'Kenar çubuğunu daralt' : 'Kenar çubuğunu genişlet'}
            title={isSidebarOpen ? 'Kenar çubuğunu daralt' : 'Kenar çubuğunu genişlet'}
            onClick={() => (window.innerWidth < 768 ? closeDrawer() : toggleSidebar())}
          >
            {isSidebarOpen ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
          </button>
        </div>

        <nav ref={menu} aria-label="Ana menü">
          {navGroups.map((group) => (
            <section key={group.label} aria-label={group.label}>
              {/* İlk grup büronun kendisidir; başlık yalnız ayrım gereken yerde durur. */}
              {isSidebarOpen && group.label !== 'Büro' && <p>{group.label}</p>}
              {group.items.map((item) => {
                const Icon = item.icon;
                const [itemPath] = item.href.split('?');
                const isActive =
                  safePathname === itemPath || (itemPath === '/social' && /^\/(post|profile)\//.test(safePathname)) || NAV_PARENTS[safePathname] === itemPath || (itemPath !== '/dashboard' && safePathname.startsWith(itemPath + '/'));
                return (
                  <Link
                    key={item.href}
                    href={item.href as Route}
                    data-ink={NAV_INK[item.href] ?? 'yesil'}
                    aria-current={isActive ? 'page' : undefined}
                    aria-label={item.label}
                    title={!isSidebarOpen ? item.label : undefined}
                    onClick={() => {
                      if (window.innerWidth < 768) setSidebarOpen(false);
                    }}
                  >
                    <Icon aria-hidden size={20} strokeWidth={1.7} />
                    {isSidebarOpen && <span className="truncate">{item.label}</span>}
                    {isSidebarOpen && (item.label === 'Noblerai' || item.label === 'Web sitem') && <small>Beta</small>}
                    <LinkProgress />
                  </Link>
                );
              })}
            </section>
          ))}
        </nav>

        <div className="side-foot">
          <UserMenu
            expanded={isSidebarOpen}
            path={safePathname}
            onNavigate={() => {
              if (window.innerWidth < 768) setSidebarOpen(false);
            }}
          />
        </div>
      </div>
    </aside></>
  );
}
