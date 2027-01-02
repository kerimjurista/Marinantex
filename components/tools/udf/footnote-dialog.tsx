'use client';

import { useState, type FormEvent } from 'react';
import type { Editor } from '@tiptap/react';
import { MAX_FOOTNOTE_LENGTH, insertFootnote, updateFootnote } from '@/apps/web/lib/editor/footnotes';
import { Button } from '@/components/ui/button';
import { DialogError, DialogFrame } from './dialog-frame';

const UDF_NOTE = 'Numara metinde kalır, sırası kendiliğinden düzenlenir. Word dosyasında dipnot sayfanın altında durur. UDF ve PDF’te notlar belgenin sonunda, “DİPNOTLAR” başlığı altında yazılır, çünkü UDF’de sayfa altı dipnotu için bir yer görülmedi.';

/** Yeni dipnot yazar; `pos` verilirse o dipnotu düzenler. */
export function FootnoteDialog({ editor, pos, close, note = UDF_NOTE }: { editor: Editor; pos: number | null; close: () => void; note?: string }) {
  const [text, setText] = useState(() => (pos === null ? '' : String(editor.state.doc.nodeAt(pos)?.attrs.content ?? '')));
  const [error, setError] = useState('');

  function save(event?: FormEvent) {
    event?.preventDefault();
    if (!text.trim()) {
      setError('Dipnotun metnini yazın.');
      return;
    }
    const done = pos === null ? insertFootnote(editor, text) : updateFootnote(editor, pos, text);
    if (done) close();
    else setError('Dipnot eklenemedi. İmleci bir yazının içine koyup yeniden deneyin.');
  }

  return (
    <DialogFrame title={pos === null ? 'Dipnot ekle' : 'Dipnotu düzenle'} close={close}>
      <form className="space-y-4" onSubmit={save}>
        <label className="block space-y-1 text-sm">
          <span>Dipnot metni</span>
          <textarea
            autoFocus
            rows={4}
            value={text}
            maxLength={MAX_FOOTNOTE_LENGTH}
            className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[var(--text)]"
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              save();
            }}
          />
        </label>
        <p className="text-sm text-[var(--secondary)]">{note}</p>
        <DialogError>{error}</DialogError>
        <div className="flex flex-wrap justify-end gap-2">
          {pos !== null && (
            <Button
              type="button"
              variant="outline"
              className="mr-auto"
              onClick={() => {
                updateFootnote(editor, pos, '');
                close();
              }}
            >
              Dipnotu sil
            </Button>
          )}
          <Button type="button" variant="outline" onClick={close}>
            Vazgeç
          </Button>
          <Button type="submit">{pos === null ? 'Ekle' : 'Kaydet'}</Button>
        </div>
      </form>
    </DialogFrame>
  );
}
