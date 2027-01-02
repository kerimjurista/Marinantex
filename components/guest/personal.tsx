'use client';
import { useFieldErrors } from '@/components/ui/field-errors';
import {todayKey} from '@/lib/date';
import { parseAmount } from '@/lib/billing/entries';
import { isDay } from '@/lib/deadlines/engine';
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
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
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
  const [removing, setRemoving] = useState<number | null>(null);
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
        officeTab==='Ekip'?<p>{!g.signedIn && 'Örnek görevlerde adı geçen Selin Örnek yalnız gösterim içindir. '}Bu kişisel alana henüz ekip üyesi eklenmedi. Büro üyeliği için yönetici daveti gerekir.</p>:
        <p>Bu çalışma alanında yeni büro bildirimi yok.</p>
      ) : invites ? (
        <Referrals owner={g.memberId||'guest'}/>
      ) : (
        <>
          <p>{billing ? 'Kayıtlar yalnız bu tarayıcı sekmesinde durur; sekmeyi kapatınca silinir.' : 'Notlar yalnız bu tarayıcı sekmesinde durur; sekmeyi kapatınca silinir.'}</p>
          {billing && (
            <strong className="flex flex-wrap gap-x-4 gap-y-1 py-3">
              <span>{rows.reduce((n, r) => n + (r.kind==='Ücret'?r.minutes:0), 0)} dk</span>
              {entryTypes.map(kind=><span key={kind}>{kind} {currency.format(rows.filter(r=>(r.kind || 'Tahsilat')===kind).reduce((n,r)=>n+Math.round(r.amount*100),0)/100)}</span>)}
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
                amount: String(f.get('amount')??'').trim() ? parseAmount(String(f.get('amount'))) : 0,
                date:String(f.get('date')||''),kind,
                caseId: String(f.get('caseId') || ''),
              };
              if(problems.check({
                label:!row.label&&(billing?'İş açıklamasını yazın.':'Notunuzu yazın.'),
                date:billing&&(!isDay(row.date)||row.date<'2000'||row.date>='2100')&&'İşlem tarihini eksiksiz girin.',
                minutes:billing&&kind==='Ücret'&&!!f.get('minutes')&&!(Number.isInteger(row.minutes)&&row.minutes>=1&&row.minutes<=1440)&&'Süreyi dakika olarak, 1 ile 1440 arasında girin.',
                amount:billing&&(row.amount===null?'Tutarı 1.500,50 biçiminde girin.':!row.amount&&!(kind==='Ücret'&&row.minutes)&&(kind==='Ücret'?'Tutar veya süre girin.':'Tutarı girin.')),
              })){setMessage('');return;}
              if(!save([{...row,amount:row.amount??0}, ...rows]))return;setKind("Ücret");setMessage(billing?"Kayıt bu sekmeye eklendi.":"Not kaydedildi.");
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
                  <input inputMode="numeric" {...problems.field('minutes')} name="minutes" />
                  {problems.message('minutes')}
                </label>}
                <label>
                  Tutar (₺)
                  <input inputMode="decimal" placeholder="0,00" {...problems.field('amount')} name="amount" />
                  {problems.message('amount')}
                </label>
              </>
            )}
            <button className={billing?"mt-3 sm:col-span-2":""}>Kaydet</button>
          </form>
          {billing&&<><p role="status">{message}</p><h2 className="folio-sub mt-6 font-semibold">İşlem geçmişi · {rows.length}</h2>{!rows.length&&<p>Henüz işlem kaydedilmedi.</p>}</>}
          {rows.map((r, i) => (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b py-3" key={i}>
              <span className="min-w-0 grow basis-48">
                {billing&&<time className='block text-sm' dateTime={r.date}>{r.date?.split('-').reverse().join('.')||'Tarih belirtilmedi'}</time>}{r.label} {billing && (r.kind==='Ücret'&&r.minutes?' · ' + r.minutes + ' dk · ':' · ') + (r.kind || 'Tahsilat') + ' · ' + currency.format(r.amount) + (r.caseId ? ' · ' + (g.files().find(file=>file.id===r.caseId)?.title || 'Dosya bulunamadı') : '')}
              </span>
              <span className="flex gap-2">
              {billing&&<button onClick={async()=>{
                try{await (await import('@/lib/hukuk-ai/files')).download(
                [r.date?.split('-').reverse().join('.')||'Tarih belirtilmedi',r.label,r.kind||'Tahsilat',currency.format(r.amount),r.kind==='Ücret'&&r.minutes?r.minutes+' dk':'','Yalnız hesap bilgilendirmesi. Fatura veya makbuz yerine geçmez.'].join('\n'),'pdf','Hesap özeti')}
                catch{setMessage('PDF oluşturulamadı.')}
              }}>PDF özet</button>}
              <button onClick={() => setRemoving(i)}>Kaldır</button>
              </span>
            </div>
          ))}
          {removing !== null && rows[removing] && (
            <ConfirmDialog
              title={billing ? 'Kayıt silinsin mi?' : 'Not silinsin mi?'}
              action="Sil"
              cancel={() => setRemoving(null)}
              confirm={() => { if (save(rows.filter((_, j) => j !== removing))) setMessage(billing ? 'Kayıt silindi.' : 'Not silindi.'); setRemoving(null); }}
            >
              <p className="break-words">“{rows[removing].label}”{billing && ' · ' + currency.format(rows[removing].amount)}</p>
              <p>Bu işlem geri alınamaz.</p>
            </ConfirmDialog>
          )}
        </>
      )}
      {!billing && !invites && officeTab !== 'Görevler' && <a href="/dashboard/tasks">Görevlerimi aç →</a>}
      {!billing && <p role="status">{message}</p>}
    </section>
    </div>
  );
}
