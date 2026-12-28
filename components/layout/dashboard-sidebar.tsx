'use client';

import { useEffect, useRef, type KeyboardEvent } from 'react';
import { useGuest, WorkspaceLink as Link } from '@/components/guest/context';
import { usePathname } from 'next/navigation';
import { LinkProgress } from './link-progress';
import type { Route } from 'next';
import { Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { MyAvatar } from '@/components/personalization/user-avatar';
import { usePersonalization } from '@/components/personalization/provider';
import { NAV_PARENTS, personalNav } from './workspace-nav';
import { useUiStore } from '@/store/ui-store';
import { ThemeToggle } from '@/components/ui/theme-toggle';
import { Logo } from '@/components/brand/Logo';
import { cn } from '@/lib/utils';

export function DashboardSidebar() {
  const { isSidebarOpen, toggleSidebar, setSidebarOpen } = useUiStore();
  const pathname = usePathname();
  const guest = useGuest();
  const { account, settings } = usePersonalization();
  const navGroups = personalNav(settings, !guest);
  const safePathname = guest?.path ?? pathname ?? '';
  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 767px)');
    // Mobilde menü kapalı başlar; masaüstünde kayıtlı daraltma tercihi uygulanır.
    const apply = () => setSidebarOpen(mobile.matches ? false : !useUiStore.getState().sidebarCollapsed);
    if (useUiStore.persist.hasHydrated()) apply();
    else void Promise.resolve(useUiStore.persist.rehydrate()).then(apply);
    mobile.addEventListener('change', apply);
    return () => mobile.removeEventListener('change', apply);
  }, [setSidebarOpen, safePathname]);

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
    const items = [...event.currentTarget.querySelectorAll<HTMLElement>('a[href],button:not(:disabled),select,input,summary')].filter(
      // Kapalı "Görünüm" bölümündeki alanlar sekme sırasında değildir.
      (item) => item.getClientRects().length && (item.tagName === 'SUMMARY' || !item.closest('details:not([open])')),
    );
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
    {isSidebarOpen && <button type="button" aria-label="Menüyü kapat" className="fixed inset-0 z-[29] bg-black/35 md:hidden" onClick={closeDrawer}/>}
    <aside id="workspace-sidebar" ref={drawer}
      onKeyDown={drawerKeys}
      className={cn(
        // Genişlik geçişinde içerik sıkışmaz, kenardan kırpılır (clip, sticky davranışını bozmaz).
        'relative !z-30 self-stretch shrink-0 border-r md:overflow-x-clip motion-safe:transition-[width] duration-200',
        'border-[var(--sidebar-border,var(--border))]',
        '[background:linear-gradient(180deg,var(--sidebar-bg-1,var(--surface))_0%,var(--sidebar-bg-2,color-mix(in_srgb,var(--surface),var(--bg)_20%))_100%)]',
        isSidebarOpen
          ? 'max-md:!fixed max-md:inset-y-0 max-md:left-0 max-md:w-[min(85vw,300px)] max-md:shadow-2xl md:w-[var(--sidebar-width)]'
          : 'hidden md:block md:w-[var(--sidebar-collapsed-width)]',
      )}
    >
      <div className={cn('app-glass-sidebar sticky top-0 flex h-[100dvh] max-h-[100dvh] min-h-0 flex-col overflow-hidden', isSidebarOpen && 'md:w-[calc(var(--sidebar-width)-1px)]')}>
        {/* Dekoratif katmanlar */}
        <div className="pointer-events-none absolute inset-0 opacity-70 [background:radial-gradient(80%_40%_at_0%_0%,var(--sidebar-glow-1,color-mix(in_srgb,var(--primary),transparent_82%))_0%,transparent_60%),radial-gradient(70%_35%_at_100%_15%,var(--sidebar-glow-2,color-mix(in_srgb,var(--accent),transparent_86%))_0%,transparent_60%)]" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-48 opacity-70 [background:linear-gradient(180deg,transparent_0%,color-mix(in_srgb,var(--sidebar-bg-2,var(--surface)),var(--primary)_8%)_100%)]" />

        <div className="relative z-10 flex min-h-0 flex-1 flex-col">
          {/* Header */}
          <div
            className={cn(
              'relative shrink-0 border-b border-[var(--sidebar-border,var(--border))]',
              'bg-[color-mix(in_srgb,var(--sidebar-bg-1,var(--surface)),white_5%)]/90 backdrop-blur-sm',
              isSidebarOpen ? 'h-20 px-[var(--sidebar-shell-padding)]' : 'h-20 px-2',
            )}
          >
            <div
              className={cn(
                'flex h-full items-center',
                isSidebarOpen ? 'justify-between' : 'flex-col justify-center gap-1',
              )}
            >
              <div className={cn('min-w-0', !isSidebarOpen && 'hidden')}>
                <Link href="/" aria-label="Lexlieu" className="flex items-center gap-2 font-serif text-2xl">
                  <Logo alt="" width={40} height={40} />
                  Lexlieu
                </Link>
              </div>

              {!isSidebarOpen ? (
                <div className="flex h-9 w-9 items-center justify-center">
                  <Link href="/" aria-label="Lexlieu"><Logo alt="" width={36} height={36} className="h-8 w-8" /></Link>
                </div>
              ) : null}

              <button
                type="button"
                aria-expanded={isSidebarOpen}
                aria-label={isSidebarOpen ? 'Kenar çubuğunu daralt' : 'Kenar çubuğunu genişlet'}
                onClick={() => (window.innerWidth < 768 ? closeDrawer() : toggleSidebar())}
                title={isSidebarOpen ? 'Kenar çubuğunu daralt' : 'Kenar çubuğunu genişlet'}
                className={cn(
                  'inline-flex items-center justify-center rounded-xl border transition-all duration-200',
                  'border-[var(--sidebar-border,var(--border))]',
                  'bg-[color-mix(in_srgb,var(--sidebar-bg-1,var(--surface)),white_6%)]',
                  'text-[var(--sidebar-muted,var(--secondary))]',
                  'hover:bg-[var(--sidebar-hover,color-mix(in_srgb,var(--surface),var(--primary)_8%))] hover:text-[var(--sidebar-text,var(--text))]',
                  'shadow-[0_6px_20px_-16px_rgba(0,0,0,0.35)]',
                  !isSidebarOpen ? 'min-h-[30px] min-w-[30px]' : 'min-h-[34px] min-w-[34px]',
                )}
              >
                {isSidebarOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* NAV */}
          <nav
            className={cn(
              'min-h-0 flex-1 overflow-y-auto overscroll-contain py-3 pr-1 [scrollbar-gutter:stable]',
              isSidebarOpen ? 'pb-24' : 'pb-12',
            )}
          >
            {navGroups.map((group) => (
              <section
                key={group.label}
                className={cn(
                  'mb-3',
                  isSidebarOpen
                    ? 'mx-2 rounded-2xl border border-[color-mix(in_srgb,var(--sidebar-border,var(--border)),white_6%)] bg-[color-mix(in_srgb,var(--sidebar-bg-1,var(--surface)),white_4%)] p-1.5 shadow-[0_12px_24px_-22px_rgba(0,0,0,0.35)]'
                    : 'mx-1',
                )}
              >
                {isSidebarOpen ? (
                  <p className="px-2.5 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--sidebar-muted,var(--secondary))]">
                    {group.label}
                  </p>
                ) : null}

                <div className="space-y-1">
                  {group.items.map((item) => {

                    const Icon = item.icon;
                    const [itemPath] = item.href.split('?');
                    const isActive =
                      safePathname === itemPath || NAV_PARENTS[safePathname] === itemPath || (itemPath !== '/dashboard' && safePathname.startsWith(itemPath + '/'));

                    return (
                      <Link
                        key={item.href}
                        aria-current={isActive ? 'page' : undefined}
                        aria-label={item.label}
                        onClick={() => {
                          if (window.innerWidth < 768) setSidebarOpen(false);
                        }}
                        href={item.href as Route}
                        title={!isSidebarOpen ? item.label : undefined}
                        className={cn(
                          'group relative flex items-center overflow-hidden border transition-all duration-200',
                          isSidebarOpen
                            ? 'rounded-2xl px-[var(--sidebar-item-px)] py-[var(--sidebar-item-py)]'
                            : 'mx-auto h-12 w-12 justify-center rounded-2xl',
                          isActive
                            ? [
                                'border-[var(--sidebar-active-border,color-mix(in_srgb,var(--primary),white_20%))]',
                                'bg-[var(--sidebar-active-bg,color-mix(in_srgb,var(--primary),transparent_90%))]',
                                'text-[var(--sidebar-active-text,var(--primary))]',
                                'shadow-[0_10px_25px_-20px_var(--primary)]',
                              ]
                            : [
                                'border-transparent',
                                'text-[var(--sidebar-muted,var(--secondary))]',
                                'hover:border-[color-mix(in_srgb,var(--sidebar-border,var(--border)),var(--primary)_18%)]',
                                'hover:bg-[var(--sidebar-hover,color-mix(in_srgb,var(--surface),var(--primary)_8%))]',
                                'hover:text-[var(--sidebar-text,var(--text))]',
                              ],
                        )}
                      >
                        {isSidebarOpen && (
                          <span
                            className={cn(
                              'pointer-events-none absolute bottom-2 left-0 top-2 w-[3px] rounded-r-full transition-opacity',
                              isActive ? 'bg-[var(--primary)] opacity-100' : 'opacity-0',
                            )}
                          />
                        )}

                        <span
                          className={cn(
                            'pointer-events-none absolute inset-x-2 top-0 h-8 rounded-full blur-xl transition-opacity',
                            isActive
                              ? 'opacity-50 [background:radial-gradient(closest-side,var(--primary),transparent)]'
                              : 'opacity-0',
                          )}
                        />

                        <Icon
                          className={cn(
                            'relative z-[1] flex-shrink-0 transition-transform duration-200',
                            isSidebarOpen ? 'h-4 w-4' : 'h-5 w-5',
                            !isActive && 'group-hover:scale-[1.04]',
                          )}
                        />

                        {isSidebarOpen ? <span className="relative z-[1] truncate text-sm">{item.label}{item.label==='Noblerai'&&<small className="ml-2 rounded border px-1">Beta</small>}</span> : null}
                        <LinkProgress />
                      </Link>
                    );
                  })}
                </div>
              </section>
            ))}
          </nav>

          {/* Footer / Theme Dock */}
          <div
            className={cn(
              'max-h-[30dvh] overflow-y-auto shrink-0 border-t border-[var(--sidebar-border,var(--border))]',
              'bg-[color-mix(in_srgb,var(--sidebar-bg-1,var(--surface)),var(--bg)_10%)]/95 backdrop-blur-sm',
              // collapsed modda footer içeriği merkezde
              isSidebarOpen ? 'space-y-2 p-3' : 'flex flex-col items-center gap-2 p-2',
            )}
          >
            {(!guest || guest.signedIn) && (
              <Link
                href="/dashboard/profile"
                aria-label="Profilim"
                title={isSidebarOpen ? undefined : 'Profilim'}
                className="flex min-w-0 items-center gap-2.5 rounded-xl p-1 text-sm text-[var(--sidebar-text,var(--text))] hover:bg-[var(--sidebar-hover,color-mix(in_srgb,var(--surface),var(--primary)_8%))]"
              >
                <MyAvatar />
                {isSidebarOpen && <span className="truncate font-medium">{account?.name || 'Profilim'}</span>}
              </Link>
            )}
            <div
              className={cn(
                'rounded-2xl border border-[color-mix(in_srgb,var(--sidebar-border,var(--border)),white_8%)]',
                'bg-[color-mix(in_srgb,var(--sidebar-bg-1,var(--surface)),white_6%)]',
                'shadow-[0_16px_30px_-24px_rgba(0,0,0,0.45)]',
                // collapsed modda sabit kare dock + tam merkez
                isSidebarOpen ? 'p-2.5' : 'h-14 w-14 p-0 flex items-center justify-center',
              )}
            >
              {isSidebarOpen ? (
                <details><summary className="cursor-pointer text-sm">Görünüm</summary><ThemeToggle /></details>
              ) : (
                <ThemeToggle
                  compact
                  className="grid h-10 w-10 min-h-[40px] min-w-[40px] place-items-center p-0 leading-none align-middle -translate-y-px"
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </aside></>
  );
}
