'use client';
import { googleSearchUrl, legalSources, type LegalSource } from '@/lib/legal-sources';
import { useFieldErrors } from '@/components/ui/field-errors';
import { articleTitle, cites, lawUrl } from '@/lib/mevzuat/cite';
import { topicList } from '@/lib/mevzuat/topics';
import { LawSource, useArticle } from '@/components/hukuk-ai/law-panel';
import {todayKey} from '@/lib/date';
import {Referrals} from './referrals';
import {useSearchParams} from 'next/navigation';
import { useState } from 'react';
import { TimeSectionTabs } from '@/components/tools/time-section-tabs';
import { PersonalizationPanel } from '@/components/personalization/personalization-panel';
import { BusinessCard } from '@/components/personalization/business-card';
import { PlanCard } from '@/components/personalization/plan-card';
import { ProfileSections } from '@/components/personalization/profile-sections';
import { DAILY_QUESTIONS } from '@/lib/hukuk-ai/limits';
import { ProfileCard } from '@/components/personalization/profile-card';
import { StoragePanel } from '@/components/settings/storage-panel';
import { MyNobleraiPreferences } from '@/components/settings/noblerai-preferences';
import { useGuest } from './context';
import {AccountTools} from '@/components/settings/account-tools';
import { AppearanceSettingsPanel } from '@/components/settings/appearance-settings-panel';

