'use client';

import { useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { ListChecks } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { fillGaps, listGaps, showGap } from '@/lib/udf/gaps';
import { SideCard } from './side-card';

/** Dilekçede eksik kalan bilgileri belgenin yanında sorar ve yerlerine yazar. */
export function GapsCard({ editor, fromCase, close, onDone }: {
  editor: Editor;
  /** Verilirse dosyadan doldurma penceresini açar. */
  fromCase?: () => void;
  close: () => void;
  onDone: (message: string) => void;
}) {
  const [gaps, setGaps] = useState(() => listGaps(editor));
  const [values, setValues] = useState<Record<string, string>>({});
  const [warned, setWarned] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const read = () => setGaps(listGaps(editor));
    editor.on('update', read);
    return () => {
      editor.off('update', read);
    };
  }, [editor]);
  const ready = gaps.filter(({ key }) => values[key]?.trim()).length;

  function write() {
    const count = fillGaps(editor, values);
    if (!count) return;
    setValues({});
    setWarned(false);
    const left = listGaps(editor).length;
    onDone(left ? `Bilgiler belgeye yazıldı, ${left} eksik kaldı` : 'Bütün eksik bilgiler belgeye yazıldı');
    if (!left) close();
  }

  return (
    <SideCard
      title="Eksik bilgiler"
      icon={ListChecks}
      // Yazılıp belgeye geçirilmeyen bilgi ilk kapatışta kaybolmaz.
      close={() => (ready && !warned ? setWarned(true) : close())}
      footer={
        <>
          <span className="mr-auto text-xs text-[var(--secondary)]">{gaps.length ? `${ready} / ${gaps.length} dolu` : ''}</span>
          {fromCase && gaps.length > 0 && <Button type="button" size="sm" variant="outline" onClick={fromCase}>Dosyadan doldur</Button>}
          <Button type="button" size="sm" disabled={!ready} onClick={() => form.current?.requestSubmit()}>Belgeye yaz</Button>
        </>
      }
    >
      {warned && ready > 0 && <p role="alert" className="field-error font-medium">Yazdıklarınız henüz belgede değil. “Belgeye yaz”a basın ya da kartı yeniden kapatın.</p>}
      {gaps.length === 0 ? (
        <p>Belgede doldurulacak {'{{...}}'} alanı yok.</p>
      ) : (
        <form
          ref={form}
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            write();
          }}
        >
          <p className="text-xs text-[var(--secondary)]">Bildiklerinizi yazın, kalanını sonra tamamlayabilirsiniz. Bir kutuya geçince yeri belgede seçilir.</p>
          {gaps.map(({ key, label }) => (
            <label key={key} className="block font-medium">
              {label}
              <input
                value={values[key] ?? ''}
                autoComplete="off"
                onFocus={() => showGap(editor, key)}
                onChange={(event) => setValues((old) => ({ ...old, [key]: event.target.value }))}
                className="mt-1 block h-9 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 font-normal"
              />
            </label>
          ))}
          <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
        </form>
      )}
    </SideCard>
  );
}
