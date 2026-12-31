'use client';

import { createPortal } from 'react-dom';
import { useCallback, useEffect, useRef, useState, type ElementType } from 'react';
import { useGuest } from '@/components/guest/context';
import { useRouter } from 'next/navigation';
import type { Route } from 'next';
import { ArrowRight, Briefcase, Search, Users, Wallet, X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useDebounced } from '@/lib/use-debounced';
import { fetchDashboardCases } from '@/lib/queries';
import { NAV_GROUPS, OFFICE_ONLY } from '@/components/layout/workspace-nav';
import { isAracSihirbaziEnabled } from '@/lib/arac-sihirbazi/flag';
import { ARAC_SIHIRBAZI_NAV_LABEL } from '@/lib/arac-sihirbazi/nav-item';
import { leavePage } from '@/lib/navigation-guard';
import { cn } from '@/lib/utils';

interface CommandItem {
  id: string;
  label: string;
  description?: string;
  href: string;
  icon: ElementType;
  group: string;
  keywords: string[];
}

const COMMAND_ITEMS: CommandItem[] = NAV_GROUPS.flatMap((group) =>
  group.items.map((item) => ({
    ...item,
    id: item.href,
    group: group.label,
    keywords: [item.href, ...(item.href === '/dashboard' ? ['panel', 'özet'] : []), ...(item.href === '/dashboard/trash' ? ['silinenler', 'silinen', 'geri al'] : []), ...(item.href === '/tools/sure-hesaplayici' ? ['süre hesaplayıcı', 'tebliğ', 'itiraz', 'istinaf', 'temyiz', 'adli tatil', 'son gün'] : [])],
  })),
);
COMMAND_ITEMS.push({id:'tahsilat',label:'Çalışma ve Tahsilat',icon:Wallet,group:'Çalışma Alanı',keywords:['zaman','ücret','masraf','ödeme','fatura'],href:'/dashboard/time-billing'});
COMMAND_ITEMS.push({id:'ask',label:"Noblerai’ye sor",icon:Search,group:'Araçlar',keywords:['hukuk','soru'],href:'/tools/hukuk-ai'});
function normalizeSearch(value: string) {
  return value
    .toLocaleLowerCase('tr')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replaceAll('ı', 'i');
}
function filterItems(query: string) {
  const term = normalizeSearch(query.trim());
  return COMMAND_ITEMS.filter((item) => normalizeSearch([item.label, ...item.keywords].join(' ')).includes(term));
}

function groupItems(items: CommandItem[]): Record<string, CommandItem[]> {
  return items.reduce<Record<string, CommandItem[]>>((acc, item) => {
    if (!acc[item.group]) {
      acc[item.group] = [];
    }
    acc[item.group].push(item);
    return acc;
  }, {});
}

