'use client';
import {useEffect,useState} from 'react';
import {usePathname} from 'next/navigation';
import {WorkspaceDialog} from '@/components/ui/workspace-dialog';
import {useFieldErrors} from '@/components/ui/field-errors';
import {pageLabel} from '@/lib/launch';
async function image(file:File){
 if(!file?.size)return;
 if(file.type!=='image/png'||file.size>250000)throw Error('250 KB altında bir PNG seçin.');
 const b=await createImageBitmap(file);
 try{
 if(b.width*b.height>6000000)throw Error('Görsel çok büyük.');
 const c=document.createElement('canvas');c.width=b.width;c.height=b.height;
 c.getContext('2d')!.drawImage(b,0,0);
 const data=c.toDataURL();
 if(data.length>350000)throw Error('Daha küçük bir görsel seçin.');
 return data;
 }finally{b.close();}
}
// Bildirim oturum ister; oturumsuz açılan bu ekranlarda düğme hep reddedilirdi.
const signedOut=['/login','/signup','/forgot-password'];
/** Çalışma alanında yüzen düğme yoktur; pencereyi hesap menüsü bu olayla açar. */
export const OPEN_ISSUE_REPORT='lexlieu-hata-bildir';
export function IssueReport(){
 const path=usePathname()??'';
 const [show,set]=useState(false),[busy,wait]=useState(false),[message,say]=useState('');
 const problems=useFieldErrors(),{check}=problems;
 useEffect(()=>{
  const open=()=>{say('');check({});set(true)};
  window.addEventListener(OPEN_ISSUE_REPORT,open);
  return()=>window.removeEventListener(OPEN_ISSUE_REPORT,open);
 },[check]);
 if(signedOut.includes(path))return null;
 return <>
 <button type="button" className="issue-open fixed bottom-14 md:bottom-2 right-2 z-20 rounded-md border bg-white px-2 py-1 text-xs text-slate-800 shadow-sm print:hidden" onClick={()=>{say('');problems.check({});set(true)}}>Hata bildir</button>
 {show&&<WorkspaceDialog label="Hata bildir" busy={busy} close={()=>set(false)}>
 <form className="grid w-full max-w-md gap-4 rounded-xl bg-white p-6 text-slate-900" onSubmit={async e=>{
 e.preventDefault();if(busy)return;const form=e.currentTarget,data=new FormData(form);
 if(problems.check({description:String(data.get('description')||'').trim().length<8&&'En az 8 karakterlik bir açıklama yazın.'}))return;
 wait(true);say('');
 try{
 let screenshot;
 try{screenshot=await image(data.get('shot') as File)}catch(error){problems.check({shot:error instanceof Error&&/seçin|büyük/.test(error.message)?error.message:'Görsel okunamadı. PNG dosyası seçin.'});return}
 const r=await fetch('/api/issue-report',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({
 category:data.get('category'),description:data.get('description'),page:pageLabel(location.pathname),screenshot
 })});
 if(!r.ok){const {error}=await r.json();if(String(error).startsWith('Açıklama'))problems.check({description:error});else say(error);return}
 say('Bildiriminiz kaydedildi.');form.reset();
 }catch{say('Gönderilemedi. Görseli ve bağlantınızı kontrol edin.')}finally{wait(false)}
 }}>
 <h2 className="text-xl font-semibold">Hata bildir</h2><p>Giriş yapmış kullanıcılar içindir. Müvekkil bilgisi ve kişisel veri yazmayın. Ekran görüntüsündeki özel bilgileri kapatın.</p>
 <label>Kategori<select name="category" className="block w-full rounded border p-2">{['Arayüz','Noblerai','Erişim','Diğer'].map(k=><option key={k}>{k}</option>)}</select></label>
 <label>Açıklama<textarea {...problems.field('description')} name="description" className="block w-full rounded border p-2" rows={4} maxLength={1200}/></label>{problems.message('description')}
 <label>Ekran görüntüsü · İsteğe bağlı PNG, 250 KB<input {...problems.field('shot')} type="file" accept="image/png" name="shot" className="block w-full"/></label>{problems.message('shot')}
 <small>Sayfa · {pageLabel(location.pathname)}</small>
 <p role="status">{message}</p><div className="flex justify-between"><button type="button" disabled={busy} onClick={()=>set(false)}>Kapat</button><button className="rounded-lg bg-slate-900 px-4 py-2 text-white" disabled={busy}>Gönder</button></div>
 </form></WorkspaceDialog>}
 </>;
}
