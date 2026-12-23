'use client';

import { useId, useMemo, useState } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { describeError } from '../hooks/errors';
import { useDocumentLink } from '../hooks/use-document-source';
import { messages } from '../messages';
import { CATEGORY_ORDER, POPULAR_FIRST, searchTools, type ToolCategory, type ToolDefinition } from '../registry';
import { categoryTone, errorBox, focusRing, infoBox, mutedText, onPrimary } from './styles';

const t = messages.grid;

const card =
  'flex h-full flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--main-border,var(--border))] bg-[var(--surface)] p-4 text-left sm:p-5';

/** Belgeyle açılınca yalnızca PDF alan araçlar listelenir. */
const PDF_TOOLS = POPULAR_FIRST.filter((tool) => tool.accepts === 'pdf');

function ToolCard({ tool, query }: { tool: ToolDefinition; query: string }) {
  const Icon = tool.icon;
  const body = (
    <>
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-sm)]" style={categoryTone[tool.category]}>
        <Icon className="h-6 w-6" aria-hidden />
      </span>
      <span className="min-w-0 space-y-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[var(--main-text,var(--text))]">{tool.name}</span>
          {tool.status === 'soon' ? <Badge variant="muted">{t.soon}</Badge> : null}
        </span>
        <span className={cn('block text-sm', mutedText)}>{tool.description}</span>
      </span>
    </>
  );
  if (tool.status !== 'active') return <div className={cn(card, 'opacity-60')}>{body}</div>;
  return (
    <Link
      href={`/tools/arac-sihirbazi/${tool.slug}${query}` as Route}
      className={cn(card, 'transition-[border-color,box-shadow] hover:border-[var(--primary)] hover:shadow-[var(--shadow-elev-1)]', focusRing)}
    >
      {body}
    </Link>
  );
}

export function ToolGrid() {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<ToolCategory | null>(null);
  const statusId = useId();
  const link = useDocumentLink();
  const available = link.query ? PDF_TOOLS : POPULAR_FIRST;
  const searching = query.trim().length > 0;
  const results = useMemo(
    () => (query.trim() ? searchTools(query, available) : category ? available.filter((tool) => tool.category === category) : available),
    [query, category, available],
  );
  const filters = [null, ...CATEGORY_ORDER.filter((item) => available.some((tool) => tool.category === item))];

  return (
    <div className="space-y-6">
      {link.source === 'invalid' ? (
        <p role="alert" className={errorBox}>
          {describeError({ code: 'DOC_BAD_LINK' })}
        </p>
      ) : link.query ? (
        <p className={cn(infoBox, 'text-center')}>{t.fromDocument}</p>
      ) : null}
      <div className="mx-auto max-w-md">
        <div className="relative">
          <Search className={cn('pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2', mutedText)} aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(event) => {
              // Arama bütün araçlarda yapılır; seçili tür sonucu gizlemesin.
              setQuery(event.target.value);
              setCategory(null);
            }}
            placeholder={t.searchPlaceholder}
            aria-label={t.searchLabel}
            aria-describedby={statusId}
            className={cn(
              'min-h-[48px] w-full !rounded-full border border-[var(--main-border,var(--border))] bg-[var(--surface)] py-2 !pl-11 pr-4 text-sm',
              focusRing,
            )}
          />
        </div>
        <p id={statusId} className="sr-only" aria-live="polite">
          {searching ? t.resultCount(results.length) : ''}
        </p>
      </div>

      {/* Telefonda tek satırda yana kayar; geniş ekranda ortalanır. */}
      <div role="group" aria-label={t.filterLabel} className="-mx-1 flex gap-2 overflow-x-auto px-1 py-1 md:flex-wrap md:justify-center md:overflow-visible">
        {filters.map((item) => {
          const active = !searching && item === category;
          return (
            <button
              key={item ?? 'hepsi'}
              type="button"
              aria-pressed={active}
              onClick={() => {
                setCategory(item);
                setQuery('');
              }}
              className={cn(
                'min-h-[44px] shrink-0 whitespace-nowrap !rounded-full border px-4 text-sm font-medium transition-colors',
                active
                  ? cn('border-[var(--primary)] bg-[var(--primary)]', onPrimary)
                  : 'border-[var(--main-border,var(--border))] bg-[var(--surface)] text-[var(--main-text,var(--text))] hover:border-[var(--primary)]',
                focusRing,
              )}
            >
              {item ? t.categories[item] : t.all}
            </button>
          );
        })}
      </div>

      {results.length === 0 ? (
        <p className={cn('text-center', mutedText)}>{t.empty}</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-4">
          {results.map((tool) => (
            <li key={tool.slug}>
              <ToolCard tool={tool} query={link.query} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
