'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Input } from '@/components/ui/input';
import { timeZone } from '@/lib/date';
import { siteUrl, type Identity } from '@/lib/site/address';
import { REASONS, type SiteReport } from '@/lib/site/report';
import { ProGift, ProTasks, type ProWork } from './pro-admin';

type Item = { id: string; request: Identity | null; sentAt: string | null; approved: Identity | null; blocked: string | null; address: string | null; online: boolean };
type Action = 'approve' | 'reject' | 'block' | 'unblock';

const card = 'space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 text-sm';
const day = (at: string) => new Date(at).toLocaleString('tr-TR', { timeZone, day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

const Who = ({ identity }: { identity: Identity }) => (
  <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1">
    {([['Ad', `${identity.title} ${identity.name}`], ['Büro', identity.office], ['Baro', identity.bar], ['Sicil no', identity.registry]] as const).filter(([, value]) => value).map(([label, value]) => (
      <div key={label} className="contents"><dt className="text-[var(--secondary)]">{label}</dt><dd className="font-medium">{value}</dd></div>
    ))}
  </dl>
);

function Card({ item, waiting, gift, act }: { item: Item; waiting: boolean; gift?: ReactNode; act: (item: Item, action: Action, value?: string) => Promise<string | null> }) {
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (action: Action, value?: string) => {
    setBusy(true);
    setError((await act(item, action, value)) ?? '');
    setBusy(false);
  };
  const identity = (waiting ? item.request : item.approved) ?? item.request;
  const reason = (action: Action, label: string) => (
    <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); void run(action, note); }}>
      <div className="min-w-0 flex-1 basis-56 space-y-1.5">
        <label htmlFor={`neden-${item.id}-${action}`} className="font-medium">Neden</label>
        <Input id={`neden-${item.id}-${action}`} value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} />
      </div>
      <Button type="submit" variant="outline" disabled={busy || note.trim().length < 5} className="disabled:opacity-50">{label}</Button>
    </form>
  );
  return (
    <li className={card}>
      {identity && <Who identity={identity} />}
      {waiting && item.sentAt && <p className="text-[var(--secondary)]">Gönderildi: {day(item.sentAt)}</p>}
      {waiting && item.approved && <p>Daha önce onaylanan: {item.approved.title} {item.approved.name}, {item.approved.bar}, {item.approved.registry}</p>}
      {waiting ? (
        <>
          <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); void run('approve', code); }}>
            <div className="min-w-0 flex-1 basis-56 space-y-1.5">
              <label htmlFor={`kod-${item.id}`} className="font-medium">Avukatın telefonda söylediği kod</label>
              <Input id={`kod-${item.id}`} value={code} inputMode="numeric" maxLength={6} autoComplete="off" onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))} />
            </div>
            <Button type="submit" disabled={busy || code.length !== 6} className="disabled:opacity-50">Onayla</Button>
          </form>
          {reason('reject', 'Reddet')}
        </>
      ) : item.blocked !== null ? (
        <>
          <p>Kapatıldı. Neden: {item.blocked}</p>
          <Button variant="outline" disabled={busy} onClick={() => void run('unblock')}>Engeli kaldır</Button>
        </>
      ) : (
        <>
          <p>{item.online && item.address ? <a className="break-all font-medium underline" href={siteUrl(item.address)} target="_blank" rel="noreferrer">{siteUrl(item.address).slice(8)}</a> : 'Yayında değil'}</p>
          {gift}
          {reason('block', 'Siteyi kapat')}
        </>
      )}
      {error && <p role="alert" className="text-[var(--error)]">{error}</p>}
    </li>
  );
}

/** Ziyaretçi bildirimi: siteyi aç, gerekiyorsa kapat, incelendi diye kapat. */
function Report({ report, item, act, reviewed }: { report: SiteReport; item?: Item; act: (item: Item, action: Action, value?: string) => Promise<string | null>; reviewed: (id: string) => Promise<string | null> }) {
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);
  const [note, setNote] = useState('Ziyaretçi bildirimi: ' + REASONS[report.reason].tr);
  const [error, setError] = useState('');
  const run = async (work: () => Promise<string | null>) => {
    setBusy(true);
    setError((await work()) ?? '');
    setBusy(false);
  };
  const name = item?.approved?.name ?? report.address;
  return (
    <li className={card}>
      <p className="font-semibold">{REASONS[report.reason].tr}</p>
      <p><a className="break-all font-medium underline" href={`https://${report.address}`} target="_blank" rel="noreferrer">{report.address}</a>{item?.approved && `, ${item.approved.title} ${item.approved.name}`}. {day(report.created_at)}</p>
      <p className="whitespace-pre-line [overflow-wrap:anywhere]">{report.message}</p>
      {report.email && <p>Yanıt için: <a className="break-all underline" href={`mailto:${report.email}`}>{report.email}</a></p>}
      {item && item.blocked !== null && <p className="font-medium">Bu site kapalı.</p>}
      <div className="flex flex-wrap gap-2">
        {item && item.blocked === null && <Button size="sm" variant="destructive" disabled={busy} aria-label={`Siteyi kapat: ${name}`} onClick={() => setClosing(true)}>Siteyi kapat</Button>}
        <Button size="sm" variant="outline" disabled={busy} aria-label={`İncelendi: ${name}`} onClick={() => void run(() => reviewed(report.id))}>İncelendi, listeden çıkar</Button>
      </div>
      {error && <p role="alert" className="text-[var(--error)]">{error}</p>}
      {closing && item && (
        <ConfirmDialog title={`${report.address} kapatılsın mı?`} action="Siteyi kapat" cancel={() => setClosing(false)} confirm={() => { if (note.trim().length < 5) return; setClosing(false); void run(() => act(item, 'block', note)); }}>
          <p>Site en geç bir dakika içinde ziyaretçilere kapanır. Avukat nedeni kendi ekranında görür, siz engeli kaldırmadan yeniden yayınlayamaz.</p>
          <label className="block space-y-1.5"><span className="font-medium">Avukatın göreceği neden</span><Input value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} /></label>
        </ConfirmDialog>
      )}
    </li>
  );
}

