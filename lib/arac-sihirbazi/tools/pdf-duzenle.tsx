'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ZoomIn, ZoomOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { findUnsupportedCharacters } from '../engine/charset';
import type { EditorItem, LineEdit } from '../engine/editor-model';
import { IMAGE_HEADER_BYTES, sniffImage } from '../engine/image-type';
import { describeError, toWizardError } from '../hooks/errors';
import { useEditorFonts } from '../hooks/use-editor-fonts';
import { useEditorPage } from '../hooks/use-editor-page';
import { useLeaveWarning } from '../hooks/use-leave-warning';
import { messages } from '../messages';
import { ACCEPT_ATTRIBUTE, type ToolDefinition } from '../registry';
import { EditorProperties, EditorToolbar, INITIAL_STYLE, type EditorMode, type EditorStyle } from '../ui/editor-toolbar';
import { EditorStage } from '../ui/editor-stage';
import { PageNav } from '../ui/page-nav';
import { errorBox, infoBox, mutedText } from '../ui/styles';
import { WizardShell } from '../ui/wizard-shell';
import { getEngineClient } from '../worker/client';
import { commit, dropEmptyTexts, editCount, editedPages, editorFor, initialEditor, itemBounds, keepInside, moveItem, nextId, redo, setLine, toPageEdits, undo, type EditorOptions, type PlacedItem } from './editor-state';
import { pageSizeOf } from './stamp-shared';
import type { ToolModule, ToolOptionsProps } from './types';

const t = messages.options.editor;
const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
const NO_EDITS: readonly LineEdit[] = [];

/** Biçim çubuğundaki değer ↔ öğedeki alan. */
function styleOf(item: PlacedItem): Partial<EditorStyle> {
  switch (item.kind) {
    case 'kalem':
      return { penColor: item.color, penWidth: item.width };
    case 'fosfor':
      return { markerColor: item.color, markerWidth: item.width };
    case 'yazi':
      return { textColor: item.color, fontSize: item.fontSize, family: item.family, bold: item.bold, italic: item.italic };
    case 'ortu':
      return { coverColor: item.color };
    case 'gorsel':
    case 'karart':
      return {};
    default:
      return { shapeColor: item.color, stroke: item.stroke };
  }
}

function withStyle(item: PlacedItem, style: EditorStyle): PlacedItem {
  switch (item.kind) {
    case 'kalem':
      return { ...item, color: style.penColor, width: style.penWidth };
    case 'fosfor':
      return { ...item, color: style.markerColor, width: style.markerWidth };
    case 'yazi':
      return { ...item, color: style.textColor, fontSize: style.fontSize, family: style.family, bold: style.bold, italic: style.italic };
    case 'ortu':
      return { ...item, color: style.coverColor };
    case 'gorsel':
    case 'karart':
      return item;
    default:
      return { ...item, color: style.shapeColor, stroke: style.stroke };
  }
}

/** Eklenen her görselin geçici adresi; bileşen kapanınca hepsi bırakılır. */
function useImageUrls(images: EditorOptions['images']): readonly string[] {
  const urls = useRef(new Map<File, string>());
  const [list, setList] = useState<readonly string[]>([]);
  useEffect(() => {
    setList(
      images.map(({ file }) => {
        const known = urls.current.get(file) ?? URL.createObjectURL(file);
        urls.current.set(file, known);
        return known;
      }),
    );
  }, [images]);
  useEffect(() => {
    const known = urls.current;
    return () => {
      for (const url of known.values()) URL.revokeObjectURL(url);
      known.clear();
    };
  }, []);
  return list;
}

const isField = (target: EventTarget | null) => target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

