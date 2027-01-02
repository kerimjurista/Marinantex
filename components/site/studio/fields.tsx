'use client';

import { useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, Camera, Eye, EyeOff, Heading, List, Trash2 } from 'lucide-react';
import { PhotoDialog } from '@/components/personalization/photo-dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import type { DraftFinding } from '@/lib/site/ad-check';
import { cn } from '@/lib/utils';

export const card = 'space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5';
export const labelClass = 'text-sm font-medium';
export const hint = 'text-sm text-[var(--secondary)]';

export function Findings({ items }: { items: DraftFinding[] }) {
  if (!items.length) return null;
  return (
    <ul className="space-y-1.5 text-sm">
      {items.map((item, at) => (
        <li key={at} className="rounded-lg border-l-4 border-[var(--warning,#b45309)] bg-[color-mix(in_srgb,var(--warning,#b45309)_10%,var(--surface))] px-3 py-2">
          <strong>“{item.found}”</strong> {item.kind.toLocaleLowerCase('tr')} sayılabilir. {item.advice}
        </li>
      ))}
    </ul>
  );
}

/** Yazılı bilginin sitede görünüp görünmediğini gösterir ve değiştirir. */
export function Shown({ on, name, onChange, off = 'Gizli', small = false }: { on: boolean; name: string; onChange: () => void; off?: string; /** Açıkken yalnız göz simgesi durur. */ small?: boolean }) {
  const Icon = on ? Eye : EyeOff;
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={`${name} sitede görünsün`} title={on ? 'Görünüyor, gizlemek için basın' : 'Görünmüyor, göstermek için basın'} onClick={onChange}
      className={cn('inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium', on ? 'border-transparent text-[var(--secondary)] hover:border-[var(--border)]' : 'border-[var(--border)] bg-[var(--bg,var(--background))] text-[var(--text)]')}>
      <Icon size={14} aria-hidden />{on ? (small ? null : 'Görünüyor') : off}
    </button>
  );
}

export function PartHead({ title, note, action, htmlFor }: { title: string; note?: ReactNode; action?: ReactNode; htmlFor?: string }) {
  return (
    <div className="space-y-1">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <h2 className="min-w-0 text-lg font-semibold">{htmlFor ? <label htmlFor={htmlFor}>{title}</label> : title}</h2>
        {action}
      </div>
      {note && <p className={hint}>{note}</p>}
    </div>
  );
}

export function Check({ id, checked, onChange, title, note }: { id?: string; checked: boolean; onChange: (on: boolean) => void; title: string; note?: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-start gap-3">
      <input id={id} type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--primary)]" />
      <span><span className="block font-medium">{title}</span>{note && <span className={cn('block', hint)}>{note}</span>}</span>
    </label>
  );
}

/** Listedeki öğeyi bir yukarı veya aşağı taşır. */
export function moved<T>(list: readonly T[], at: number, by: number): T[] {
  const next = [...list];
  [next[at], next[at + by]] = [next[at + by], next[at]];
  return next;
}
const tool = 'disabled:!border-transparent disabled:!bg-transparent disabled:opacity-30';
export function RowTools({ name, at, count, move, remove }: { name: string; at: number; count: number; move: (by: number) => void; remove?: () => void }) {
  return (
    <div className="flex shrink-0 items-center">
      <Button variant="ghost" size="icon" aria-label={`${name}: yukarı taşı`} disabled={at === 0} className={tool} onClick={() => move(-1)}><ArrowUp size={17} aria-hidden /></Button>
      <Button variant="ghost" size="icon" aria-label={`${name}: aşağı taşı`} disabled={at === count - 1} className={tool} onClick={() => move(1)}><ArrowDown size={17} aria-hidden /></Button>
      {remove && <Button variant="ghost" size="icon" aria-label={`${name}: sil`} onClick={remove}><Trash2 size={17} aria-hidden /></Button>}
    </div>
  );
}

