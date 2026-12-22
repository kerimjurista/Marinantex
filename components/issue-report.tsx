'use client';
import {useState} from 'react';
import {WorkspaceDialog} from '@/components/ui/workspace-dialog';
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
export function IssueReport(){
 const [show,set]=useState(false),[busy,wait]=useState(false),[message,say]=useState('');
 return <>
 <button type="button" className="issue-open fixed bottom-14 md:bottom-2 right-2 z-20 rounded-md border bg-white px-2 py-1 text-xs text-slate-800 shadow-sm print:hidden" onClick={()=>{say('');set(true)}}>Hata bildir</button>
 {show&&<WorkspaceDialog label="Hata bildir" busy={busy} close={()=>set(false)}>
 <form className="grid w-full max-w-md gap-4 rounded-xl bg-white p-6 text-slate-900" onSubmit={async e=>{
 e.preventDefault();if(busy)return;const form=e.currentTarget,data=new FormData(form);
 wait(true);say('');
 try{
 const r=await fetch('/api/issue-report',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({
 category:data.get('category'),description:data.get('description'),page:pageLabel(location.pathname),screenshot:await image(data.get('shot') as File)
 })});
 if(!r.ok){say((await r.json()).error);return}
 say('Bildiriminiz kaydedildi.');form.reset();
 }catch{say('Gönderilemedi. Görseli ve bağlantınızı kontrol edin.')}finally{wait(false)}
 }}>
 <h2 className="text-xl font-semibold">Hata bildir</h2><p>Giriş yapmış kullanıcılar içindir. Müvekkil bilgisi ve kişisel veri yazmayın. Ekran görüntüsündeki özel bilgileri kapatın.</p>
 <label>Kategori<select name="category" className="block w-full rounded border p-2">{['Arayüz','Noblerai','Erişim','Diğer'].map(k=><option key={k}>{k}</option>)}</select></label>
 <label>Açıklama<textarea name="description" className="block w-full rounded border p-2" rows={4} maxLength={1200}/></label>
 <label>Ekran görüntüsü · İsteğe bağlı PNG, 250 KB<input type="file" accept="image/png" name="shot" className="block w-full"/></label>
 <small>Sayfa · {pageLabel(location.pathname)}</small>
 <p role="status">{message}</p><div className="flex justify-between"><button type="button" disabled={busy} onClick={()=>set(false)}>Kapat</button><button className="rounded-lg bg-slate-900 px-4 py-2 text-white" disabled={busy}>Gönder</button></div>
 </form></WorkspaceDialog>}
 </>;
}
