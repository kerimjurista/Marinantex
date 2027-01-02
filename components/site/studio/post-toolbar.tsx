'use client';

import { useRef, useState, type ReactNode } from 'react';
import type { Editor } from '@tiptap/react';
import { NodeSelection } from '@tiptap/pm/state';
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, ImagePlus, Italic, Link2, List, ListOrdered, Quote, Redo2, Strikethrough, Superscript, Table2, Trash2, Underline, Undo2,
} from 'lucide-react';
import { FootnoteDialog } from '@/components/tools/udf/footnote-dialog';
import { LinkDialog } from '@/components/tools/udf/link-dialog';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { cn } from '@/lib/utils';

type Tool = { label: string; icon: ReactNode; on?: boolean; off?: boolean; run: () => void };
const SIZE = { size: 18, 'aria-hidden': true } as const;

function ToolButton({ label, icon, on, off, run }: Tool) {
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={on} disabled={off} onMouseDown={(event) => event.preventDefault()} onClick={run}
      className={cn('inline-flex h-10 min-w-10 items-center justify-center rounded-lg px-2 text-sm font-medium disabled:opacity-40', on ? 'bg-[var(--primary)] text-[var(--on-primary,#fff)]' : 'hover:bg-[color-mix(in_srgb,var(--text)_8%,transparent)]')}>
      {icon}
    </button>
  );
}
const Line = () => <span aria-hidden className="mx-1 h-6 w-px bg-[var(--border)]" />;