const currency = new Intl.NumberFormat('tr-TR', {style:'currency',currency:'TRY'});
const entryTypes = ['Ücret', 'Tahsilat', 'Masraf'];
type Row = { date?:string; caseId?: string; kind?: string; label: string; minutes: number; amount: number };
export function Personal({ route }: { route: string }) {
  const g = useGuest()!;
  const id = 'lexlieu.tab.' + route + '.' + (g.memberId || 'guest');
  const [kind,setKind]=useState("Ücret");
  const problems=useFieldErrors();
  const [rows, setRows] = useState<Row[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(id) || '[]');
    } catch {
      return [];
    }
  });
  const [message, setMessage] = useState('');
  const params=useSearchParams();
 const tabs=[['notes','Notlar'],['tasks','Görevler'],['team','Ekip'],['notifications','Bildirimler']];
 const officeTab=tabs.find(([key])=>key===params?.get('tab'))?.[1]||'Notlar';
  const billing = route === 'time-billing',
    profile = route === 'profile',
    invites = route === 'invites';
  function save(next: Row[]) {

    try {
      sessionStorage.setItem(id, JSON.stringify(next));setRows(next);setMessage("");return true;
    } catch {
      setMessage('Tarayıcı depolaması kullanılamıyor.');
    }
  }
  if (route === 'settings') return <div className="space-y-4"><AccountTools/><AppearanceSettingsPanel /><MyNobleraiPreferences /></div>;
  if (profile)
    return (
      <ProfileSections
        sections={[
          { id: 'profil', label: 'Profil', content: <ProfileCard /> },
          { id: 'gorunum', label: 'Görünüm', content: <PersonalizationPanel /> },
          ...(g.signedIn ? [{ id: 'kartvizit', label: 'Kartvizit', content: <BusinessCard /> }] : []),
          {
            id: 'plan',
            label: g.signedIn ? 'Plan ve depolama' : 'Plan',
            content: (
              <div className="space-y-4">
                <PlanCard title={g.signedIn ? 'Ücretsiz plan' : 'Misafir'}>
                  {g.signedIn
                    ? `Günde ${DAILY_QUESTIONS} Noblerai sorusu. Sohbetleriniz hesabınızda saklanır.`
                    : `Ücretsiz üyelikle sohbetlerinizi saklayabilir ve günde ${DAILY_QUESTIONS} soru sorabilirsiniz.`}
                </PlanCard>
                {g.signedIn && <StoragePanel key={g.memberId} />}
              </div>
            ),
          },
        ]}
      />
    );
  return (
    <div className="space-y-4">
    {billing && <TimeSectionTabs current="tahsilat" />}
    <section className="folio">
      {route==='office' && <nav aria-label="Ofis bölümleri" className="flex flex-wrap gap-2">
        {tabs.map(([key,tab])=><button key={key} type="button" aria-pressed={officeTab===tab} onClick={()=>{
 const url=new URL(location.href);url.searchParams.set('tab',key);window.history.pushState(null,'',url)
 }}>{officeTab===tab&&<span aria-hidden="true">✓ </span>}{tab}</button>)}
      </nav>}
      {route==='office' && officeTab!=='Notlar' ? (
        officeTab==='Görevler'?<a href="/dashboard/tasks">Görevlerimi aç →</a>:
        officeTab==='Ekip'?<p>Bu kişisel alanda ekip üyesi yok. Büro üyeliği için yönetici daveti gerekir.</p>:
        <p>Bu çalışma alanında yeni büro bildirimi yok.</p>
      ) : invites ? (
        <Referrals owner={g.memberId||'guest'}/>
      ) : (
        <>
          <p>Bu sekmeye özel {billing ? 'çalışma kayıtları' : 'notlar'}</p>
          {billing && (
            <strong>
              {rows.reduce((n, r) => n + (r.kind==='Ücret'?r.minutes:0), 0)} dk ·{' '}
              {entryTypes.map(kind=><span key={kind} className="mr-3">{kind} {currency.format(rows.filter(r=>(r.kind || 'Tahsilat')===kind).reduce((n,r)=>n+Math.round(r.amount*100),0)/100)}</span>)}
              <span>Kalan {currency.format(rows.reduce((n,r)=>n+Math.round(r.amount*100)*((r.kind || 'Tahsilat')==='Tahsilat'?-1:1),0)/100)}</span>
            </strong>
          )}
          <form noValidate className={billing?'grid gap-x-4 sm:grid-cols-2':''}
            onSubmit={(e) => {
              e.preventDefault();
              const form=e.currentTarget;
              const f = new FormData(form);
              const row = {
                label: String(f.get('label')).trim(),
                minutes: Number(f.get('minutes')),
                amount: Number(f.get('amount')),
                date:String(f.get('date')||''),kind,
                caseId: String(f.get('caseId') || ''),
              };
              const valid=(name:string)=>{const el=form.elements.namedItem(name);return el instanceof HTMLInputElement&&el.validity.valid};
              if(problems.check({
                label:!row.label&&(billing?'İş açıklamasını yazın.':'Notunuzu yazın.'),
                date:billing&&(!row.date||!valid('date'))&&'İşlem tarihini eksiksiz girin.',
                minutes:billing&&kind==='Ücret'&&!!f.get('minutes')&&(!Number.isInteger(row.minutes)||row.minutes<1||!valid('minutes'))&&'Çalışma süresini dakika olarak, tam sayı girin.',
                amount:billing&&(!f.get('amount')||!valid('amount'))&&'Tutarı girin.',
              })){setMessage('');return;}
              if(!save([row, ...rows]))return;setKind("Ücret");if(billing)setMessage("Kayıt bu sekmeye eklendi.");
              e.currentTarget.reset();
            }}
          >
            <label>
              {billing ? 'İş açıklaması' : 'Ofis notu'}
              <input name="label" {...problems.field('label')} required maxLength={300} />
              {problems.message('label')}
            </label>
            {billing && (
              <>
                <label>
                  Dosya
                  <select name="caseId" defaultValue={new URLSearchParams(location.search).get("caseId")||""}><option value="">Dosyaya bağlı değil</option>
                    {g.files().map(file=><option key={file.id} value={file.id}>{file.title}</option>)}
                  </select>
                </label>
                <label>
                  Kayıt türü
                  <select name="kind" value={kind} onChange={e=>setKind(e.target.value)}>{entryTypes.map(kind=><option key={kind}>{kind}</option>)}</select>
                </label>
                <label>İşlem tarihi<input type="date" {...problems.field('date')} required name="date" defaultValue={todayKey()}/>{problems.message('date')}</label>
                {kind==='Ücret'&&<label>
                  Süre (dk, isteğe bağlı)
                  <input type="number" {...problems.field('minutes')} min={1} name="minutes" />
                  {problems.message('minutes')}
                </label>}
                <label>
                  Tutar (₺)
                  <input type="number" {...problems.field('amount')} min={0} step="0.01" name="amount" required />
                  {problems.message('amount')}
                </label>
              </>
            )}
            <button className={billing?"mt-3 sm:col-span-2":""}>Kaydet</button>
          </form>
          {billing&&<><h2 className="folio-sub mt-6 font-semibold">İşlem geçmişi · {rows.length}</h2>{!rows.length&&<p>Henüz işlem kaydedilmedi.</p>}</>}
          {rows.map((r, i) => (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b py-3" key={i}>
              <span className="min-w-0 grow basis-48">
                {billing&&<time className='block text-sm' dateTime={r.date}>{r.date?.split('-').reverse().join('.')||'Tarih belirtilmedi'}</time>}{r.label} {billing && (r.kind==='Ücret'&&r.minutes?' · ' + r.minutes + ' dk · ':' · ') + (r.kind || 'Tahsilat') + ' · ' + currency.format(r.amount) + (r.caseId ? ' · ' + (g.files().find(file=>file.id===r.caseId)?.title || 'Dosya bulunamadı') : '')}
              </span>
              {billing&&<button onClick={async()=>{
                try{await (await import('@/lib/hukuk-ai/files')).download(
                [r.date?.split('-').reverse().join('.')||'Tarih belirtilmedi',r.label,r.kind||'Tahsilat',currency.format(r.amount),r.kind==='Ücret'&&r.minutes?r.minutes+' dk':'','Yalnız hesap bilgilendirmesi. Fatura veya makbuz yerine geçmez.'].join('\n'),'pdf','Hesap özeti')}
                catch{setMessage('PDF oluşturulamadı.')}
              }}>PDF özet</button>}
              <button onClick={() => save(rows.filter((_, j) => i !== j))}>Kaldır</button>
            </div>
          ))}
        </>
      )}
      {!billing && !invites && <a href="/dashboard/tasks">Görevlerimi aç →</a>}
      <p role="status">{message}</p>
    </section>
    </div>
  );
}
const portals = Object.values(legalSources);
const excerpts = topicList.flatMap(({topic,articles})=>articles.map(key=>{const [no,article]=key.split(':');return {key,no,article,topic,title:articleTitle(no,article),url:lawUrl(no)}}));
const examples = excerpts.filter(item=>['6098:344','6100:317','5326:27'].includes(item.key));
/** Arama sayfasındaki madde satırı; metnin başı sunucudaki tek kaynaktan okunur. */
function LawExcerpt({ item }: { item: (typeof excerpts)[number] }) {
  const { data } = useArticle(item.no, item.article);
  const text = data?.text.replace(/\s+/g, ' ') ?? '';
  return <a target="_blank" rel="noopener noreferrer" href={item.url}>{item.title} · {text ? text.slice(0, 200) + (text.length > 200 ? ' …' : '') : item.topic} ↗</a>;
}
export function PublicSearch() {
  const member = useGuest()?.memberId;
  const [query,setQuery] = useState(()=>new URLSearchParams(location.search).get('q')?.slice(0,180) || '');
  const [portal,setPortal] = useState<string>(portals[0].url);
  const term=query.trim();
  const link=(site:LegalSource)=>googleSearchUrl(site,term);
  const lowered=term.toLocaleLowerCase('tr-TR');
  const named=cites(term).filter(item=>item.state==='var').map(({no,article})=>({key:no+':'+article,no,article,topic:'Madde metni',title:articleTitle(no,article),url:lawUrl(no)}));
  const matches=[...new Map([...named,...excerpts.filter(item=>term && (item.title+' '+item.topic).toLocaleLowerCase('tr-TR').includes(lowered))].map(item=>[item.key,item])).values()].slice(0,8);
  return (
    <section className="folio">
      <p>Seçtiğiniz kurumun Google tarafından dizine eklenen sayfalarında arama yapılır. Arama ifadesi Google’a iletilir. Kişisel bilgi girmeyin.</p>
      <form onSubmit={e=>{e.preventDefault(); if(term) window.open(link(portals.find(site=>site.url===portal)||portals[0]),'_blank','noopener,noreferrer')}}>
        <label>Aranacak ifade<input type="search" placeholder="Örn. kira bedelinin tespiti" required maxLength={180} aria-describedby={term?undefined:"arama-ipucu"} value={query} onChange={e=>setQuery(e.target.value)}/></label>
        <div className="flex flex-wrap items-center gap-3 py-4">
          <select className="rounded-lg border bg-[var(--surface)] p-3" value={portal} aria-label="Kurum" onChange={e=>setPortal(e.target.value)}>
            {portals.map(site=><option key={site.url} value={site.url}>{site.name}</option>)}
          </select>
          <button disabled={!term} aria-describedby={term?undefined:"arama-ipucu"} type="submit">Ara ↗</button>
          {!term&&<span id="arama-ipucu" className="text-sm">Aramak için bir ifade yazın</span>}
        </div>
      </form>
      {!term&&<div className="flex flex-wrap items-center gap-2 py-3"><span className="text-sm">Örnek aramalar:</span>{examples.map(item=><button type="button" className="folio-secondary" key={item.key} onClick={()=>setQuery(item.title)}>{item.title}</button>)}</div>}
      {term && <>
        <h2 className="folio-sub font-semibold">Yerel mevzuat kesitleri · {matches.length} sonuç</h2>
        {!matches.length && <p>Yerel kesitlerde eşleşme bulunamadı. Kurum aramasını deneyin.</p>}
        <LawSource.Provider value={member?'/api/hukuk-ai/workspace':'/api/visitor/noblerai'}>{matches.map(item=><LawExcerpt key={item.key} item={item}/>)}</LawSource.Provider>
        <h2 className="folio-sub mt-6 font-semibold">Kurum sitelerinde ara</h2>
        {portals.map(site=><a key={site.url} target="_blank" rel="noopener noreferrer" href={link(site)}>{site.name} · “{term}” ↗</a>)}
      </>}
    </section>
  );
}
