'use client';

import { useState, type ReactNode } from 'react';
import type { Route } from 'next';
import { CalendarPlus, ChevronDown, Clock3, ListPlus, PenLine, Plus } from 'lucide-react';
import { WorkspaceLink as Link } from '@/components/guest/context';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { formatDateTR, formatTimeTR, todayKey } from '@/lib/date';
import { CaseRecordDialog } from './case-record-dialog';
import { ActionMenu, field, menuItem, muted, panel, quietButton } from './action-menu';

export const CASE_STATUS = { open: 'Açık', in_progress: 'İlerliyor', closed: 'Kapalı', archived: 'Arşiv' };
export type CaseStatus = keyof typeof CASE_STATUS;
export type AgendaEntry = { id: string; title: string; when: string; source: string; description?: string | null; undated?: boolean; done?: boolean };
/** Görevde saat çoğu zaman yazılmaz; duruşma ve etkinlikte saat her zaman gösterilir. */
export const entryDate = (entry: Pick<AgendaEntry, 'when' | 'source'>) =>
  entry.source === 'timeline_event' ? `${formatDateTR(entry.when)} · ${formatTimeTR(entry.when)}` : formatDateTR(entry.when);
export const isActive = (status: string) => ['open', 'in_progress'].includes(status);

/** Dosyanın adı, kimliği ve en sık işlemleri; örnek ve gerçek dosyada aynıdır. */
export function CaseHeader({ title, code, fileNo, status, clients, clientName, lawyer, tags, agenda, caseId, query, onStatus, busy, links, notice }: {
  title: string;
  code?: string | null;
  fileNo?: string | null;
  status: CaseStatus;
  clients: Array<{ id: string; fullName: string }>;
  clientName?: string | null;
  lawyer?: string | null;
  tags: string[];
  agenda: AgendaEntry[];
  caseId: string;
  /** İşlem ekranlarına taşınan dosya bilgisi (caseId=…). */
  query: string;
  /** Verilmezse durum yalnız okunur. */
  onStatus?: (status: CaseStatus) => void;
  busy?: boolean;
  links?: ReactNode;
  notice?: ReactNode;
}) {
  const [adding, setAdding] = useState<'event' | 'task' | null>(null);
  const [closing, setClosing] = useState<CaseStatus | null>(null);
  const today = todayKey();
  const next = agenda
    .filter((entry) => !entry.undated && !entry.done && todayKey(entry.when) >= today)
    .sort((a, b) => Date.parse(a.when) - Date.parse(b.when))[0];
  const facts: Array<[string, ReactNode]> = [
    ['Dosya no', fileNo],
    ['Dosya kodu', code],
    ['Müvekkil', clients.length
      ? clients.map((client, index) => (
          <span key={client.id}>
            {index > 0 && ', '}
            <Link href={('/dashboard/clients/' + client.id) as Route} className="underline underline-offset-4">{client.fullName}</Link>
          </span>
        ))
      : clientName || 'Müvekkil atanmadı'],
    ['Avukat', lawyer],
    ['Etiket', tags.join(', ')],
    ['Sıradaki', next && `${entryDate(next)} · ${next.title}`],
  ];
  return (
    <header className={panel}>
      <Link href="/dashboard/cases" className={`inline-block py-1 text-sm hover:underline ${muted}`}>← Dosyalar</Link>
      <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
        <h1 className="min-w-0 flex-[1_1_18rem] break-words font-serif text-2xl leading-tight sm:text-3xl">{title}</h1>
        <div className="flex flex-wrap items-center gap-2">
          {onStatus ? (
            <select aria-label="Dosya durumu" value={status} disabled={busy} onChange={(event) => {
              const picked = event.target.value as CaseStatus;
              if (isActive(picked) || !isActive(status)) onStatus(picked);
              else setClosing(picked);
            }} className={`${field} font-medium`}>
              {Object.entries(CASE_STATUS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          ) : (
            <span className="rounded-full border border-[var(--border)] px-3 py-1 text-sm font-medium">{CASE_STATUS[status]}</span>
          )}
          {onStatus && isActive(status) && (
            <ActionMenu label="İşlem ekle" trigger={<><Plus size={16} aria-hidden /> İşlem ekle <ChevronDown size={15} aria-hidden /></>}>
              <button type="button" className={menuItem} onClick={() => setAdding('event')}><CalendarPlus size={16} aria-hidden /> Duruşma ekle</button>
              <button type="button" className={menuItem} onClick={() => setAdding('task')}><ListPlus size={16} aria-hidden /> Görev ekle</button>
              <Link href={('/tools/sure-hesaplayici?' + query) as Route} className={menuItem}><Clock3 size={16} aria-hidden /> Süre hesapla</Link>
              <Link href={('/tools/udf?dilekce=1&' + query) as Route} className={menuItem}><PenLine size={16} aria-hidden /> Dilekçe hazırla</Link>
            </ActionMenu>
          )}
          {links}
        </div>
      </div>
      <dl className="mt-3 flex flex-wrap gap-x-7 gap-y-2 text-sm">
        {facts.filter(([, value]) => value).map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className={`text-xs ${muted}`}>{label}</dt>
            <dd className="break-words font-medium">{value}</dd>
          </div>
        ))}
      </dl>
      {notice}
      {adding && <CaseRecordDialog caseId={caseId} kind={adding} close={() => setAdding(null)} />}
      {closing && onStatus && (
        <ConfirmDialog
          title={closing === 'archived' ? 'Dosya arşive alınsın mı?' : 'Dosya kapatılsın mı?'}
          action={closing === 'archived' ? 'Arşive al' : 'Dosyayı kapat'}
          destructive={false}
          cancel={() => setClosing(null)}
          confirm={() => {
            setClosing(null);
            onStatus(closing);
          }}
        >
          <p className="break-words font-medium">{title}</p>
          <p>Kapalı ve arşivdeki dosyalar etkin dosyalar arasında görünmez. Kayıtlar silinmez, dosyayı istediğiniz zaman yeniden açabilirsiniz.</p>
        </ConfirmDialog>
      )}
    </header>
  );
}