/** Düz metin alanı. Düğmeler imlecin olduğu satırı ara başlığa veya maddeye çevirir; avukat işaret ezberlemez. */
export function RichField({ id, label, value, max, rows = 8, placeholder, lang, onChange }: { id: string; label: string; value: string; max: number; rows?: number; placeholder?: string; lang?: string; onChange: (value: string) => void }) {
  const box = useRef<HTMLTextAreaElement>(null);
  const mark = (sign: '## ' | '- ') => {
    const area = box.current!;
    const start = value.lastIndexOf('\n', area.selectionStart - 1) + 1;
    const stop = value.indexOf('\n', Math.max(area.selectionEnd - (area.selectionEnd > area.selectionStart && value[area.selectionEnd - 1] === '\n' ? 1 : 0), start));
    const end = stop < 0 ? value.length : stop;
    const lines = value.slice(start, end).split('\n');
    const all = lines.every((line) => line.startsWith(sign));
    const next = lines.map((line) => (all ? line.slice(sign.length) : sign + line.replace(/^(## |- )/, ''))).join('\n');
    const whole = value.slice(0, start) + next + value.slice(end);
    if (whole.length > max) return;
    onChange(whole);
    requestAnimationFrame(() => { area.focus(); area.setSelectionRange(start + next.length, start + next.length); });
  };
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className={labelClass}>{label}</label>
        <div className="flex gap-1">
          <Button size="sm" variant="ghost" onClick={() => mark('## ')}><Heading size={15} aria-hidden />Ara başlık</Button>
          <Button size="sm" variant="ghost" onClick={() => mark('- ')}><List size={15} aria-hidden />Madde</Button>
        </div>
      </div>
      <Textarea ref={box} id={id} lang={lang} value={value} maxLength={max} rows={rows} placeholder={placeholder} className="resize-y" onChange={(event) => onChange(event.target.value)} />
      {/^(## |- )/m.test(value) && <p className={hint}>“## ” ile başlayan satır ara başlık, “- ” ile başlayan satır madde olarak görünür. İşaretler sitede yazmaz.</p>}
    </div>
  );
}

/** Geniş fotoğraf seçme, kırpma ve yükleme. */
export function WidePhoto({ owner, value, name, onChange }: { owner: string | null; value: string | null; name: string; onChange: (id: string | null) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState('');
  if (!owner) return <p className={hint}>Fotoğraf eklemek için <a className="font-semibold underline" href="/signup?switch=1">ücretsiz üye olun</a>.</p>;
  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    event.target.value = '';
    setNote(chosen && chosen.size > 25 * 1024 * 1024 ? 'Fotoğraf 25 MB’tan küçük olmalı.' : '');
    if (chosen && chosen.size <= 25 * 1024 * 1024) setFile(chosen);
  };
  async function upload(blob: Blob) {
    const response = await fetch(`/api/site/photo?owner=${owner}&tur=giris`, { method: 'PUT', body: blob });
    const body = (await response.json().catch(() => ({}))) as { id?: string; error?: string };
    if (!response.ok || !body.id) throw new Error(body.error ?? 'Fotoğraf kaydedilemedi. Tekrar deneyin.');
    onChange(body.id);
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      {value && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/site/photo?id=${value}`} alt={`${name} fotoğrafı`} className="aspect-[16/10] w-28 rounded-lg border border-[var(--border)] object-cover" />
      )}
      <input ref={picker} type="file" accept="image/*" hidden onChange={choose} />
      <Button variant="outline" size="sm" onClick={() => picker.current?.click()}><Camera size={16} aria-hidden />{value ? 'Başka fotoğraf' : 'Fotoğraf ekle'}</Button>
      {value && <Button variant="ghost" size="sm" onClick={() => onChange(null)}><Trash2 size={16} aria-hidden />Kaldır</Button>}
      {note && <p role="status" className="text-sm">{note}</p>}
      {file && <PhotoDialog file={file} kind="scene" close={() => setFile(null)} upload={upload} />}
    </div>
  );
}
