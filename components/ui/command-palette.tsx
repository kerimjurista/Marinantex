'use client';

import { createPortal } from 'react-dom';
import { useCallback, useEffect, useRef, useState, type ElementType } from 'react';
import { useGuest } from '@/components/guest/context';
import { useRouter } from 'next/navigation';
import type { Route } from 'next';
import { ArrowRight, Search, X } from 'lucide-react';
import { NAV_GROUPS } from '@/components/layout/workspace-nav';
import { isAracSihirbaziEnabled } from '@/lib/arac-sihirbazi/flag';
import { ARAC_SIHIRBAZI_NAV_LABEL } from '@/lib/arac-sihirbazi/nav-item';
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
    keywords: [item.href, ...(item.href === '/dashboard' ? ['panel', 'özet'] : [])],
  })),
);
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

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const router = useRouter();
  const guest = useGuest();
  const inputRef = useRef<HTMLInputElement>(null);
  // PDF araçlarının listesi yalnızca palet açılınca yüklenir; her sayfanın paketi büyümesin.
  const [findTools, setFindTools] = useState<((query: string) => CommandItem[]) | null>(null);
  useEffect(() => {
    if (!open || findTools || guest || !isAracSihirbaziEnabled) return;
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
  }, [open, findTools, guest]);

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

    setQuery('');
    window.setTimeout(() => inputRef.current?.focus(), 30);
  }, [open]);

  const handleSelect = useCallback(
    (href: string) => {
      setOpen(false);
      if (guest) location.assign(href);
      else router.push(href as Route);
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
          .filter((f) => normalizeSearch(f.title + ' ' + f.clientName).includes(normalizeSearch(query.trim())))
          .map((f) => ({
            id: f.id,
            href: '/dashboard/cases/' + f.id,
            label: f.title,
            description: f.clientName || '',
            icon: Search,
            keywords: [],
            group: 'Dosya sonuçları',
          }))
      : [];
  const filtered = [...matches, ...filterItems(query), ...(query.trim() && findTools ? findTools(query) : [])];
  const grouped = groupItems(filtered);

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-3"
      onClick={() => setOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="Komut paleti"
    >
      <div className="absolute inset-0 bg-black/50 backdrop-blur-[3px]" />

      <div
        className={cn(
          'relative z-10 mx-4 w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-[var(--radius-md)] border border-[var(--main-border,var(--border))]',
          'bg-[color-mix(in_srgb,var(--main-surface-3,var(--surface)),transparent_2%)] shadow-[var(--shadow-elev-3)] backdrop-blur-[var(--blur-heavy)]',
          'animate-fade-in-scale',
        )}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[var(--main-border,var(--border))] px-4 py-3">
          <Search className="h-4 w-4 flex-shrink-0 text-[var(--main-muted,var(--secondary))]" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Sayfa veya özellik ara..."
            className="flex-1 bg-transparent text-sm text-[var(--main-text,var(--text))] placeholder:text-[var(--main-muted,var(--secondary))] focus:outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-[var(--main-muted,var(--secondary))] transition-colors hover:text-[var(--main-text,var(--text))]"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
          <kbd className="hidden rounded border border-[var(--main-border,var(--border))] px-1.5 py-0.5 text-[10px] text-[var(--main-muted,var(--secondary))] sm:inline-flex">
            ESC
          </kbd>
        </div>

        <div className="max-h-[62vh] overflow-y-auto py-2">
          {filtered.length === 0 ? (
            <p className="px-4 py-7 text-center text-sm text-[var(--secondary)]">Sonuç bulunamadı.</p>
          ) : (
            Object.entries(grouped).map(([group, items]) => (
              <div key={group}>
                <p className="px-4 pb-1 pt-3 text-[10px] font-semibold uppercase tracking-wider text-[var(--main-muted,var(--secondary))]">
                  {group}
                </p>
                {items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelect(item.href)}
                      className={cn(
                        'group flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors',
                        'hover:bg-[color-mix(in_srgb,var(--main-surface-2,var(--surface)),var(--primary)_10%)]',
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
          Ctrl/Cmd + K ile aç · Esc ile kapat
        </div>
      </div>
    </div>, document.body
  );
}

export function CommandPaletteTrigger({ className }: { className?: string }) {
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
      className={cn(
        'inline-flex min-h-[38px] items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))]',
        'bg-[color-mix(in_srgb,var(--main-surface-3,var(--surface)),transparent_4%)] px-3 py-2 text-sm text-[var(--main-muted,var(--secondary))] shadow-[var(--shadow-elev-0)] transition-colors',
        'hover:bg-[color-mix(in_srgb,var(--main-surface-2,var(--surface)),var(--primary)_8%)] hover:text-[var(--main-text,var(--text))]',
        className,
      )}
    >
      <Search className="h-3.5 w-3.5" />
      <span className="hidden md:inline">Ara...</span>
      <kbd className="hidden rounded border border-[var(--main-border,var(--border))] px-1.5 py-0.5 text-[10px] md:inline-flex">
        Ctrl+K
      </kbd>
    </button>
  );
}
