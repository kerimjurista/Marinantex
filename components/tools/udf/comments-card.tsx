'use client';

import { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { MessageSquareText, Pencil, Trash2, X } from 'lucide-react';
import { addComment, changeComment, commentTarget, listComments, showComment } from '@/apps/web/lib/editor/comment-mark';
import { Button } from '@/components/ui/button';

const WHEN = new Intl.DateTimeFormat('tr-TR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Istanbul' });
const MAX_COMMENT = 2000;
const shorten = (text: string) => (text.length > 90 ? `${text.slice(0, 90)}...` : text);

function CommentForm({ label, initial = '', submit, onSubmit, onCancel }: { label: string; initial?: string; submit: string; onSubmit: (body: string) => void; onCancel: () => void }) {
  const [body, setBody] = useState(initial);
  return (
    <form
      className="space-y-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (body.trim()) onSubmit(body.trim());
      }}
    >
      <textarea
        autoFocus
        aria-label={label}
        rows={3}
        maxLength={MAX_COMMENT}
        value={body}
        placeholder="Yorumunuzu yazın"
        className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
        onChange={(event) => setBody(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) event.currentTarget.form?.requestSubmit();
        }}
      />
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="outline" onClick={onCancel}>
          Vazgeç
        </Button>
        <Button type="submit" size="sm" disabled={!body.trim()}>
          {submit}
        </Button>
      </div>
    </form>
  );
}

/** Belgedeki yorumlar; metinde bir yoruma tıklanınca o yorum öne çıkar. */
export function CommentsCard({ editor, writing, active, close }: { editor: Editor; /** Yeni yorum yazılıyor. */ writing: boolean; active: string | null; close: () => void }) {
  const [, refresh] = useState(0);
  const [adding, setAdding] = useState(writing);
  const [editing, setEditing] = useState<string | null>(null);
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

  const comments = listComments(editor.state.doc);
  const target = commentTarget(editor);
  const editable = editor.isEditable;
  return (
    <div
      role="dialog"
      aria-label="Yorumlar"
      className="fixed bottom-10 right-4 z-[200] flex max-h-[min(34rem,calc(100dvh-8rem))] w-[min(23rem,calc(100vw-2rem))] flex-col rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--text)] shadow-[0_12px_40px_rgba(15,23,42,0.28)]"
    >
      <header className="flex items-center gap-2 border-b border-[var(--border)] px-4 py-2.5">
        <MessageSquareText className="h-4 w-4 shrink-0" aria-hidden />
        <h2 className="min-w-0 flex-1 truncate font-semibold">Yorumlar{comments.length ? ` (${comments.length})` : ''}</h2>
        <button type="button" aria-label="Yorumları kapat" onClick={close}>
          <X className="h-4 w-4" />
        </button>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {adding && editable ? (
          <section className="space-y-2">
            {target ? <p className="line-clamp-3 border-l-2 border-amber-500 pl-2 text-xs text-[var(--secondary)]">{shorten(target)}</p> : <p>Yorum yapılacak metni seçin.</p>}
            <CommentForm
              label="Yeni yorum"
              submit="Yorum yap"
              onCancel={() => (comments.length ? setAdding(false) : close())}
              onSubmit={(body) => {
                const id = addComment(editor, body);
                if (!id) return;
                setAdding(false);
                setCurrent(id);
              }}
            />
          </section>
        ) : (
          editable && (
            <Button size="sm" variant="outline" onMouseDown={(event) => event.preventDefault()} onClick={() => setAdding(true)}>
              Yeni yorum
            </Button>
          )
        )}
        {!comments.length && !adding && <p>Bu belgede yorum yok.</p>}
        <ul ref={listRef} className="space-y-2">
          {comments.map((comment) => (
            <li key={comment.id} data-id={comment.id} className={`rounded-md border p-2.5 ${comment.id === current ? 'border-amber-500' : 'border-[var(--border)]'}`}>
              <button
                type="button"
                className="block w-full !rounded-none border-l-2 border-amber-500 pl-2 text-left text-xs text-[var(--secondary)]"
                onClick={() => {
                  setCurrent(comment.id);
                  showComment(editor, comment);
                }}
              >
                {shorten(comment.quote)}
              </button>
              {editing === comment.id ? (
                <div className="mt-2">
                  <CommentForm
                    label="Yorumu düzenle"
                    initial={comment.body}
                    submit="Kaydet"
                    onCancel={() => setEditing(null)}
                    onSubmit={(body) => {
                      changeComment(editor, comment.id, body);
                      setEditing(null);
                    }}
                  />
                </div>
              ) : (
                <>
                  <p className="mt-1.5 whitespace-pre-wrap break-words">{comment.body}</p>
                  <div className="mt-1 flex items-center gap-3 text-xs text-[var(--secondary)]">
                    <span className="flex-1">{comment.createdAt ? WHEN.format(new Date(comment.createdAt)) : ''}</span>
                    {editable && (
                      <>
                        <button type="button" aria-label="Yorumu düzenle" title="Düzenle" onClick={() => setEditing(comment.id)}>
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button type="button" aria-label="Yorumu sil" title="Sil" onClick={() => changeComment(editor, comment.id)}>
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
            </li>
          ))}
        </ul>
        <p className="text-xs text-[var(--secondary)]">Yorumlar yalnız bu taslakta durur. UDF, PDF ve Word dosyasına yazılmaz.</p>
      </div>
    </div>
  );
}
