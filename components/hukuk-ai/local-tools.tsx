'use client';
import {useState,useEffect} from 'react';
import {useGuest} from '@/components/guest/context';
import {WorkspaceDialog} from '@/components/ui/workspace-dialog';
import {differences,redactDocument} from '@/lib/hukuk-ai/local-tools';
import {exportText} from '@/lib/hukuk-ai/guard';

export function ReadAnswer({answer}:{answer:string}){
 const [show,setShow]=useState(false),[message,say]=useState('');
 useEffect(()=>()=>{if(show && 'speechSynthesis' in window)window.speechSynthesis.cancel();},[show]);
 const text=exportText(answer);
 return <>
 <button type="button" onClick={()=>setShow(true)}>Okuma görünümü</button>
 {show&&<WorkspaceDialog label="Okuma görünümü" close={()=>setShow(false)}>
 <section className="w-full max-w-3xl bg-white p-6 text-slate-900">
 <div className="flex flex-wrap gap-4">
 <button onClick={()=>setShow(false)}>Kapat</button>
 <button onClick={()=>{
 if(!('speechSynthesis' in window))return say('Sesli okuma desteklenmiyor.');
 const voice=speechSynthesis.getVoices().find(v=>v.lang.startsWith('tr')&&v.localService);
 if(!voice)return say('Cihazda Türkçe yerel ses bulunamadı.');
 speechSynthesis.cancel();
 const utterance=new SpeechSynthesisUtterance(text);utterance.voice=voice;utterance.lang='tr-TR';
 speechSynthesis.speak(utterance);
 }}>Sesli oku</button>
 <button onClick={()=>window.speechSynthesis?.cancel()}>Durdur</button>
 <button onClick={()=>{
 const page=window.open('','_blank');
 if(!page){say('Yazdırma penceresine izin verin.');return}
 page.opener=null;page.document.title='Noblerai';
 const p=page.document.createElement('article');p.style.cssText='font:12pt/1.7 Georgia,serif;white-space:pre-wrap;overflow-wrap:anywhere;margin:2cm';
 p.textContent=text;page.document.body.appendChild(p);page.print();
 }}>Yazdır</button></div><p role="status">{message}</p>
 <div className="mt-5 whitespace-pre-wrap break-words font-serif text-lg leading-loose">{text.replace(/^#{1,6}\s+/gm,'')}</div>
 </section></WorkspaceDialog>}
 </>;
}
export function Compare({useText}:{useText:(value:string)=>void}){
 const [show,set]=useState(false),[a,left]=useState(''),[b,right]=useState('');
 const guest=useGuest();
 const diff=differences(a,b);
 const close=()=>{left('');right('');set(false)};
 return <>
 <button type="button" onClick={()=>set(true)}>Metin karşılaştır</button>
 {show&&<WorkspaceDialog label="Metin karşılaştır" close={close}>
 <div className="grid w-full gap-4 bg-white p-5 text-slate-900">
 <h2>İki sürümü karşılaştır</h2><p>Yalnız anonim metin kullanın. Satırların sırası dikkate alınmaz. Bu karşılaştırma cihazda yapılır.</p>
 <div className="grid gap-3 sm:grid-cols-2">
 <label>Önceki metin<textarea rows={5} maxLength={30000} className="block w-full border" value={a} onChange={e=>left(e.target.value)}/></label>
 <label>Güncel metin<textarea rows={5} maxLength={30000} className="block w-full border" value={b} onChange={e=>right(e.target.value)}/></label></div>
 {a&&b&&<><p>İncelenecek ifadeler · {diff.check.join(', ')||'Otomatik tespit yok'}</p>
 <p className="whitespace-pre-wrap">Çıkarılanlar · {diff.removed.join('\n')||'Yok'}</p>
 <p className="whitespace-pre-wrap">Eklenenler · {diff.added.join('\n')||'Yok'}</p></>}
 {guest&&<label>Bu sekmedeki örnek belgeyi al<select defaultValue="" onChange={e=>{
 const row=guest.data.cases.find(f=>f.id===e.target.value);if(row)right(redactDocument(row.note).slice(0,30000));
 }}><option value="">Seçin</option>{guest.data.cases.filter(f=>f.note).map(f=><option key={f.id} value={f.id}>{f.title}</option>)}</select></label>}
 <div className="flex gap-4"><button onClick={close}>Kapat</button>
 <button disabled={!b.trim()||b.length>4000} onClick={()=>{useText(redactDocument(b));close()}}>Güncel metni soru alanına al</button></div></div>
 </WorkspaceDialog>}
 </>;
}