/** Büronun dosya ve müvekkilleri; birinin aranamaması ötekinin sonucunu gizlemez. */
async function findRecords(term: string): Promise<{ items: CommandItem[]; failed: boolean }> {
  const [cases, clients] = await Promise.allSettled([
    fetchDashboardCases({ query: term, pageSize: 6, itemsOnly: true }),
    fetch('/api/dashboard/clients?query=' + encodeURIComponent(term), { cache: 'no-store' }).then(async (response) => {
      if (!response.ok) throw new Error();
      return ((await response.json()) as { clients?: Array<{ id: string; fullName: string | null; email: string | null; fileNo: string | null }> }).clients ?? [];
    }),
  ]);
  return {
    failed: cases.status === 'rejected' || clients.status === 'rejected',
    items: [
      ...(cases.status === 'fulfilled' ? cases.value.items : []).map((file) => ({
        id: 'dosya-' + file.id,
        label: file.title,
        description: [file.caseCode, file.fileNo, file.clientName].filter(Boolean).join(' · '),
        href: '/dashboard/cases/' + file.id,
        icon: Briefcase,
        group: 'Dosyalar',
        keywords: [],
      })),
      ...(clients.status === 'fulfilled' ? clients.value.slice(0, 6) : []).map((client) => ({
        id: 'muvekkil-' + client.id,
        label: client.fullName ?? client.email ?? 'Adsız müvekkil',
        description: [client.fileNo, client.email].filter(Boolean).join(' · '),
        href: '/dashboard/clients/' + client.id,
        icon: Users,
        group: 'Müvekkiller',
        keywords: [],
      })),
    ],
  };
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const router = useRouter();
  const guest = useGuest();
  const inputRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const term = useDebounced(query.trim(), 250);
  const records = useQuery({
    queryKey: ['palette-records', term],
    enabled: open && !guest && term.length >= 2,
    staleTime: 30_000,
    queryFn: () => findRecords(term),
  });
  // PDF araçlarının listesi yalnızca palet açılınca yüklenir; her sayfanın paketi büyümesin.
  const [findTools, setFindTools] = useState<((query: string) => CommandItem[]) | null>(null);
  useEffect(() => {
    if (!open || findTools || !isAracSihirbaziEnabled) return;
    let current = true;
    import('@/lib/arac-sihirbazi/registry')
      .then(({ searchTools }) => {
        if (!current) return;
        setFindTools(() => (value: string) =>
          searchTools(value)
            .slice(0, 6)
            .map((tool) => ({ id: tool.slug, label: tool.name, description: tool.description, href: `/tools/arac-sihirbazi/${tool.slug}`, icon: tool.icon as ElementType, group: ARAC_SIHIRBAZI_NAV_LABEL, keywords: [] })),
        );
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [open, findTools]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((previous) => !previous);
      }
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    if (!open) {
      return;
    }

    const opener = document.activeElement;
    setQuery('');
    setActive(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => {
      window.clearTimeout(timer);
      requestAnimationFrame(() => {
        if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
      });
    };
  }, [open]);

  useEffect(() => {
    if (open) document.getElementById(`palet-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const handleSelect = useCallback(
    (href: string) => {
      setOpen(false);
      leavePage(() => {
        if (guest) location.assign(href);
        else router.push(href as Route);
      });
    },
    [router, guest],
  );

  if (!open) {
    return null;
  }

  const matches =
    guest && query.trim()
      ? guest
          .files()
          .filter((f) => normalizeSearch([f.title, f.clientName, f.caseCode, f.fileNo].join(' ')).includes(normalizeSearch(query.trim())))
          .map((f) => ({
            id: f.id,
            href: '/dashboard/cases/' + f.id,
            label: f.title,
            description: [f.caseCode, f.clientName].filter(Boolean).join(' · '),
            icon: Search,
            keywords: [],
            group: 'Dosya sonuçları',
          }))
      : query.trim().length >= 2
        ? (records.data?.items ?? [])
        : [];
  const searching = !guest && query.trim().length >= 2 && (records.isFetching || term !== query.trim());
  const filtered = [...matches, ...filterItems(query).filter((item) => !guest || !OFFICE_ONLY.includes(item.href)), ...(query.trim() && findTools ? findTools(query) : [])];
  const grouped = groupItems(filtered);
  // Oklar ekrandaki sırayı izler; sonuçlar gruplanarak gösterilir.
  const ordered = Object.values(grouped).flat();
  const selected = Math.min(active, ordered.length - 1);

  function onKeys(event: React.KeyboardEvent) {
    if (event.key === 'Tab') {
      // Odak pencerede kalır.
      const stops = Array.from(boxRef.current?.querySelectorAll<HTMLElement>('input,button:not([tabindex="-1"])') ?? []);
      const at = stops.indexOf(document.activeElement as HTMLElement);
      event.preventDefault();
      stops[(at + (event.shiftKey ? -1 : 1) + stops.length) % stops.length]?.focus();
      return;
    }
    if (event.target !== inputRef.current || !ordered.length || event.nativeEvent.isComposing) return;
    const next = { ArrowDown: selected + 1, ArrowUp: selected - 1 }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      setActive((next + ordered.length) % ordered.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      handleSelect(ordered[selected].href);
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-3"
      onClick={() => setOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="Arama"
      onKeyDown={onKeys}
    >
      <div className="absolute inset-0 bg-black/50 backdrop-blur-[3px]" />

      <div
        ref={boxRef}
        className={cn(
          'relative z-10 mx-4 w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-[var(--radius-md)] border border-[var(--main-border,var(--border))]',
          'bg-[color-mix(in_srgb,var(--main-surface-3,var(--surface)),transparent_2%)] shadow-[var(--shadow-elev-3)] backdrop-blur-[var(--blur-heavy)]',
          'animate-fade-in-scale',
        )}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[var(--main-border,var(--border))] px-4 py-3">
          <Search className="h-4 w-4 flex-shrink-0 text-[var(--main-muted,var(--secondary))]" />
          <input aria-label="Sayfa, dosya veya müvekkil ara"
            role="combobox"
            aria-expanded={ordered.length > 0}
            aria-controls="palet-sonuclar"
            aria-autocomplete="list"
            aria-activedescendant={ordered.length ? `palet-${selected}` : undefined}
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            placeholder="Sayfa, dosya veya müvekkil ara..."
            className="flex-1 bg-transparent text-sm text-[var(--main-text,var(--text))] placeholder:text-[var(--main-muted,var(--secondary))] outline-none"
          />
          {query ? (
            <button
              type="button"
              aria-label="Aramayı temizle"
              onClick={() => {
                setQuery('');
                setActive(0);
                inputRef.current?.focus();
              }}
              className="text-[var(--main-muted,var(--secondary))] transition-colors hover:text-[var(--main-text,var(--text))]"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
          <kbd className="hidden rounded border border-[var(--main-border,var(--border))] px-1.5 py-0.5 text-[10px] text-[var(--main-muted,var(--secondary))] sm:inline-flex">
            ESC
          </kbd>
        </div>

        <div id="palet-sonuclar" role="listbox" aria-label="Sonuçlar" className="max-h-[62vh] overflow-y-auto py-2">
          {searching && <p role="status" className="px-4 py-2 text-sm text-[var(--secondary)]">Dosya ve müvekkiller aranıyor…</p>}
          {!searching && records.data?.failed && <p role="status" className="px-4 py-2 text-sm text-[var(--secondary)]">Dosya veya müvekkillerin bir bölümü aranamadı.</p>}
          {filtered.length === 0 ? (
            !searching && <p role="status" className="px-4 py-7 text-center text-sm text-[var(--secondary)]">Sonuç bulunamadı.</p>
          ) : (
            Object.entries(grouped).map(([group, items]) => (
              <div key={group} role="group" aria-label={group}>
                <p aria-hidden="true" className="px-4 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wider text-[var(--main-muted,var(--secondary))]">
                  {group}
                </p>
                {items.map((item) => {
                  const Icon = item.icon;
                  const at = ordered.indexOf(item);
                  return (
                    <button
                      key={item.id}
                      id={`palet-${at}`}
                      type="button"
                      role="option"
                      aria-selected={at === selected}
                      tabIndex={-1}
                      onMouseMove={() => setActive(at)}
                      onClick={() => handleSelect(item.href)}
                      className={cn(
                        'group flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors',
                        'hover:bg-[color-mix(in_srgb,var(--main-surface-2,var(--surface)),var(--primary)_10%)]',
                        at === selected &&
                          'bg-[color-mix(in_srgb,var(--main-surface-2,var(--surface)),var(--primary)_14%)] shadow-[inset_3px_0_0_var(--primary)]',
                      )}
                    >
                      <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-[var(--radius-xs)] border border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-surface-3,var(--surface)),transparent_4%)]">
                        <Icon className="h-4 w-4 text-[var(--main-muted,var(--secondary))] group-hover:text-[var(--primary)]" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-[var(--main-text,var(--text))]">{item.label}</p>
                        {item.description ? (
                          <p className="truncate text-xs text-[var(--main-muted,var(--secondary))]">
                            {item.description}
                          </p>
                        ) : null}
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 text-[var(--main-muted,var(--secondary))] opacity-0 transition-opacity group-hover:opacity-100" />
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        <div className="border-t border-[var(--main-border,var(--border))] px-4 py-2 text-[10px] text-[var(--main-muted,var(--secondary))]">
          ↑ ↓ ile gezin · Enter ile aç · Esc ile kapat
        </div>
      </div>
    </div>, document.body
  );
}

export function CommandPaletteTrigger({ className }: { className?: string }) {
  const [mac, setMac] = useState(false);
  useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform)), []);
  return (
    <button
      type="button"
      onClick={() => {
        document.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'k',
            ctrlKey: true,
            bubbles: true,
          }),
        );
      }}
      aria-haspopup="dialog"
      aria-label="Ara"
      className={cn(
        'inline-flex min-h-[38px] max-md:min-h-11 max-md:min-w-11 justify-center items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))]',
        'bg-[color-mix(in_srgb,var(--main-surface-3,var(--surface)),transparent_4%)] px-3 py-2 text-sm text-[var(--main-muted,var(--secondary))] shadow-[var(--shadow-elev-0)] transition-colors',
        'hover:bg-[color-mix(in_srgb,var(--main-surface-2,var(--surface)),var(--primary)_8%)] hover:text-[var(--main-text,var(--text))]',
        className,
      )}
    >
      <Search className="h-3.5 w-3.5" />
      <span className="hidden md:inline">Ara...</span>
      <kbd className="hidden rounded border border-[var(--main-border,var(--border))] px-1.5 py-0.5 text-[10px] md:inline-flex">
        {mac ? '⌘K' : 'Ctrl+K'}
      </kbd>
    </button>
  );
}
