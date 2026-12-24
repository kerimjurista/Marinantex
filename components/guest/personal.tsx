'use client';
import { useFieldErrors } from '@/components/ui/field-errors';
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
