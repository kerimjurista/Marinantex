'use client';

import { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { Check, FilePenLine, X } from 'lucide-react';
import { showComment } from '@/apps/web/lib/editor/comment-mark';
import { listSuggestions, resolveSuggestions } from '@/apps/web/lib/editor/suggestions';
import { Button } from '@/components/ui/button';

const WHEN = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Istanbul' });
const shorten = (text: string) => (text.length > 160 ? `${text.slice(0, 160)}...` : text);

/** Belgedeki öneriler; her biri tek tek veya hepsi birden kabul ya da reddedilir. */
export function SuggestionsCard({ editor, suggesting, active, close, onMode }: {
  editor: Editor;
  suggesting: boolean;
  active: string | null;
  close: () => void;
  onMode: (suggesting: boolean) => void;
}) {
  const [, refresh] = useState(0);
  const [current, setCurrent] = useState(active);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const update = () => refresh((value) => value + 1);
    editor.on('transaction', update);
    return () => void editor.off('transaction', update);
  }, [editor]);
  useEffect(() => {
    if (current) listRef.current?.querySelector(`[data-id="${CSS.escape(current)}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [current]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !window.document.querySelector('dialog[open], [role=menu]')) close();
    };
    window.document.addEventListener('keydown', onKey);
    return () => window.document.removeEventListener('keydown', onKey);
  }, [close]);

  const items = listSuggestions(editor.state.doc);
  const editable = editor.isEditable;
  const keep = (event: { preventDefault: () => void }) => event.preventDefault();
  return (
    <div
      role="dialog"
      aria-label="Öneriler"
      className="fixed bottom-10 right-4 z-[200] flex max-h-[min(34rem,calc(100dvh-8rem))] w-[min(23rem,calc(100vw-2rem))] flex-col rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--text)] shadow-[0_12px_40px_rgba(15,23,42,0.28)]"
    >
      <header className="flex items-center gap-2 border-b border-[var(--border)] px-4 py-2.5">
        <FilePenLine className="h-4 w-4 shrink-0" aria-hidden />
        <h2 className="min-w-0 flex-1 truncate font-semibold">Öneriler{items.length ? ` (${items.length})` : ''}</h2>
        <button type="button" aria-label="Önerileri kapat" onClick={close}>
          <X className="h-4 w-4" />
        </button>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {editable && (
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-0.5 !h-4 !min-h-0 !w-4 shrink-0" checked={suggesting} onChange={(event) => onMode(event.target.checked)} />
            <span>
              Öneri modu açık
              <span className="block text-xs text-[var(--secondary)]">Yazdığınız ve sildiğiniz metin, kabul edilene kadar öneri olarak görünür. Biçim, yeni paragraf ve tablo değişiklikleri hemen uygulanır.</span>
            </span>
          </label>
        )}
        {!items.length && <p>Bekleyen öneri yok.</p>}
        {editable && items.length > 1 && (
          <div className="flex gap-2">
            <Button size="sm" onMouseDown={keep} onClick={() => resolveSuggestions(editor, true)}>
              Hepsini kabul et
            </Button>
            <Button size="sm" variant="outline" onMouseDown={keep} onClick={() => resolveSuggestions(editor, false)}>
              Hepsini reddet
            </Button>
          </div>
        )}
        <ul ref={listRef} className="space-y-2">
          {items.map((item) => (
            <li key={item.id} data-id={item.id} className={`flex items-start gap-2 rounded-md border p-2.5 ${item.id === current ? 'border-teal-700' : 'border-[var(--border)]'}`}>
              <button
                type="button"
                className="min-w-0 flex-1 space-y-1 text-left"
                onClick={() => {
                  setCurrent(item.id);
                  showComment(editor, item);
                }}
              >
                {item.deleted && (
                  <span className="block break-words">
                    <span className="text-xs text-[var(--secondary)]">Silinecek: </span>
                    <del>{shorten(item.deleted)}</del>
                  </span>
                )}
                {item.inserted && (
                  <span className="block break-words">
                    <span className="text-xs text-[var(--secondary)]">Eklenecek: </span>
                    {shorten(item.inserted)}
                  </span>
                )}
                {item.at && <span className="block text-xs text-[var(--secondary)]">{WHEN.format(new Date(item.at))}</span>}
              </button>
              {editable && (
                <>
                  <button type="button" aria-label="Öneriyi kabul et" title="Kabul et" onMouseDown={keep} onClick={() => resolveSuggestions(editor, true, item.id)}>
                    <Check className="h-4 w-4" />
                  </button>
                  <button type="button" aria-label="Öneriyi reddet" title="Reddet" onMouseDown={keep} onClick={() => resolveSuggestions(editor, false, item.id)}>
                    <X className="h-4 w-4" />
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
        <p className="text-xs text-[var(--secondary)]">Öneriler taslakta durur. UDF, PDF ve Word dosyasına kabul edilmiş hâlleri yazılır.</p>
      </div>
    </div>
  );
}
