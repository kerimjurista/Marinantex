'use client';

import { useEffect, useRef, useState } from 'react';
import { Input } from '@/components/ui/input';
import { findTools, type Tool } from '@/lib/udf/tool-search';
import { DialogFrame } from './dialog-frame';

/** Menülerdeki bütün araçlarda arama; Enter seçili aracı çalıştırır. */
export function ToolSearchDialog({ tools, close }: { tools: Tool[]; close: () => void }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const found = findTools(tools, query);
  const run = (tool: Tool | undefined) => {
    if (!tool || tool.disabled) return;
    close();
    // Pencere kapanıp odak yazıya dönsün, sonra araç çalışsın.
    window.setTimeout(tool.onSelect, 0);
  };
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  return (
    <DialogFrame title="Araç ara" close={close}>
      <Input
        autoFocus
        role="combobox"
        aria-label="Araç ara"
        aria-expanded
        aria-controls="udf-tools"
        aria-activedescendant={found[active] ? `udf-tool-${active}` : undefined}
        placeholder="Örnek: kenar boşluğu, tablo, imza"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={(event) => {
          const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
          if (step && found.length) setActive((active + step + found.length) % found.length);
          else if (event.key === 'Enter') run(found[active]);
          else return;
          event.preventDefault();
        }}
      />
      <ul id="udf-tools" ref={listRef} role="listbox" aria-label="Araçlar" className="h-[min(22rem,50vh)] overflow-y-auto text-sm">
        {found.map((tool, index) => (
          <li
            key={tool.label}
            id={`udf-tool-${index}`}
            role="option"
            aria-selected={index === active}
            aria-disabled={tool.disabled}
            onPointerMove={() => setActive(index)}
            onClick={() => run(tool)}
            className={`flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 ${index === active ? 'bg-[color-mix(in_srgb,var(--text)_10%,transparent)]' : ''} ${tool.disabled ? 'cursor-not-allowed opacity-45' : ''}`}
          >
            <span className="min-w-0 flex-1">
              {tool.label}
              {tool.checked ? ' (açık)' : ''}
            </span>
            <span className="text-xs text-[var(--secondary)]">{tool.shortcut ?? tool.place}</span>
          </li>
        ))}
        {!found.length && <li className="px-3 py-2">Bu adla bir araç yok.</li>}
      </ul>
    </DialogFrame>
  );
}
