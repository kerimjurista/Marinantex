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
import { CATEGORY_ORDER, searchTools, TOOLS, type ToolDefinition } from '../registry';
import { errorBox, focusRing, iconTile, infoBox, mutedText } from './styles';

const t = messages.grid;

const card =
  'flex h-full items-start gap-3 rounded-[var(--radius-md)] border border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-surface-3,var(--surface)),transparent_4%)] p-4 text-left shadow-[var(--shadow-elev-0)]';

/** Belgeyle açılınca yalnızca PDF alan araçlar listelenir. */
const PDF_TOOLS = TOOLS.filter((tool) => tool.accepts === 'pdf');

/** Kategori yalnızca arama sonucunda yazar; normal görünümde başlık zaten söyler. */
function ToolCard({ tool, query, showCategory = false }: { tool: ToolDefinition; query: string; showCategory?: boolean }) {
  const Icon = tool.icon;
  const body = (
    <>
      <span className={cn(iconTile, 'h-10 w-10')}>
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1 space-y-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[var(--main-text,var(--text))]">{tool.name}</span>
          {tool.status === 'soon' ? <Badge variant="muted">{t.soon}</Badge> : null}
        </span>
        <span className={cn('block text-sm', mutedText)}>{tool.description}</span>
        {showCategory ? (
          <Badge variant="outline" className="mt-1">
            {t.categories[tool.category]}
          </Badge>
        ) : null}
      </span>
    </>
  );
  if (tool.status !== 'active') {
    return (
      <div className={cn(card, 'opacity-60')}>
        {body}
      </div>
    );
  }
  return (
    <Link
      href={`/tools/arac-sihirbazi/${tool.slug}${query}` as Route}
      className={cn(card, 'transition-[border-color,box-shadow] hover:border-[color-mix(in_srgb,var(--primary),var(--main-border,var(--border))_50%)] hover:shadow-[var(--shadow-elev-1)]', focusRing)}
    >
      {body}
    </Link>
  );
}

export function ToolGrid() {
  const [query, setQuery] = useState('');
  const inputId = useId();
  const statusId = useId();
  const link = useDocumentLink();
  const results = useMemo(() => searchTools(query, link.query ? PDF_TOOLS : TOOLS), [query, link.query]);
  const searching = query.trim().length > 0;

  return (
    <div className="space-y-6">
      {link.source === 'invalid' ? (
        <p role="alert" className={errorBox}>
          {describeError({ code: 'DOC_BAD_LINK' })}
        </p>
      ) : link.query ? (
        <p className={infoBox}>{t.fromDocument}</p>
      ) : null}
      <div className="max-w-xl space-y-1">
        <label htmlFor={inputId} className="text-sm font-medium">
          {t.searchLabel}
        </label>
        <div className="relative">
          <Search className={cn('pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2', mutedText)} aria-hidden />
          <input
            id={inputId}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t.searchPlaceholder}
            aria-describedby={statusId}
            className={cn(
              'min-h-[44px] w-full rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] bg-[var(--main-surface-3,var(--surface))] py-2 pl-9 pr-3 text-sm',
              focusRing,
            )}
          />
        </div>
        <p id={statusId} className={cn('text-xs', mutedText)} aria-live="polite">
          {searching ? t.resultCount(results.length) : ''}
        </p>
      </div>

      {searching ? (
        results.length === 0 ? (
          <p className={mutedText}>{t.empty}</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {results.map((tool) => (
              <li key={tool.slug}>
                <ToolCard tool={tool} query={link.query} showCategory />
              </li>
            ))}
          </ul>
        )
      ) : (
        CATEGORY_ORDER.map((category) => {
          const tools = results.filter((tool) => tool.category === category);
          if (tools.length === 0) return null;
          return (
            <section key={category} aria-labelledby={`kategori-${category}`} className="space-y-3">
              <h2 id={`kategori-${category}`} className="text-base font-semibold">
                {t.categories[category]}
              </h2>
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {tools.map((tool) => (
                  <li key={tool.slug}>
                    <ToolCard tool={tool} query={link.query} />
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </div>
  );
}
