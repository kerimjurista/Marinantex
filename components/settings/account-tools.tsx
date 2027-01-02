'use client';
import {AccountIdentity} from './account-identity';
import {useState} from 'react';
import {createClient} from '@/utils/supabase/client';
import {useGuest} from '@/components/guest/context';
import {ConfirmDialog} from '@/components/ui/confirm-dialog';
import {csv} from '@/lib/workspace-export';
const tour=[
 ['Dosyalar','Bir dosya oluşturup kişileri ve belgeleri ilişkilendirin.'],
 ['Görevler','Bir son tarih seçin ve takvimdeki kaydı kontrol edin.'],
 ['Noblerai','Hukuki bir soru sorun veya belge ekleyin. Kişisel bilgiler gönderilmeden önce maskelenir.'],
 ['Belgeler','Örnek belgeleri arayın ve indirin.']
];
export function AccountTools(){
 const guest=useGuest();
 const [message,set]=useState(''),[step,go]=useState(0),[factor,id]=useState(''),[leaving,setLeaving]=useState(false);
 async function security(op:string,code=''){
  try{
   const auth=createClient().auth;
   if(op==='signout'){
    const {error}=await auth.signOut({scope:'others'});if(error)throw error;
    set('Diğer oturumlar için çıkış istendi. Mevcut erişim belirteçleri süreleri dolana dek geçerli olabilir.');
   }else if(op==='check'){
    const {data,error}=await auth.mfa.listFactors();if(error)throw error;
    const factor=data.totp.find(f=>f.status==='verified');
    id(factor?.id||'');set(factor?'Doğrulayıcı uygulama bağlı.':'Bağlı doğrulayıcı uygulama yok.');
   }else{
    const {error}=await auth.mfa.challengeAndVerify({factorId:factor,code});if(error)throw error;
    set('Bu oturum doğrulandı.');id('');
   }
  }catch{set('İşlem tamamlanamadı. Oturumunuzu ve kodunuzu kontrol edin.')}
 }
 async function exportData(){
  if(!guest)return;
  try{
   const zip=new (await import('jszip')).default();
   zip.file('dosyalar.csv',csv([['Dosya','Durum'],...guest.data.cases.map(f=>[f.title,f.status])]));
   zip.file('muvekkiller.csv',csv([['Ad','Dosya'],...guest.data.clients.map(f=>[f.fullName,f.fileNo])]));
   guest.data.cases.forEach((f,i)=>{if(f.note)zip.file('belgeler/'+(i+1)+'.txt',f.title+'\n'+f.note)});
   const a=document.createElement('a');a.download='Lexlieu-sekme.zip';a.href=URL.createObjectURL(await zip.generateAsync({type:'blob'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  }catch{set('Dışa aktarma tamamlanamadı.')}
 }
 async function notify(){
  if(!('Notification'in window)){set('Bu tarayıcı bildirim desteklemiyor.');return}
  try{
   const data=guest?guest.events():await fetch('/api/dashboard/tasks').then(r=>{if(!r.ok)throw Error();return r.json()}).then(r=>r.items);
   const count=data.filter((x:{dueAt?:string;status?:string})=>x.status!=='done'&&x.dueAt&&Date.parse(x.dueAt)>Date.now()&&Date.parse(x.dueAt)<=Date.now()+86400000).length;
   const text='24 saat içinde yaklaşan kayıt sayısı '+count;
   set(text);
   if(await Notification.requestPermission()==='granted')new Notification('Lexlieu',{body:text});
  }catch{set('Bildirim gönderilemedi.')}
 }
 return <section className="space-y-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 text-sm text-[var(--text)] [&_details]:rounded-lg [&_details]:border [&_details]:border-[var(--border)] [&_details]:px-4 [&_details]:py-3 [&_details_button]:mt-2 [&_details_button]:min-h-10 [&_details_button]:rounded-lg [&_details_button]:border [&_details_button]:border-[var(--border)] [&_details_button]:px-3 [&_details_button]:font-medium [&_details_p]:mt-2 [&_details_input]:mx-2 [&_details_input]:min-h-10 [&_details_input]:rounded-lg [&_details_input]:border [&_details_input]:px-3 [&_summary]:cursor-pointer [&_summary]:font-medium">
 <h2 className="text-lg font-semibold">Hesap ve çalışma alanı</h2>
 <AccountIdentity member={!guest||guest.signedIn}/>
 {leaving&&<ConfirmDialog title="Diğer oturumları kapat" action="Oturumları kapat" cancel={()=>setLeaving(false)} confirm={()=>{setLeaving(false);void security('signout')}}>
 <p>Bu cihaz dışındaki oturumlar kapatılsın mı?</p></ConfirmDialog>}
 {(!guest||guest.signedIn)&&<details><summary>Oturum güvenliği</summary>
 <div className="flex flex-wrap gap-4 py-3"><button onClick={()=>security('check')}>İki adımlı doğrulamayı kontrol et</button>
 <button onClick={()=>setLeaving(true)}>Diğer oturumları kapat</button></div>
 {factor&&<form onSubmit={e=>{e.preventDefault();void security('verify',String(new FormData(e.currentTarget).get('code')));e.currentTarget.reset()}}>
 <label>Uygulama kodu<input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6}/></label><button>Doğrula</button></form>}</details>}
 <details><summary>Bildirim merkezi</summary><p>Şu anki yaklaşan {guest?'takvim kayıtlarını':'görevleri'} sayar. Bildirimde yalnız sayı gösterilir.</p><button onClick={notify}>Şimdi kontrol et ve bildir</button></details>
 {guest&&<button className="underline" onClick={exportData}>Bu sekmedeki kayıtları ve belge metinlerini indir (ZIP)</button>}
 <details><summary>İlk kullanım turu</summary>
 <h3>{step+1}/4 · {tour[step][0]}</h3><p>{tour[step][1]}</p>
 <button onClick={()=>go((step+1)%4)}>{step===3?'Başa dön':'İleri →'}</button>
 {guest&&<button className="ml-4" onClick={async()=>{
 if(guest.data.cases.length||guest.data.clients.length||guest.data.events.length||guest.data.notes.length){set('Mevcut kayıtlar korundu. Örnek veri yalnız boş alana yüklenebilir.');return;}
 Object.assign(guest.data,(await import('@/components/guest/data')).sample());guest.save();set('Kurgusal örnekler eklendi.');
 }}>Örnek veriyi yükle</button>}</details>
 <p role="status">{message}</p>
 </section>;
}
