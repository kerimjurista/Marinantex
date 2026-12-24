'use client';

import { useEffect, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { SpellCheck } from 'lucide-react';
import { listIssues } from '@/apps/web/lib/editor/proofing';

/** Durum çubuğunda belgedeki hata ve öneri sayısı. */
export function IssueCount({ editor, onOpen }: { editor: Editor; onOpen: () => void }) {
  const [count, setCount] = useState(() => listIssues(editor.state).length);
  useEffect(() => {
    const update = () => setCount(listIssues(editor.state).length);
    update();
    editor.on('transaction', update);
    return () => void editor.off('transaction', update);
  }, [editor]);
  if (!count) return null;
  return (
    <button type="button" title="Bütün düzeltmeleri göster" className="flex !h-6 !min-h-0 items-center gap-1.5 whitespace-nowrap rounded-full !px-2 !py-0 hover:bg-[color-mix(in_srgb,var(--text)_9%,transparent)]" onMouseDown={(event) => event.preventDefault()} onClick={onOpen}>
      <SpellCheck className="h-3.5 w-3.5" aria-hidden />
      {count} öneri
    </button>
  );
}