function EditorForm({ options: raw, onChange, files }: ToolOptionsProps<EditorOptions>) {
  const file = files[0];
  const options = editorFor(raw, files);
  const { present } = options;
  // Aynı anda gelen birkaç olay (yazı kutusunun kapanması ve yeni tıklama gibi) birbirini ezmesin.
  const latest = useRef(options);
  latest.current = options;
  const update = useCallback(
    (change: (current: EditorOptions) => EditorOptions) => {
      const next = change(latest.current);
      if (next === latest.current) return;
      latest.current = next;
      onChange(next);
    },
    [onChange],
  );

  const [page, setPage] = useState(1);
  const [mode, setMode] = useState<EditorMode>('sec');
  const [style, setStyle] = useState<EditorStyle>(INITIAL_STYLE);
  const [zoom, setZoom] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [typingId, setTypingId] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const { measure } = useEditorFonts();
  const urls = useImageUrls(options.images);
  const size = useMemo(() => pageSizeOf(file, page), [file, page]);
  const edits = present.lines[page] ?? NO_EDITS;
  const items = useMemo(() => present.items.filter((item) => item.page === page), [present.items, page]);
  const count = editCount(present);
  useLeaveWarning(count > 0);

  const content = useEditorPage(file?.file, page, edits, (message, applied) => {
    // Motorun güvenle yapamadığı yazı değişikliği geri alınır; öteki değişiklikler durur.
    setNotice(message);
    update((current) => commit(current, { ...current.present, lines: { ...current.present.lines, [page]: applied } }));
  });

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const kind: EditorItem['kind'] | null = selected?.kind ?? (mode === 'sec' || mode === 'silgi' ? null : mode);

  /** Boş bırakılan yazı kutusu sayfada görünmez bir öğe olarak kalmaz. */
  const stopTyping = useCallback(() => {
    setTypingId(null);
    update(dropEmptyTexts);
  }, [update]);

  const changeMode = (next: EditorMode) => {
    stopTyping();
    setSelectedId(null);
    setNotice(null);
    setMode(next);
  };

  const add = (item: EditorItem) => {
    setNotice(null);
    stopTyping();
    const id = nextId(latest.current);
    update((current) => commit(current, { ...current.present, items: [...current.present.items, { ...item, id, page }] }, item.kind === 'yazi' ? `yazi-${id}` : null));
    // Kalemle art arda çizilir; şekil ve yazı konduktan sonra taşınmaya hazır olur.
    if (item.kind === 'kalem' || item.kind === 'fosfor') return;
    setMode('sec');
    setSelectedId(id);
    if (item.kind === 'yazi') setTypingId(id);
  };

  const replace = (item: PlacedItem, key?: string) => {
    update((current) => commit(current, { ...current.present, items: current.present.items.map((entry) => (entry.id === item.id ? item : entry)) }, key ?? null));
    setStyle((current) => ({ ...current, ...styleOf(item) }));
  };

  const remove = (ids: readonly number[]) => {
    update((current) => {
      const next = current.present.items.filter((item) => !ids.includes(item.id));
      return next.length === current.present.items.length ? current : commit(current, { ...current.present, items: next });
    });
    if (selectedId !== null && ids.includes(selectedId)) {
      setSelectedId(null);
      setTypingId(null);
    }
  };

  const duplicate = () => {
    if (!selected) return;
    const id = nextId(latest.current);
    const { dx, dy } = keepInside(itemBounds(selected, measure), 12, 12, size);
    const copy = { ...moveItem(selected, dx, dy), id };
    update((current) => commit(current, { ...current.present, items: [...current.present.items, copy] }));
    setTypingId(null);
    setSelectedId(id);
  };

  const changeStyle = (change: Partial<EditorStyle>) => {
    const next = { ...style, ...change };
    setStyle(next);
    if (selected) update((current) => commit(current, { ...current.present, items: current.present.items.map((item) => (item.id === selected.id ? withStyle(item, next) : item)) }, `bicim-${selected.id}-${Object.keys(change).join()}`));
  };

  const select = (id: number | null) => {
    if (id !== typingId) stopTyping();
    setSelectedId(id);
    const item = id === null ? undefined : latest.current.present.items.find((entry) => entry.id === id);
    if (item) setStyle((current) => ({ ...current, ...styleOf(item) }));
  };

  const addImage = async (image: File) => {
    setNotice(null);
    try {
      if (!sniffImage(new Uint8Array(await image.slice(0, IMAGE_HEADER_BYTES).arrayBuffer()))) {
        setNotice(t.onlyImage);
        return;
      }
      const info = await getEngineClient().call('inspectImage', new Uint8Array(await image.arrayBuffer()), {});
      // 96 DPI'daki boyutu, en fazla sayfanın yarısı.
      const scale = Math.min(0.75, (size.width * 0.5) / info.width, (size.height * 0.5) / info.height);
      const width = info.width * scale;
      const height = info.height * scale;
      const index = latest.current.images.length;
      update((current) => ({ ...current, images: [...current.images, { file: image, width: info.width, height: info.height }] }));
      add({ kind: 'gorsel', image: index, left: (size.width - width) / 2, top: (size.height - height) / 3, width, height });
    } catch (cause) {
      setNotice(describeError(toWizardError(cause)));
    }
  };

  const changePage = (next: number) => {
    stopTyping();
    setSelectedId(null);
    setNotice(null);
    setPage(next);
  };

  const step = (direction: 'geri' | 'ileri') => {
    stopTyping();
    setSelectedId(null);
    update(direction === 'geri' ? undo : redo);
  };

  // Klavye: kısayollar form alanına yazarken devre dışıdır.
  const keys = useRef<(event: KeyboardEvent) => void>(() => {});
  keys.current = (event) => {
    if (isField(event.target) || event.defaultPrevented) return;
    const command = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    const moves: Record<string, [number, number]> = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] };
    if (command && (key === 'y' || (key === 'z' && event.shiftKey))) step('ileri');
    else if (command && key === 'z') step('geri');
    else if (command && key === 'd' && selected) duplicate();
    else if (command || event.altKey) return;
    else if (key === 'escape') changeMode('sec');
    else if ((key === 'delete' || key === 'backspace') && selected) remove([selected.id]);
    else if (key in moves && selected) {
      const distance = event.shiftKey ? 10 : 1;
      const { dx, dy } = keepInside(itemBounds(selected, measure), moves[key][0] * distance, moves[key][1] * distance, size);
      replace(moveItem(selected, dx, dy), `ok-${selected.id}`);
    } else return;
    event.preventDefault();
  };
  const paste = useRef<(event: ClipboardEvent) => void>(() => {});
  paste.current = (event) => {
    const image = Array.from(event.clipboardData?.files ?? []).find((entry) => entry.type.startsWith('image/'));
    if (!image || isField(event.target)) return;
    event.preventDefault();
    void addImage(image);
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => keys.current(event);
    const onPaste = (event: ClipboardEvent) => paste.current(event);
    window.addEventListener('keydown', onKey);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('paste', onPaste);
    };
  }, []);

  const zoomIndex = ZOOMS.indexOf(zoom);
  const loaded = content.status !== 'loading' && content.status !== 'failed';
  const info = !loaded || mode !== 'sec' ? null : content.locked ? t.locked : content.lines.length === 0 ? t.noText : content.lines.some((line) => line.scanned) ? t.scanned : null;

  return (
    <div className="space-y-3">
      {/* Uzun sayfada aşağı inince araçlar görünür kalır. */}
      <div data-editor-bar className="sticky top-16 z-20 -mx-4 space-y-1 border-b border-[var(--main-border,var(--border))] bg-[var(--surface)] px-4 sm:-mx-6 sm:px-6">
        <EditorToolbar mode={mode} onMode={changeMode} onImage={() => picker.current?.click()} canUndo={options.past.length > 0} canRedo={options.future.length > 0} onUndo={() => step('geri')} onRedo={() => step('ileri')} />
        <input
          ref={picker}
          type="file"
          data-editor-image
          accept={ACCEPT_ATTRIBUTE.image}
          className="hidden"
          aria-label={t.tools.gorsel}
          onChange={(event) => {
            const image = event.target.files?.[0];
            event.target.value = '';
            if (image) void addImage(image);
          }}
        />
        <EditorProperties
          kind={kind}
          style={style}
          onStyle={changeStyle}
          selected={selected !== null}
          hint={t.hints[mode]}
          onRemove={() => selected && remove([selected.id])}
          onDuplicate={duplicate}
          onType={() => selected && setTypingId(selected.id)}
        />
      </div>
      {notice ? (
        <p role="alert" className={errorBox}>
          {notice}
        </p>
      ) : null}
      {info ? <p className={infoBox}>{info}</p> : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageNav page={page} pageCount={file?.info.pageCount ?? 1} onChange={changePage} />
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label={t.zoomOut} disabled={zoomIndex <= 0} onClick={() => setZoom(ZOOMS[zoomIndex - 1])}>
            <ZoomOut className="h-4 w-4" aria-hidden />
          </Button>
          <span className="w-12 text-center text-sm tabular-nums">{t.zoom(zoom * 100)}</span>
          <Button variant="ghost" size="icon" aria-label={t.zoomIn} disabled={zoomIndex >= ZOOMS.length - 1} onClick={() => setZoom(ZOOMS[zoomIndex + 1])}>
            <ZoomIn className="h-4 w-4" aria-hidden />
          </Button>
        </div>
        <p className={`text-sm ${mutedText}`}>{t.summary(count, editedPages(present))}</p>
      </div>
      <EditorStage
        key={page}
        size={size}
        content={content}
        mode={mode}
        style={style}
        zoom={zoom}
        items={items}
        imageUrls={urls}
        edits={edits}
        selectedId={selectedId}
        typingId={typingId}
        measure={measure}
        onSelect={select}
        onType={(id) => (id === null ? stopTyping() : setTypingId(id))}
        onAdd={add}
        onChange={replace}
        onErase={remove}
        onLine={(edit) => update((current) => commit(current, setLine(current.present, page, edit), `satir-${page}-${edit.id}`))}
      />
    </div>
  );
}