export function PostToolbar({ editor, addImage, busy, note, closeNote, openNote }: {
  editor: Editor;
  addImage: (file: File) => void;
  busy: boolean;
  /** Açık dipnotun yeri; `null` yeni dipnot. */
  note: { pos: number | null } | null;
  openNote: () => void;
  closeNote: () => void;
}) {
  const [linking, setLinking] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const run = () => editor.chain().focus();
  const level = [1, 2, 3].find((value) => editor.isActive('heading', { level: value })) ?? 0;
  const table = editor.isActive('table');
  const { selection } = editor.state;
  const image = selection instanceof NodeSelection && selection.node.type.name === 'image' ? selection.node.attrs : null;
  // Odak görselin alanlarında kalsın diye seçim yeniden kurulmaz.
  const setImage = (attrs: Record<string, unknown>) => editor.commands.updateAttributes('image', attrs);
  const align = (value: string, label: string, icon: ReactNode): Tool => ({ label, icon, on: editor.isActive({ textAlign: value }), run: () => void run().setTextAlign(value).run() });

  const groups: Tool[][] = [
    [
      { label: 'Kalın', icon: <Bold {...SIZE} />, on: editor.isActive('bold'), run: () => void run().toggleBold().run() },
      { label: 'İtalik', icon: <Italic {...SIZE} />, on: editor.isActive('italic'), run: () => void run().toggleItalic().run() },
      { label: 'Altı çizili', icon: <Underline {...SIZE} />, on: editor.isActive('underline'), run: () => void run().toggleUnderline().run() },
      { label: 'Üstü çizili', icon: <Strikethrough {...SIZE} />, on: editor.isActive('strike'), run: () => void run().toggleStrike().run() },
    ],
    [
      { label: 'Madde işaretli liste', icon: <List {...SIZE} />, on: editor.isActive('bulletList'), run: () => void run().toggleBulletList().run() },
      { label: 'Numaralı liste', icon: <ListOrdered {...SIZE} />, on: editor.isActive('orderedList'), run: () => void run().toggleOrderedList().run() },
      { label: 'Alıntı', icon: <Quote {...SIZE} />, on: editor.isActive('blockquote'), run: () => void run().toggleBlockquote().run() },
    ],
    [align('left', 'Sola yasla', <AlignLeft {...SIZE} />), align('center', 'Ortala', <AlignCenter {...SIZE} />), align('right', 'Sağa yasla', <AlignRight {...SIZE} />), align('justify', 'İki yana yasla', <AlignJustify {...SIZE} />)],
    [
      { label: 'Bağlantı', icon: <Link2 {...SIZE} />, on: editor.isActive('link'), run: () => setLinking(true) },
      { label: 'Dipnot ekle', icon: <Superscript {...SIZE} />, run: openNote },
      { label: busy ? 'Görsel ekleniyor' : 'Görsel ekle', icon: <ImagePlus {...SIZE} />, off: busy, run: () => picker.current?.click() },
      { label: 'Tablo ekle', icon: <Table2 {...SIZE} />, off: table, run: () => void run().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    ],
    [
      { label: 'Geri al', icon: <Undo2 {...SIZE} />, off: !editor.can().undo(), run: () => void run().undo().run() },
      { label: 'Yinele', icon: <Redo2 {...SIZE} />, off: !editor.can().redo(), run: () => void run().redo().run() },
    ],
  ];
  const tableTools: [string, () => void][] = [
    ['Satır ekle', () => void run().addRowAfter().run()], ['Sütun ekle', () => void run().addColumnAfter().run()],
    ['Satırı sil', () => void run().deleteRow().run()], ['Sütunu sil', () => void run().deleteColumn().run()], ['Tabloyu sil', () => void run().deleteTable().run()],
  ];

  return (
    <div className="sticky top-0 z-10 rounded-t-2xl border-b border-[var(--border)] bg-[var(--surface)] p-2">
      <div role="toolbar" aria-label="Yazı araçları" className="flex flex-wrap items-center gap-0.5">
        <select aria-label="Metin türü" value={level} className="h-10 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 text-sm text-[var(--text)]"
          onChange={(event) => {
            const next = Number(event.target.value) as 0 | 1 | 2 | 3;
            void (next ? run().setHeading({ level: next }).run() : run().setParagraph().run());
          }}>
          <option value={0}>Metin</option><option value={1}>Başlık</option><option value={2}>Alt başlık</option><option value={3}>Küçük başlık</option>
        </select>
        {groups.map((tools, at) => <span key={at} className="inline-flex items-center"><Line />{tools.map((tool) => <ToolButton key={tool.label} {...tool} />)}</span>)}
      </div>
      {table && (
        <div role="toolbar" aria-label="Tablo araçları" className="mt-2 flex flex-wrap gap-1 border-t border-[var(--border)] pt-2">
          {tableTools.map(([label, action]) => <ToolButton key={label} label={label} icon={label} run={action} />)}
        </div>
      )}
      {image && (
        <div role="group" aria-label="Seçili görsel" className="mt-2 flex flex-wrap items-end gap-3 border-t border-[var(--border)] px-1 pt-2">
          <label className="min-w-0 flex-1 basis-56 space-y-1 text-sm">Görsel açıklaması (görmeyen ziyaretçiye okunur)
            <Input value={String(image.alt ?? '')} maxLength={200} onChange={(event) => setImage({ alt: event.target.value })} />
          </label>
          <label className="w-28 space-y-1 text-sm">Genişlik
            <Select value={String(image.width)} onChange={(event) => setImage({ width: Number(event.target.value) })}>
              {[...new Set([25, 50, 75, 100, Number(image.width)])].sort((a, b) => a - b).map((value) => <option key={value} value={value}>%{value}</option>)}
            </Select>
          </label>
          <label className="w-28 space-y-1 text-sm">Yeri
            <Select value={String(image.align)} onChange={(event) => setImage({ align: event.target.value })}><option value="left">Solda</option><option value="center">Ortada</option><option value="right">Sağda</option></Select>
          </label>
          <ToolButton label="Görseli sil" icon={<Trash2 {...SIZE} />} run={() => void run().deleteSelection().run()} />
        </div>
      )}
      <input ref={picker} type="file" accept="image/*" hidden data-kind="yazi-gorseli" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; if (file) addImage(file); }} />
      {linking && <LinkDialog editor={editor} close={() => setLinking(false)} note="Ziyaretçi dokununca bu adres açılır." />}
      {note && <FootnoteDialog key={note.pos ?? 'yeni'} editor={editor} pos={note.pos} close={closeNote} note="Numara kendiliğinden verilir. Notlar yazının sonunda durur." />}
    </div>
  );
}