export function SiteApprovals() {
  const [reports, setReports] = useState<SiteReport[] | null>([]);
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<Item[] | null>(null);
  const [problem, setProblem] = useState('');
  const [work, setWork] = useState<ProWork | null>(null);
  const loadWork = useCallback(async () => {
    const response = await fetch('/api/pro/admin', { cache: 'no-store' }).catch(() => null);
    if (response?.ok) setWork((await response.json()) as ProWork);
  }, []);
  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/site/approvals', { cache: 'no-store' });
      if (response.status === 404 || response.status === 401 || response.status === 403) return setProblem('Bu ekran yalnız yöneticiye açıktır.');
      if (!response.ok) throw new Error();
      const answer = (await response.json()) as { items: Item[]; reports: SiteReport[] | null };
      setItems(answer.items);
      setReports(answer.reports);
      setProblem('');
    } catch {
      setProblem('Liste alınamadı. Bağlantınızı kontrol edip sayfayı yenileyin.');
    }
  }, []);
  useEffect(() => { void load(); void loadWork(); }, [load, loadWork]);

  async function act(item: Item, action: Action, value = ''): Promise<string | null> {
    try {
      const response = await fetch('/api/site/approvals', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, id: item.id, ...(action === 'approve' ? { code: value } : { note: value, sentAt: item.sentAt }) }),
      });
      if (!response.ok) return ((await response.json()) as { error?: string }).error ?? 'İşlem yapılamadı.';
      await load();
      return null;
    } catch {
      return 'İşlem yapılamadı. Bağlantınızı kontrol edin.';
    }
  }

  async function reviewed(id: string): Promise<string | null> {
    try {
      const response = await fetch('/api/site/approvals', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'reviewed', id }) });
      if (!response.ok) return 'Kaydedilemedi.';
      await load();
      return null;
    } catch {
      return 'Kaydedilemedi. Bağlantınızı kontrol edin.';
    }
  }

  if (problem) return <p role="alert" className={card}>{problem}</p>;
  if (!items) return <div role="status" aria-label="Liste yükleniyor" className="h-60 animate-pulse rounded-2xl bg-[var(--border)]" />;
  const waiting = items.filter((item) => item.request && item.blocked === null);
  const known = items.filter((item) => item.approved || item.blocked !== null);
  const wanted = search.trim().toLocaleLowerCase('tr');
  const shown = wanted ? known.filter(({ approved, address }) => [approved?.name, approved?.office, approved?.registry, address].some((text) => text?.toLocaleLowerCase('tr').includes(wanted))) : known;
  return (
    <div className="max-w-3xl space-y-8">
      {reports === null ? <p role="alert" className="text-sm">Ziyaretçi bildirimleri alınamadı. Sayfayı yenileyin.</p> : reports.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Ziyaretçi bildirimleri ({reports.length})</h2>
          <ul className="space-y-3">{reports.map((report) => <Report key={report.id} report={report} item={items.find(({ id }) => id === report.owner)} act={act} reviewed={reviewed} />)}</ul>
        </section>
      )}
      {work && <ProTasks work={work} reload={loadWork} />}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Onay bekleyenler ({waiting.length})</h2>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>Avukatı <a className="underline" href="https://www.barobirlik.org.tr" target="_blank" rel="noreferrer">Barolar Birliği</a> veya kendi barosunun levhasında ad ve sicil numarasıyla bulun.</li>
          <li>Levhadaki telefondan arayın, orada yoksa barosundan isteyin. Avukatın siteye yazdığı numarayı kullanmayın.</li>
          <li>Ekranında gördüğü altı rakamlı kodu isteyip buraya yazın.</li>
        </ol>
        {waiting.length ? <ul className="space-y-3">{waiting.map((item) => <Card key={item.id + item.sentAt} item={item} waiting act={act} />)}</ul> : <p className="text-sm text-[var(--secondary)]">Bekleyen istek yok.</p>}
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Onaylı avukatlar ({known.length})</h2>
        {known.length > 5 && <div className="space-y-1.5 text-sm"><label htmlFor="site-ara" className="font-medium">Ad, büro, sicil no veya adresle ara</label><Input id="site-ara" type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></div>}
        {known.length > 0 && !shown.length && <p role="status" className="text-sm">Aramanıza uyan avukat yok.</p>}
        {known.length ? <ul className="space-y-3">{shown.map((item) => <Card key={item.id + String(item.blocked)} item={item} waiting={false} act={act} gift={work && item.approved && <ProGift id={item.id} name={item.approved.name} until={work.gifts[item.id]} reload={loadWork} />} />)}</ul> : <p className="text-sm text-[var(--secondary)]">Henüz onaylı avukat yok.</p>}
      </section>
    </div>
  );
}