/** Yazılamayacak karakter işlemden önce söylenir. ₺ yedek yazı tipinden gelir. */
export function editorIssue(options: EditorOptions): string | null {
  if (editCount(options.present) === 0) return t.unchanged;
  const check = (page: number, text: string) => {
    const missing = findUnsupportedCharacters(text.replace(/[₺\t]/g, ''));
    return missing.length > 0 ? t.unsupported(page, missing.slice(0, 8).join(' ')) : null;
  };
  for (const item of options.present.items) {
    const issue = item.kind === 'yazi' ? check(item.page, item.text) : null;
    if (issue) return issue;
  }
  for (const [page, lines] of Object.entries(options.present.lines)) {
    for (const line of lines) {
      // Satırda zaten bulunan harf belgenin kendi yazı tipiyle yazılır.
      const issue = check(Number(page), [...line.text].filter((char) => !line.original.includes(char)).join(''));
      if (issue) return issue;
    }
  }
  return null;
}

export const editorTool: ToolModule<EditorOptions> = {
  initialOptions: initialEditor,
  Options: EditorForm,
  ownPreview: true,
  validate: (options, files) => editorIssue(editorFor(options, files)),
  run: async ({ inputs, options, files, client, call }) => {
    const current = editorFor(options, files);
    const { pages, images } = toPageEdits(current);
    const bytes: Uint8Array[] = [];
    for (const image of images) bytes.push(new Uint8Array(await image.arrayBuffer()));
    const output = await client.call('editPdf', [inputs[0], ...bytes], { pages }, call);
    const notes: string[] = [];
    if (current.present.items.some((item) => item.kind === 'karart')) notes.push(t.redactedNote);
    if (Object.values(current.present.lines).some((lines) => lines.some((line) => line.scanned))) notes.push(t.scannedNote);
    return { bytes: output.bytes, pageCount: output.pageCount, operation: t.outputName, extension: 'pdf', mimeType: 'application/pdf', notes };
  },
};

export default function PdfDuzenle({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={editorTool} />;
}
