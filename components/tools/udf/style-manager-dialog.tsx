'use client';

import { useMemo, useState } from 'react';
import type { Editor } from '@tiptap/react';
import { documentStyles } from '@/apps/web/lib/editor/styles/apply';
import { TYPE_LABELS } from '@/apps/web/lib/editor/styles/describe';
import { readDocumentStyles, type StyleDef } from '@/apps/web/lib/editor/styles/model';
import { Button } from '@/components/ui/button';
import { readDocuments, recentKey, templatesKey } from '@/lib/udf/browser-documents';
import { DialogError, DialogFrame } from './dialog-frame';
import { useEditorTick, type StyleTools } from './use-text-styles';

const TEMPLATE = 'template';
type Side = 'document' | 'other';

/** Stilleri açık belge, kişinin şablonu ve bu tarayıcıdaki diğer belgeler arasında kopyalar, taşır, siler. */
export function StyleManagerDialog({ editor, tools, owner, readOnly, close }: { editor: Editor; tools: StyleTools; owner: string; readOnly: boolean; close: () => void }) {
  const tick = useEditorTick(editor);
  const [source, setSource] = useState(TEMPLATE);
  const [picked, setPicked] = useState<Record<Side, string[]>>({ document: [], other: [] });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const others = useMemo(
    () =>
      [...readDocuments(window.localStorage, recentKey(owner)).map((item) => ({ item, kind: 'Önceki belge' })), ...readDocuments(window.localStorage, templatesKey(owner)).map((item) => ({ item, kind: 'Dilekçelerim' }))].flatMap(({ item, kind }) => {
        const list = readDocumentStyles(item.content.attrs?.styles)?.list ?? [];
        return list.length ? [{ id: `${kind}:${item.id}`, label: `${kind}: ${item.name}`, list }] : [];
      }),
    [owner],
  );
  const isTemplate = source === TEMPLATE;
  const lists: Record<Side, readonly StyleDef[]> = {
    // eslint-disable-next-line react-hooks/exhaustive-deps -- belge değişince yeniden okunur
    document: useMemo(() => documentStyles(editor.state.doc)?.list ?? [], [editor, tick]),
    other: isTemplate ? tools.template : (others.find((item) => item.id === source)?.list ?? []),
  };
  const chosen = (side: Side) => lists[side].filter((style) => picked[side].includes(style.id));

  function transfer(from: Side, move: boolean) {
    const styles = chosen(from);
    const problem = from === 'document' ? tools.copyToTemplate(styles) : tools.copyToDocument(styles);
    setError(problem ?? '');
    setMessage('');
    if (problem) return;
    if (move) remove(from, true);
    setPicked({ ...picked, [from]: [] });
    setMessage(`${styles.length} stil ${move ? 'taşındı' : 'kopyalandı'}.`);
  }
  function remove(side: Side, quiet = false) {
    const ids = picked[side];
    const problem = side === 'document' ? (tools.removeFromDocument(ids), null) : tools.removeFromTemplate(ids);
    setError(problem ?? '');
    setPicked({ ...picked, [side]: [] });
    if (!quiet && !problem) setMessage(`${ids.length} stil silindi.`);
  }

  const column = (side: Side, empty: string) => (
    <ul className="h-64 overflow-y-auto rounded-lg border border-[var(--border)] p-1 text-sm">
      {lists[side].map((style) => (
        <li key={style.id}>
          <label className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 hover:bg-[color-mix(in_srgb,var(--text)_7%,transparent)]">
            <input
              type="checkbox"
              checked={picked[side].includes(style.id)}
              onChange={(event) => setPicked({ ...picked, [side]: event.target.checked ? [...picked[side], style.id] : picked[side].filter((id) => id !== style.id) })}
            />
            <span className="min-w-0 flex-1 truncate">{style.name}</span>
            <span className="text-xs text-[var(--secondary)]">{TYPE_LABELS[style.type]}</span>
          </label>
        </li>
      ))}
      {lists[side].length ? null : <li className="px-2 py-2 text-[var(--secondary)]">{empty}</li>}
    </ul>
  );
  const none = { document: !chosen('document').length, other: !chosen('other').length };

  return (
    <DialogFrame title="Stil yöneticisi" wide close={close}>
      <p className="text-sm text-[var(--secondary)]">Değiştirilmiş hazır stiller ve kendi stilleriniz listelenir. Şablonunuzdaki stiller yeni belgelerinize kendiliğinden gelir.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <section className="space-y-2" aria-label="Bu belge">
          <h3 className="flex h-10 items-center text-sm font-medium">Bu belge</h3>
          {column('document', 'Bu belgede değiştirilmiş veya eklenmiş stil yok.')}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={none.document || !isTemplate} onClick={() => transfer('document', false)}>
              Şablona kopyala
            </Button>
            <Button size="sm" variant="outline" disabled={none.document || !isTemplate || readOnly} onClick={() => transfer('document', true)}>
              Şablona taşı
            </Button>
            <Button size="sm" variant="outline" disabled={none.document || readOnly} onClick={() => remove('document')}>
              Sil
            </Button>
          </div>
        </section>
        <section className="space-y-2" aria-label="Diğer kaynak">
          <select
            aria-label="Stillerin alınacağı yer"
            value={source}
            onChange={(event) => {
              setSource(event.target.value);
              setPicked({ ...picked, other: [] });
            }}
            className="h-10 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3 text-sm"
          >
            <option value={TEMPLATE}>Şablonum (yeni belgeler)</option>
            {others.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
          {column('other', 'Şablonunuzda stil yok.')}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={none.other || readOnly} onClick={() => transfer('other', false)}>
              Belgeye kopyala
            </Button>
            <Button size="sm" variant="outline" disabled={none.other || !isTemplate || readOnly} onClick={() => transfer('other', true)}>
              Belgeye taşı
            </Button>
            <Button size="sm" variant="outline" disabled={none.other || !isTemplate} onClick={() => remove('other')}>
              Sil
            </Button>
          </div>
        </section>
      </div>
      {isTemplate ? null : <p className="text-xs text-[var(--secondary)]">Başka bir belgeden yalnız kopyalanır. O belgenin stilini silmek veya taşımak için belgeyi açın.</p>}
      <p role="status" className="text-sm empty:hidden">
        {message}
      </p>
      <DialogError>{error}</DialogError>
      <div className="flex justify-end">
        <Button onClick={close}>Kapat</Button>
      </div>
    </DialogFrame>
  );
}
