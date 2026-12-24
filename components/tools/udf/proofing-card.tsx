'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { ArrowRight, BookPlus, EyeOff, SpellCheck, X } from 'lucide-react';
import type { FoundIssue } from '@/apps/web/lib/editor/proofing';

const EDGE = 8;
const ROW = 'flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left hover:bg-[var(--muted)] focus-visible:bg-[var(--muted)]';

/** Boşluk ekleyen veya silen öneri gözle görülmez; çevresiyle birlikte yazılır. */
function shown(editor: Editor, { from, to, text }: FoundIssue, suggestion: string): string {
  if (/^[\p{L}\p{N}%’'][^]*[\p{L}\p{N}’']$/u.test(suggestion) && text.trim() === text) return suggestion;
  const { doc } = editor.state;
  const $from = doc.resolve(from);
  const before = doc.textBetween(Math.max($from.start(), from - 24), from, ' ', ' ').match(/\S*$/)?.[0] ?? '';
  const after = doc.textBetween(to, Math.min($from.end(), to + 24), ' ', ' ').match(/^\S*/)?.[0] ?? '';
  return `${before}${suggestion}${after}`.trim();
}

/** Altı çizili yere tıklanınca açılan öneriler. */
export function ProofingCard({ editor, issue, left, onFix, onIgnore, onAddWord, onNext, onAll, onTurnOff, close }: {
  editor: Editor;
  issue: FoundIssue;
  /** Belgede kalan hata sayısı. */
  left: number;
  onFix: (suggestion: string) => void;
  onIgnore: () => void;
  onAddWord: () => void;
  onNext: () => void;
  onAll: () => void;
  /** Üslup önerisinde yalnız üslup önerilerini, hatada bütün denetimi kapatır. */
  onTurnOff: () => void;
  close: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const card = ref.current;
    if (!card) return;
    const start = editor.view.coordsAtPos(issue.from);
    const end = editor.view.coordsAtPos(issue.to, -1);
    const below = end.bottom + EDGE;
    const top = below + card.offsetHeight <= window.innerHeight - EDGE ? below : start.top - card.offsetHeight - EDGE;
    setPosition({ left: Math.max(EDGE, Math.min(start.left, window.innerWidth - card.offsetWidth - EDGE)), top: Math.max(EDGE, top) });
  }, [editor, issue]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    const onPress = (event: Event) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    // Sayfa kayınca kart yerinden kopar.
    const onScroll = (event: Event) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    // Bu kartı açan kaydırma bittikten sonra dinlenir.
    const wait = window.setTimeout(() => window.addEventListener('scroll', onScroll, true), 200);
    window.document.addEventListener('keydown', onKey);
    window.document.addEventListener('pointerdown', onPress, true);
    editor.on('update', close);
    return () => {
      window.clearTimeout(wait);
      window.removeEventListener('scroll', onScroll, true);
      window.document.removeEventListener('keydown', onKey);
      window.document.removeEventListener('pointerdown', onPress, true);
      editor.off('update', close);
    };
  }, [close, editor]);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Yazım önerileri"
      style={position ?? { left: 0, top: 0, visibility: 'hidden' }}
      className="fixed z-[205] w-[min(19rem,calc(100vw-1rem))] rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1.5 text-sm text-[var(--text)] shadow-[0_12px_40px_rgba(15,23,42,0.28)]"
    >
      <div className="flex items-start gap-2 px-2.5 pb-1.5 pt-1">
        <p className="min-w-0 flex-1 text-xs leading-5 text-[var(--secondary)]">
          <span className={`font-semibold ${issue.kind === 'style' ? 'text-blue-700 dark:text-blue-400' : 'text-red-700 dark:text-red-400'}`}>{issue.kind === 'style' ? 'Öneri' : issue.kind === 'spelling' ? 'Yazım' : 'Noktalama'}: </span>
          {issue.message}
        </p>
        <button type="button" aria-label="Yazım önerilerini kapat" onClick={close}>
          <X className="h-4 w-4" />
        </button>
      </div>
      {issue.suggestions.map((suggestion) => (
        <button key={suggestion} type="button" className={`${ROW} font-medium`} onClick={() => onFix(suggestion)}>
          {shown(editor, issue, suggestion)}
        </button>
      ))}
      {issue.suggestions.length === 0 && <p className="px-2.5 py-2">{issue.kind === 'spelling' ? 'Öneri bulunamadı.' : 'Metni kendiniz düzeltin.'}</p>}
      <div className="mt-1 border-t border-[var(--border)] pt-1 text-[var(--secondary)]">
        {issue.kind === 'spelling' && (
          <button type="button" className={ROW} onClick={onAddWord}>
            <BookPlus className="h-4 w-4 shrink-0" aria-hidden />
            Sözlüğüme ekle
          </button>
        )}
        <button type="button" className={ROW} onClick={onIgnore}>
          <EyeOff className="h-4 w-4 shrink-0" aria-hidden />
          Yoksay
        </button>
        {left > 1 && (
          <button type="button" className={ROW} onClick={onNext}>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
            Sonraki ({left - 1} tane daha)
          </button>
        )}
        <button type="button" className={ROW} onClick={onAll}>
          <SpellCheck className="h-4 w-4 shrink-0" aria-hidden />
          Paragrafın bütün düzeltmeleri
        </button>
        <button type="button" className={ROW} onClick={onTurnOff}>
          <X className="h-4 w-4 shrink-0" aria-hidden />
          {issue.kind === 'style' ? 'Üslup önerilerini kapat' : 'Yazım denetimini kapat'}
        </button>
      </div>
    </div>
  );
}