/** Dosyanın duruşma ve görevleri; yaklaşan kayıt üstte. */
export function CaseAgenda({ entries, caseId, query, active, state, retry, footer }: { entries: AgendaEntry[]; caseId: string; query: string; active: boolean; state?: 'loading' | 'error'; retry?: () => void; footer?: ReactNode }) {
  const [adding, setAdding] = useState<'event' | 'task' | null>(null);
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      {adding && <CaseRecordDialog caseId={caseId} kind={adding} close={() => setAdding(null)} />}
      {(['timeline_event', 'task_deadline'] as const).map((source) => {
        const task = source === 'task_deadline';
        const path = task ? '/dashboard/tasks' : '/dashboard/calendar';
        const list = entries
          .filter((entry) => entry.source === source)
          .sort((a, b) => Number(!!a.undated) - Number(!!b.undated) || Date.parse(a.when) - Date.parse(b.when));
        return (
          <section key={source} className={panel}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">{task ? 'Görevler' : 'Duruşmalar ve etkinlikler'}</h2>
              {active && (
                <button type="button" className={quietButton} onClick={() => setAdding(task ? 'task' : 'event')}>
                  <Plus size={16} aria-hidden /> {task ? 'Görev ekle' : 'Duruşma ekle'}
                </button>
              )}
            </div>
            {state ? (
              <p role="status" className="py-3 text-sm">{state === 'loading' ? 'Yükleniyor…' : 'Kayıtlar alınamadı.'}{state === 'error' && retry && <button type="button" className="ml-1 font-semibold underline underline-offset-4" onClick={retry}>Tekrar dene</button>}</p>
            ) : !list.length ? (
              <p className={`py-3 text-sm ${muted}`}>Henüz kayıt yok.</p>
            ) : (
              <ul>
                {list.map((entry) => (
                  <li key={entry.id} className="border-t border-[var(--border)] py-2.5 text-sm">
                    <Link href={(path + '?' + query + '&record=' + encodeURIComponent(entry.id)) as Route} className="flex flex-wrap items-baseline gap-x-3 hover:underline">
                      <span className={`${task ? 'w-24' : 'w-36'} shrink-0 tabular-nums`}>{entry.undated ? 'Tarihsiz' : entryDate(entry)}</span>
                      <span className="min-w-0 flex-1 break-words font-medium">{entry.title}{entry.done ? ' · Tamamlandı' : ''}</span>
                    </Link>
                    {entry.description && <p className={`mt-1 break-words ${muted}`}>{entry.description}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
      {footer}
    </div>
  );
}
