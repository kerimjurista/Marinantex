'use client';

import { useState, type FormEvent } from 'react';
import type { Editor } from '@tiptap/react';
import { normalizeLink } from '@/lib/udf/links';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DialogError, DialogFrame } from './dialog-frame';

export function LinkDialog({ editor, close, note = 'PDF ve Word’de tıklanır. UDF bağlantı taşımaz, orada yalnız görünen metin kalır.' }: { editor: Editor; close: () => void; note?: string }) {
  const current = String(editor.getAttributes('link').href ?? '');
  const needsText = editor.state.selection.empty && !current;
  const [address, setAddress] = useState(current);
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  function save(event: FormEvent) {
    event.preventDefault();
    const href = normalizeLink(address);
    if (!href) {
      setError('Geçerli bir web adresi veya e-posta yazın.');
      return;
    }
    close();
    if (needsText) {
      const marks = [...editor.state.selection.$from.marks().filter((mark) => mark.type.name !== 'link').map((mark) => mark.toJSON()), { type: 'link', attrs: { href } }];
      editor.chain().focus().insertContent({ type: 'text', text: text.trim() || address.trim(), marks }).unsetMark('link').run();
    } else editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
  }

  return (
    <DialogFrame title={current ? 'Bağlantıyı düzenle' : 'Bağlantı ekle'} close={close}>
      <form className="space-y-4" onSubmit={save}>
        <label className="block space-y-1 text-sm">
          <span>Adres</span>
          <Input autoFocus value={address} placeholder="www.mevzuat.gov.tr" maxLength={2000} onChange={(event) => setAddress(event.target.value)} />
        </label>
        {needsText && (
          <label className="block space-y-1 text-sm">
            <span>Görünen metin (boşsa adres yazılır)</span>
            <Input value={text} maxLength={300} onChange={(event) => setText(event.target.value)} />
          </label>
        )}
        <p className="text-sm text-[var(--secondary)]">{note}</p>
        <DialogError>{error}</DialogError>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={close}>
            Vazgeç
          </Button>
          <Button type="submit">{current ? 'Kaydet' : 'Ekle'}</Button>
        </div>
      </form>
    </DialogFrame>
  );
}
