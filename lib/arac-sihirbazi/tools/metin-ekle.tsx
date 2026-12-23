'use client';

import { useId, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { TextStamp } from '../engine/stamp';
import { cleanStampText, textBoxSize } from '../engine/stamp-layout';
import { useStampFont } from '../hooks/use-stamp-font';
import { messages } from '../messages';
import type { ToolDefinition } from '../registry';
import { CheckboxField } from '../ui/checkbox-field';
import { ColorField } from '../ui/color-field';
import { PlacementBox } from '../ui/placement-box';
import { RangeField } from '../ui/range-field';
import { StampStage, StampText } from '../ui/stamp-stage';
import { errorBox, focusRing, mutedText, warningBox } from '../ui/styles';
import { WizardShell } from '../ui/wizard-shell';
import { StampLayout, textIssue } from './stamp-shared';
import type { ReadyFile, ToolModule, ToolOptionsProps } from './types';

const t = messages.options.text;
const s = messages.options.stamp;

export interface TextItem extends TextStamp {
  id: number;
}

export interface TextToolOptions {
  /** Yerleşim hangi dosyaya ait? Başka dosya seçilirse eski konumlar uygulanmaz. */
  fileId: string | null;
  items: readonly TextItem[];
}

const newItem = (id: number, page: number): TextItem => ({ id, text: '', fontSize: 12, bold: false, color: '#000000', page, left: 72, top: 72 });

export function textsFor(options: TextToolOptions, files: readonly ReadyFile[]): TextToolOptions {
  const file = files[0];
  if (!file || options.fileId === file.id) return options;
  return { fileId: file.id, items: [newItem(1, 1)] };
}

/** 22.12.2026 */
export function formatToday(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(now.getDate())}.${pad(now.getMonth() + 1)}.${now.getFullYear()}`;
}

const filled = (items: readonly TextItem[]) => items.filter((item) => item.text.trim().length > 0);

function TextForm({ options, onChange, files, issue, issueId }: ToolOptionsProps<TextToolOptions>) {
  const id = useId();
  const file = files[0];
  const { items, fileId } = textsFor(options, files);
  const [page, setPage] = useState(items[0]?.page ?? 1);
  const [selectedId, setSelectedId] = useState(items[0]?.id ?? 0);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const font = useStampFont();
  const selected = items.find((item) => item.id === selectedId) ?? items[0];

  const setItems = (next: readonly TextItem[]) => onChange({ fileId, items: next });
  const patch = (itemId: number, change: Partial<TextItem>) => setItems(items.map((item) => (item.id === itemId ? { ...item, ...change } : item)));

  /** Hazır alan imlecin olduğu yere eklenir, imleç sonuna geçer. */
  function insert(text: string) {
    if (!selected) return;
    const area = textRef.current;
    const from = area?.selectionStart ?? selected.text.length;
    const to = area?.selectionEnd ?? from;
    patch(selected.id, { text: selected.text.slice(0, from) + text + selected.text.slice(to) });
    requestAnimationFrame(() => {
      area?.focus();
      area?.setSelectionRange(from + text.length, from + text.length);
    });
  }

  function add() {
    const next = newItem(Math.max(0, ...items.map((item) => item.id)) + 1, page);
    // Yeni metin öncekinin tam üstüne binmesin.
    next.top = 72 + (items.length % 10) * 28;
    setItems([...items, next]);
    setSelectedId(next.id);
    requestAnimationFrame(() => textRef.current?.focus());
  }

  /** Boş metin kullanıcının açtığı sayfaya kendiliğinden gelir; yazılmış metin yalnızca düğmeyle taşınır. */
  function changePage(next: number) {
    setPage(next);
    if (selected && selected.page !== null && selected.text.trim().length === 0) patch(selected.id, { page: next });
  }

  function select(item: TextItem) {
    setSelectedId(item.id);
    if (item.page !== null) setPage(item.page);
  }

  const measured = (item: TextItem) => textBoxSize(cleanStampText(item.text), item.fontSize, font.measure(item.bold));
  const [viewWidth, setViewWidth] = useState(0);
  const tooWide = selected && font.status === 'ready' && viewWidth > 0 && measured(selected).width > viewWidth;

  return (
    <StampLayout
      controls={
        <>
          <div className="space-y-2">
            <p id={`${id}-liste`} className="text-sm font-medium">
              {t.list}
            </p>
            <ul aria-labelledby={`${id}-liste`} className="space-y-1">
              {items.map((item, index) => (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-pressed={item.id === selected?.id}
                    onClick={() => select(item)}
                    className={cn(
                      'flex min-h-[44px] w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-3 text-left text-sm',
                      item.id === selected?.id ? 'border-[var(--primary)]' : 'border-[var(--main-border,var(--border))]',
                      focusRing,
                    )}
                  >
                    <span className="min-w-0 truncate">
                      <span className="font-medium">{t.item(index + 1)}:</span> {item.text.trim() || t.empty}
                    </span>
                    <span className={cn('shrink-0 text-xs', mutedText)}>{t.itemPage(item.page)}</span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={add}>
                <Plus className="mr-1 h-4 w-4" aria-hidden />
                {t.add}
              </Button>
              {items.length > 1 && selected ? (
                <Button
                  variant="ghost"
                  onClick={() => {
                    const next = items.filter((item) => item.id !== selected.id);
                    setItems(next);
                    select(next[0]);
                  }}
                >
                  <Trash2 className="mr-1 h-4 w-4" aria-hidden />
                  {t.remove}
                </Button>
              ) : null}
            </div>
          </div>
          {selected ? (
            <>
              <div className="space-y-1">
                <label htmlFor={`${id}-metin`} className="text-sm font-medium">
                  {t.label}
                </label>
                <textarea
                  id={`${id}-metin`}
                  ref={textRef}
                  rows={3}
                  value={selected.text}
                  spellCheck={false}
                  aria-invalid={issue !== null && textIssue(selected.text) !== null}
                  aria-describedby={`${id}-metin-ipucu ${issueId}`}
                  onChange={(event) => patch(selected.id, { text: event.target.value })}
                  className={cn(
                    'w-full rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] bg-[var(--main-surface-3,var(--surface))] px-3 py-2 text-sm',
                    focusRing,
                  )}
                />
                <p id={`${id}-metin-ipucu`} className={cn('text-xs', mutedText)}>
                  {t.hint}
                </p>
              </div>
              <div role="group" aria-label={t.presets} className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={() => insert(formatToday())}>
                  {t.today}
                </Button>
                {t.presetFields.map((field) => (
                  <Button key={field.label} variant="outline" onClick={() => insert(field.text)}>
                    {field.label}
                  </Button>
                ))}
              </div>
              <RangeField label={t.size} value={selected.fontSize} min={6} max={96} format={s.points} onChange={(fontSize) => patch(selected.id, { fontSize })} />
              <CheckboxField label={t.bold} checked={selected.bold} onChange={(bold) => patch(selected.id, { bold })} />
              <ColorField label={t.color} value={selected.color} onChange={(color) => patch(selected.id, { color })} />
              {selected.page !== null && selected.page !== page ? (
                <Button variant="outline" onClick={() => patch(selected.id, { page })}>
                  {t.moveHere(page)}
                </Button>
              ) : null}
              <CheckboxField label={t.allPages} hint={t.allPagesHint} checked={selected.page === null} onChange={(all) => patch(selected.id, { page: all ? null : page })} />
            </>
          ) : null}
        </>
      }
      preview={
        <>
          {font.status === 'failed' ? (
            <p role="alert" className={errorBox}>
              {s.fontFailed}
            </p>
          ) : null}
          {tooWide ? (
            <p role="alert" className={warningBox}>
              {t.tooWide}
            </p>
          ) : null}
          <p className={`text-xs ${mutedText}`}>{s.dragHint}</p>
          <StampStage file={file?.file} pageCount={file?.info.pageCount ?? 0} page={page} onPageChange={changePage} onView={(view) => setViewWidth(view.width)}>
            {(view) =>
              font.status !== 'ready'
                ? null
                : items.map((item, index) => {
                    if ((item.page !== null && item.page !== page) || item.text.trim().length === 0) return null;
                    const { lines, width, height } = measured(item);
                    return (
                      <PlacementBox
                        key={item.id}
                        view={view}
                        position={item}
                        size={{ width, height }}
                        label={t.box(index + 1)}
                        selected={item.id === selected?.id}
                        onSelect={() => setSelectedId(item.id)}
                        onMove={(position) => patch(item.id, position)}
                      >
                        <StampText lines={lines} size={{ width, height }} fontSize={item.fontSize} scale={view.scale} bold={item.bold} color={item.color} />
                      </PlacementBox>
                    );
                  })
            }
          </StampStage>
        </>
      }
    />
  );
}

export const textTool: ToolModule<TextToolOptions> = {
  initialOptions: { fileId: null, items: [] },
  Options: TextForm,
  ownPreview: true,
  validate: (options, files) => {
    const items = filled(textsFor(options, files).items);
    if (items.length === 0) return s.emptyText;
    for (const item of items) {
      const issue = textIssue(item.text);
      if (issue) return issue;
    }
    return null;
  },
  run: async ({ inputs, options, files, client, call }) => {
    const items = filled(textsFor(options, files).items).map(({ text, fontSize, bold, color, page, left, top }) => ({ text, fontSize, bold, color, page, left, top }));
    const output = await client.call('addTexts', inputs[0], { items }, call);
    return { bytes: output.bytes, pageCount: output.pageCount, operation: t.outputName, extension: 'pdf', mimeType: 'application/pdf' };
  },
};

export default function MetinEkle({ definition }: { definition: ToolDefinition }) {
  return <WizardShell definition={definition} tool={textTool} />;
}
