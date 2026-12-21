'use client';
import { laws,appealLaw } from '@/lib/hukuk-ai/laws';
import {todayKey} from '@/lib/date';
import { useState } from 'react';
import { NobleraiPreferences } from '@/components/settings/noblerai-preferences';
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
  const [rows, setRows] = useState<Row[]>(() => {
    try {
      return JSON.parse(sessionStorage.getItem(id) || '[]');
    } catch {
      return [];
    }
  });
  const [message, setMessage] = useState('');
  const [officeTab, setOfficeTab]=useState('Notlar');
  const billing = route === 'time-billing',
    profile = route === 'profile',
    invites = route === 'invites';
  const title = billing ? 'Zaman ve Tahsilat' : profile ? 'Profil' : invites ? 'Davetler' : 'Ofisim';
  function save(next: Row[]) {

    try {
      sessionStorage.setItem(id, JSON.stringify(next));setRows(next);setMessage("");return true;
    } catch {
      setMessage('Tarayıcı depolaması kullanılamıyor.');
    }
  }
  if (route === 'settings') return <><AccountTools/><AppearanceSettingsPanel /></>;
  return (
    <div className="space-y-4">
    <section className="folio">
      <h2>{title}</h2>
      {profile && (
        <p>
          {g.signedIn
            ? 'Kişisel hesap · Noblerai sohbetleriniz hesabınızda saklanır.'
            : 'Ücretsiz üyelikle sohbetlerinizi saklayabilir ve günde 10 soru sorabilirsiniz.'}
        </p>
      )}
      {route==='office' && <nav aria-label="Ofis bölümleri" className="flex flex-wrap gap-2">
        {['Notlar','Görevler','Ekip','Bildirimler'].map(tab=><button key={tab} type="button" aria-pressed={officeTab===tab} onClick={()=>setOfficeTab(tab)}>{tab}</button>)}
      </nav>}
      {route==='office' && officeTab!=='Notlar' ? (
        officeTab==='Görevler'?<a href="/dashboard/tasks">Görevlerimi aç →</a>:
        officeTab==='Ekip'?<p>Bu kişisel alanda ekip üyesi yok. Büro üyeliği için yönetici daveti gerekir.</p>:
        <p>Bu çalışma alanında yeni büro bildirimi yok.</p>
      ) : invites ? (
        <>
          <p>Bu bağlantı kişisel üyelik içindir. Büro erişimi için yetkili yöneticinin davet göndermesi gerekir.</p>
          <input readOnly aria-label="Kişisel kayıt bağlantısı" value={location.origin + '/signup'} />
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(location.origin + '/signup');
                setMessage('Bağlantı kopyalandı.');
              } catch {
                setMessage('Bağlantıyı seçip kopyalayın.');
              }
            }}
          >
            Bağlantıyı kopyala
          </button>
        </>
      ) : (
        <>
          <p>Bu sekmeye özel {billing ? 'çalışma kayıtları' : profile ? 'görünen ad' : 'notlar'}</p>
          {billing && (
            <strong>
              {rows.reduce((n, r) => n + (r.kind==='Ücret'?r.minutes:0), 0)} dk ·{' '}
              {entryTypes.map(kind=><span key={kind} className="mr-3">{kind} {currency.format(rows.filter(r=>(r.kind || 'Tahsilat')===kind).reduce((n,r)=>n+Math.round(r.amount*100),0)/100)}</span>)}
            </strong>
          )}
          <form noValidate className={billing?'grid gap-x-4 sm:grid-cols-2':''}
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              const row = {
                label: String(f.get('label')).trim(),
                minutes: Number(f.get('minutes')),
                amount: Number(f.get('amount')),
                date:String(f.get('date')||''),kind,
                caseId: String(f.get('caseId') || ''),
              };
              if (!row.label) {setMessage('Lütfen bir ad veya açıklama girin.');return;}
              if(billing && (!row.date || (kind==='Ücret'&&(!Number.isInteger(row.minutes)||row.minutes<1)) || !f.get('amount') || !e.currentTarget.checkValidity())){
                setMessage('Tarihi, tutarı ve ücret için çalışma süresini kontrol edin.');return;
              }
              if(!save(profile ? [row] : [row, ...rows]))return;setKind("Ücret");if(billing)setMessage("Kayıt bu sekmeye eklendi.");
              e.currentTarget.reset();
            }}
          >
            <label>
              {billing ? 'İş açıklaması' : profile ? 'Görünen ad' : 'Ofis notu'}
              <input name="label" required maxLength={300} />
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
                <label>İşlem tarihi<input type="date" required name="date" defaultValue={todayKey()}/></label>
                {kind==='Ücret'&&<label>
                  Süre (dk)
                  <input type="number" min={1} name="minutes" required />
                </label>}
                <label>
                  Tutar (₺)
                  <input type="number" min={0} step="0.01" name="amount" required />
                </label>
              </>
            )}
            <button className={billing?"mt-3 sm:col-span-2":""}>Kaydet</button>
          </form>
          {billing&&<><h3 className="mt-6 font-semibold">İşlem geçmişi · {rows.length}</h3>{!rows.length&&<p>Henüz işlem kaydedilmedi.</p>}</>}
          {rows.map((r, i) => (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b py-3" key={i}>
              <span className="min-w-0 grow basis-48">
                {billing&&<time className='block text-sm' dateTime={r.date}>{r.date?.split('-').reverse().join('.')||'Tarih belirtilmedi'}</time>}{r.label} {billing && (r.kind==='Ücret'?' · ' + r.minutes + ' dk · ':' · ') + (r.kind || 'Tahsilat') + ' · ' + currency.format(r.amount) + (r.caseId ? ' · ' + (g.files().find(file=>file.id===r.caseId)?.title || 'Dosya bulunamadı') : '')}
              </span>
              {billing&&<button onClick={async()=>{
                try{await (await import('@/lib/hukuk-ai/files')).download(
                [r.date?.split('-').reverse().join('.')||'Tarih belirtilmedi',r.label,r.kind||'Tahsilat',currency.format(r.amount),r.kind==='Ücret'?r.minutes+' dk':'','Yalnız hesap bilgilendirmesi. Fatura veya makbuz yerine geçmez.'].join('\n'),'pdf','Hesap özeti')}
                catch{setMessage('PDF oluşturulamadı.')}
              }}>PDF özet</button>}
              <button onClick={() => save(rows.filter((_, j) => i !== j))}>Kaldır</button>
            </div>
          ))}
        </>
      )}
      {!profile && !billing && !invites && <a href="/dashboard/tasks">Görevlerimi aç →</a>}
      {!g.signedIn && <a href="/signup?switch=1">Ücretsiz üye ol →</a>}
      <p role="status">{message}</p>
    </section>
    {profile && <><NobleraiPreferences owner={g.memberId || 'guest'}/><AppearanceSettingsPanel /></>}
    </div>
  );
}
const portals = [
  ['Yargıtay','karararama.yargitay.gov.tr'],
  ['Anayasa Mahkemesi','kararlarbilgibankasi.anayasa.gov.tr'],
  ['Mevzuat','mevzuat.gov.tr'],
  ['Danıştay','karararama.danistay.gov.tr'],
];
const excerpts = [...laws,appealLaw];
export function PublicSearch() {
  const [query,setQuery] = useState(()=>new URLSearchParams(location.search).get('q')?.slice(0,180) || '');
  const [host,setHost] = useState(portals[0][1]);
  const term=query.trim();
  const link=(site:string)=>'https://www.google.com/search?q='+encodeURIComponent('site:'+site+' '+term);
  const matches=excerpts.filter(item=>term && (item.title+' '+item.snippet).toLocaleLowerCase('tr-TR').includes(term.toLocaleLowerCase('tr-TR')));
  return (
    <section className="folio">
      <h2>Kaynak / İçtihat Arama</h2>
      <p>Seçtiğiniz kurumun Google tarafından dizine eklenen sayfalarında arama yapılır. Arama ifadesi Google’a iletilir. Kişisel bilgi girmeyin.</p>
      <form onSubmit={e=>{e.preventDefault(); if(term) window.open(link(host),'_blank','noopener,noreferrer')}}>
        <label>Aranacak ifade<input type="search" placeholder="Örn. kira bedelinin tespiti" required maxLength={180} value={query} onChange={e=>setQuery(e.target.value)}/></label>
        <div className="flex flex-wrap items-center gap-3 py-4">
          <select className="rounded-lg border bg-[var(--surface)] p-3" value={host} aria-label="Kurum" onChange={e=>setHost(e.target.value)}>
            {portals.map(([name,site])=><option key={site} value={site}>{name}</option>)}
          </select>
          <button disabled={!term} type="submit">Ara ↗</button>
        </div>
      </form>
      {term && <>
        <h3 className="font-semibold">Yerel mevzuat kesitleri</h3>
        {!matches.length && <p>Üç yerel kesitte eşleşme bulunamadı. Kurum aramasını deneyin.</p>}
        {matches.map(item=><a key={item.url} target="_blank" rel="noreferrer" href={item.url}>{item.title} · {item.snippet}</a>)}
        <h3 className="mt-6 font-semibold">Kurum sitelerinde ara</h3>
        {portals.map(([name,site])=><a key={site} target="_blank" rel="noopener noreferrer" href={link(site)}>{name} · “{term}” ↗</a>)}
      </>}
    </section>
  );
}
