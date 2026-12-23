'use client';

import { useState, type FormEvent } from 'react';
import type { Editor } from '@tiptap/react';
import { ptToPx, pxToPt } from '@/apps/web/lib/editor/udf/units';
import { blockPx, cmToPx, formatBlocks, pxToCm, selectedBlocks } from '@/apps/web/lib/editor/word-tools';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DialogError, DialogFrame } from './dialog-frame';
import { formatDecimal, parseDecimal } from './decimal';

type Special = 'none' | 'first' | 'hanging';

const FIELD = 'h-10 w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-3';
const LIMITS = { indent: 12, gap: 200, line: { min: 1, max: 5 } };
const DEFAULT_SPECIAL_CM = 1.25;

/** Word'deki Paragraf penceresi: hizalama, girinti ve aralıklar. Seçili bütün paragraflara uygulanır. */
export function ParagraphDialog({ editor, close }: { editor: Editor; close: () => void }) {
  const blocks = selectedBlocks(editor.state);
  const attrs = (blocks[0]?.node.attrs ?? {}) as Record<string, unknown>;
  const listOnly = blocks.length > 0 && blocks.every((block) => block.inList);
  const indent = pxToCm(blockPx(attrs.textIndent));
  const hanging = Math.max(0, -indent);
  const [alignment, setAlignment] = useState(String(attrs.textAlign || 'left'));
  // Word gibi: asılı girintide soldaki değer ilk satırın yeridir.
  const [left, setLeft] = useState(formatDecimal(Math.max(0, pxToCm(blockPx(attrs.marginLeft)) - hanging)));
  const [right, setRight] = useState(formatDecimal(pxToCm(blockPx(attrs.marginRight))));
  const [special, setSpecial] = useState<Special>(indent > 0 ? 'first' : indent < 0 ? 'hanging' : 'none');
  const [specialBy, setSpecialBy] = useState(formatDecimal(Math.abs(indent) || DEFAULT_SPECIAL_CM));
  const [before, setBefore] = useState(formatDecimal(Math.round(pxToPt(blockPx(attrs.marginTop)) * 10) / 10));
  const [after, setAfter] = useState(formatDecimal(Math.round(pxToPt(blockPx(attrs.marginBottom)) * 10) / 10));
  const [line, setLine] = useState(formatDecimal(Number(attrs.lineHeight) || 1));
  const [error, setError] = useState('');

  const between = (raw: string, min: number, max: number) => {
    const value = parseDecimal(raw);
    return value !== null && value >= min && value <= max ? value : null;
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    const values = {
      left: between(left, 0, LIMITS.indent),
      right: between(right, 0, LIMITS.indent),
      by: special === 'none' ? 0 : between(specialBy, 0, LIMITS.indent),
      before: between(before, 0, LIMITS.gap),
      after: between(after, 0, LIMITS.gap),
      line: between(line, LIMITS.line.min, LIMITS.line.max),
    };
    if (values.left === null || values.right === null || values.by === null) return setError(`Girintiler 0 ile ${LIMITS.indent} cm arasında olmalı.`);
    if (values.before === null || values.after === null) return setError(`Paragraf boşlukları 0 ile ${LIMITS.gap} nk arasında olmalı.`);
    if (values.line === null) return setError('Satır aralığı 1 ile 5 arasında olmalı.');
    const px = (value: number) => (value ? `${value}px` : null);
    const hangs = special === 'hanging' ? values.by : 0;
    formatBlocks(editor, {
      textAlign: alignment,
      marginLeft: px(cmToPx(values.left + hangs)),
      marginRight: px(cmToPx(values.right)),
      textIndent: px(cmToPx(special === 'hanging' ? -values.by : values.by)),
      marginTop: px(ptToPx(values.before)),
      marginBottom: px(ptToPx(values.after)),
      lineHeight: values.line === 1 ? null : String(values.line),
    });
    close();
  }

  const field = (label: string, value: string, change: (value: string) => void, unit: string, disabled = false) => (
    <label className="block space-y-1 text-sm">
      <span>
        {label} <span className="text-[var(--secondary)]">({unit})</span>
      </span>
      <Input inputMode="decimal" value={value} disabled={disabled} onChange={(event) => change(event.target.value)} />
    </label>
  );

  return (
    <DialogFrame title="Paragraf ayarları" close={close}>
      <form onSubmit={submit} className="space-y-5">
        <label className="block space-y-1 text-sm">
          <span>Hizalama</span>
          <select value={alignment} className={FIELD} onChange={(event) => setAlignment(event.target.value)}>
            <option value="left">Sola</option>
            <option value="center">Ortaya</option>
            <option value="right">Sağa</option>
            <option value="justify">İki yana yasla</option>
          </select>
        </label>
        <fieldset className="space-y-3">
          <legend className="text-sm font-medium">Girinti</legend>
          {listOnly && <p className="text-sm text-[var(--secondary)]">Listede sol girintiyi liste belirler; araç çubuğundaki girinti düğmelerini kullanın.</p>}
          <div className="grid grid-cols-2 gap-4">
            {field('Sol', left, setLeft, 'cm', listOnly)}
            {field('Sağ', right, setRight, 'cm')}
            <label className="block space-y-1 text-sm">
              <span>Özel</span>
              <select value={special} disabled={listOnly} className={FIELD} onChange={(event) => setSpecial(event.target.value as Special)}>
                <option value="none">Yok</option>
                <option value="first">İlk satır içeride</option>
                <option value="hanging">İlk satır dışarıda (asılı)</option>
              </select>
            </label>
            {field('Ölçü', specialBy, setSpecialBy, 'cm', listOnly || special === 'none')}
          </div>
        </fieldset>
        <fieldset className="space-y-3">
          <legend className="text-sm font-medium">Aralık</legend>
          <div className="grid grid-cols-3 gap-4">
            {field('Önce', before, setBefore, 'nk')}
            {field('Sonra', after, setAfter, 'nk')}
            {field('Satır', line, setLine, 'kat')}
          </div>
        </fieldset>
        {blocks.length > 1 && <p className="text-sm text-[var(--secondary)]">Seçili {blocks.length} paragrafın hepsine uygulanır.</p>}
        <DialogError>{error}</DialogError>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={close}>
            Vazgeç
          </Button>
          <Button type="submit">Uygula</Button>
        </div>
      </form>
    </DialogFrame>
  );
}
