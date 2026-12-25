'use client';

import { useMemo, useState, type ReactNode } from 'react';
import { ArrowDownUp, CalendarDays, Eye, FileText, Image as ImageIcon, MoreHorizontal, Search, Sheet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DialogFrame } from '@/components/tools/udf/dialog-frame';
import { formatDateTR } from '@/lib/date';
import { describeDocuments, DOCUMENT_KINDS, groupDocuments, sizeName, validDay, type DocumentKind, type DocumentRow, type ListedDocument } from '@/lib/dashboard/case-document-list';
import { ActionMenu, field, menuItem, muted, quietButton } from './action-menu';

export type DocumentDetails = { documentDate: string | null; kind: DocumentKind | null };
const SOURCE = { entered: 'Girilen tarih', name: 'Belge adındaki tarih', found: 'Belgeden okunan tarih', added: 'Eklenme tarihi', none: 'Tarihi bilinmiyor' };

/** Dosyanın belgeleri: aylara bölünmüş, tarih sırasında tek liste. */
export function CaseDocumentList({ items, open, menu, saveDetails, empty }: {
  items: ListedDocument[];
  open: (item: ListedDocument) => void;
  /** Satırın üç nokta menüsündeki işlemler. */
  menu: (item: ListedDocument) => ReactNode;
  /** Hata varsa metnini döndürür. */
  saveDetails: (item: ListedDocument, details: DocumentDetails) => Promise<string | null>;
  empty: ReactNode;
}) {
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<DocumentKind | ''>('');
  const [oldestFirst, setOldestFirst] = useState(false);
  const [dating, setDating] = useState<DocumentRow | null>(null);
  const rows = useMemo(() => describeDocuments(items), [items]);
  const kinds = useMemo(() => [...new Set(rows.map((row) => row.kind))].sort((a, b) => a.localeCompare(b, 'tr')), [rows]);
  // Son belgesi silinen tür süzgeçte asılı kalmasın.
  const activeKind = kind && kinds.includes(kind) ? kind : '';
  const groups = groupDocuments(rows, { query, kind: activeKind, oldestFirst });
  const shown = groups.reduce((sum, group) => sum + group.items.length, 0);

  if (!items.length) return <>{empty}</>;
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-[1_1_14rem]">
          <Search size={16} aria-hidden className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 ${muted}`} />
          <input type="search" aria-label="Belgelerde ara" placeholder="Belgelerde ara" value={query} onChange={(event) => setQuery(event.target.value)} className={`${field} w-full !pl-9`} />
        </label>
        <select aria-label="Belge türü" value={activeKind} onChange={(event) => setKind(event.target.value as DocumentKind | '')} className={field}>
          <option value="">Tüm türler</option>
          {kinds.map((name) => (
            <option key={name} value={name}>
              {name} ({rows.filter((row) => row.kind === name).length})
            </option>
          ))}
        </select>
        <button type="button" onClick={() => setOldestFirst(!oldestFirst)} className={quietButton}>
          <ArrowDownUp size={15} aria-hidden />
          {oldestFirst ? 'Önce en eski' : 'Önce en yeni'}
          <span className="sr-only">, sırayı değiştir</span>
        </button>
      </div>
      <p role="status" className="sr-only">{shown} belge gösteriliyor.</p>
      {!shown && <p className="py-8 text-center text-sm">Bu aramaya uyan belge yok.</p>}
      {groups.map((group) => (
        <section key={group.key} aria-label={group.label} className="mt-5">
          <h3 className={`mb-1 text-xs font-semibold ${muted}`}>{group.label}</h3>
          <ol className="border-t border-[var(--border)]">
            {group.items.map((row) => (
              <li key={row.id} className="flex items-start gap-3 border-b border-[var(--border)] py-3 sm:items-center">
                <time dateTime={row.day || undefined} title={SOURCE[row.source]} className="hidden w-24 shrink-0 text-sm font-medium tabular-nums sm:block">
                  {row.day ? formatDateTR(row.day) : '—'}
                </time>
                <FormatIcon format={row.format} />
                <div className="min-w-0 flex-1">
                  <button type="button" onClick={() => open(row)} className="block max-w-full break-words text-left text-[15px] font-semibold leading-snug hover:underline">
                    {row.name}
                  </button>
                  <p className={`mt-0.5 flex flex-wrap gap-x-2 text-xs ${muted}`}>
                    <span className="font-medium sm:hidden">{row.day ? formatDateTR(row.day) : 'Tarihi bilinmiyor'}</span>
                    <span>{[row.kind, row.format, row.size ? sizeName(row.size) : ''].filter(Boolean).join(' · ')}</span>
                    {row.source !== 'added' && row.addedAt && <span>Eklendi {formatDateTR(row.addedAt)}</span>}
                    {row.clientVisible && (
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--text)]">
                        <Eye size={13} aria-hidden /> Müvekkil görüyor
                      </span>
                    )}
                  </p>
                </div>
                <ActionMenu label={`${row.name} işlemleri`} beside trigger={<MoreHorizontal size={18} aria-hidden />} className="min-w-10 !px-0">
                  {menu(row)}
                  <button type="button" className={menuItem} onClick={() => setDating(row)}>
                    <CalendarDays size={16} aria-hidden /> Tarih ve türü düzenle
                  </button>
                </ActionMenu>
              </li>
            ))}
          </ol>
        </section>
      ))}
      {dating && <DetailsDialog row={dating} close={() => setDating(null)} save={saveDetails} />}
    </div>
  );
}

function FormatIcon({ format }: { format: string }) {
  const Icon = /^(JPE?G|PNG)$/.test(format) ? ImageIcon : format === 'XLSX' ? Sheet : FileText;
  return (
    <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[color-mix(in_srgb,var(--surface),var(--primary)_12%)]">
      <Icon size={18} />
    </span>
  );
}

function DetailsDialog({ row, close, save }: { row: DocumentRow; close: () => void; save: (item: ListedDocument, details: DocumentDetails) => Promise<string | null> }) {
  const [day, setDay] = useState(row.day);
  const [kind, setKind] = useState<DocumentKind>(row.kind);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const edited = row.source === 'entered' || !!row.chosenKind;
  async function submit(reset: boolean) {
    const changedDay = day !== row.day || row.source === 'entered';
    if (!reset && changedDay && !validDay(day)) return setError('Geçerli bir tarih seçin.');
    setBusy(true);
    setError('');
    const problem = await save(row, {
      // Dokunulmayan alan "girilmiş" sayılmaz; kendiliğinden okunan değer olarak kalır.
      documentDate: !reset && changedDay ? day : null,
      kind: !reset && (kind !== row.kind || row.chosenKind) ? kind : null,
    });
    setBusy(false);
    if (problem) setError(problem);
    else close();
  }
  return (
    <DialogFrame title="Tarih ve tür" close={close} busy={busy}>
      <form
        noValidate
        className="space-y-4 text-sm"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(false);
        }}
      >
        <p className="break-words font-medium">{row.name}</p>
        <p>
          Liste bu tarihe göre sıralanır.
          {row.source !== 'none' && ` Şu anki: ${SOURCE[row.source].toLocaleLowerCase('tr')}.`}
          {row.addedAt && ` Dosyaya eklenme: ${formatDateTR(row.addedAt)}.`}
          {row.code && ` Belge kodu: ${row.code}.`}
        </p>
        <label className="block font-medium">
          Tarih
          <input type="date" min="1900-01-01" max="2100-12-31" value={day} aria-invalid={!!error || undefined} aria-describedby={error ? 'belge-tarihi-hata' : undefined} onChange={(event) => setDay(event.target.value)} className={`${field} mt-1 block w-full`} />
        </label>
        <label className="block font-medium">
          Tür
          <select value={kind} onChange={(event) => setKind(event.target.value as DocumentKind)} className={`${field} mt-1 block w-full`}>
            {DOCUMENT_KINDS.map((name) => <option key={name}>{name}</option>)}
          </select>
        </label>
        {error && <p id="belge-tarihi-hata" role="alert" className="field-error font-medium">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {edited && (
            <Button type="button" variant="outline" disabled={busy} onClick={() => void submit(true)}>Girdiklerimi kaldır</Button>
          )}
          <Button type="button" variant="outline" disabled={busy} onClick={close}>Vazgeç</Button>
          <Button type="submit" disabled={busy}>{busy ? 'Kaydediliyor…' : 'Kaydet'}</Button>
        </div>
      </form>
    </DialogFrame>
  );
}
