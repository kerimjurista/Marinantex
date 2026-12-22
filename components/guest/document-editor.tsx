'use client';

import { useEffect, useRef, useState } from 'react';
import { useGuest } from './context';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { saveGuestCopy, type SavedCopy } from '@/lib/hukuk-ai/draft-store';
import type { Sample } from './data';

/** draftId: Noblerai'den gelen, henüz dosyaya eklenmemiş taslak. focus: adresle açılan belge. */
export function DocumentEditor({ file,docId,create,draftId,focus }: { create?:()=>void; docId?:string;draftId?:string;focus?:boolean;file: Sample['cases'][number] }) {
  const guest = useGuest();
  const box = useRef<HTMLDetailsElement>(null);
  const [target,setTarget] = useState(draftId?file.id:'');
  const [copy,setCopy] = useState<SavedCopy|null>(null);
  useEffect(()=>{
    if(!focus||!box.current)return;
    box.current.open=true;
    box.current.querySelector('textarea')?.focus({preventScroll:true});
    box.current.scrollIntoView({block:'start'});
  },[focus]);
  const [name, setName] = useState(create?'':file.document || file.title);
  const [text, setText] = useState(file.note);
  const [reading, setReading] = useState(false);
  const [replacing, setReplacing] = useState<File | null>(null);
  const [message, setMessage] = useState('');
  const dirty = create?Boolean(name||text):text !== file.note || name !== (file.document || file.title);

  function choose(input: HTMLInputElement) {
    const upload = input.files?.[0];
    input.value = '';
    if (!upload) return;
    if (text) setReplacing(upload);
    else void read(upload);
  }
  async function read(upload: File) {
    setReading(true);
    try {
      setText(await (await import('@/lib/hukuk-ai/files')).extract(upload));
      setMessage('Metin alındı. Biçim ve olası maskelemeleri kontrol edip kaydedin.');
    } catch {
      setMessage('Dosya okunamadı. Parolasız PDF, DOCX, UDF veya TXT seçin (en fazla 10 MB).');
    } finally { setReading(false); }
  }
  function save() {
    const parent = guest?.data.cases.find(row => row.id === file.id);
    if(create&&parent&&guest&&name.trim()&&text.trim()){
      parent.documents??=[];
      parent.documents.unshift({id:crypto.randomUUID(),document:name.trim(),note:text});
      if(guest.save()===false){parent.documents.shift();setMessage('Belge kaydedilemedi. Depolamayı kontrol edin.');return}
      create();return;
    }
    const record=draftId?guest?.data.drafts?.find(d=>d.id===draftId):docId?parent?.documents?.find(d=>d.id===docId):parent;
    if (!guest || !record || !name.trim() || !text.trim()) return;
    const before={document:record.document,note:record.note};
    record.document = name.trim();
    record.note = text;
    setName(record.document);
    if(guest.save()===false){Object.assign(record,before);setMessage('Belge kaydedilemedi.');return false}
    setMessage('Çalışma alanı güncellendi. Kalıcı kopya için belgeyi indirin.');
    return true;
  }
  // Düzenlenmiş hâl dosyaya eklenir; aynı metin ikinci kez eklenmez.
  function toCase() {
    setCopy(null);
    if(!guest||!save())return;
    try{
      const saved=saveGuestCopy(guest,target,name.trim(),text);
      setCopy(saved);
      setMessage(saved.repeated?'Bu belge dosyada zaten kayıtlı; yeniden eklenmedi.':'Belge dosyaya kaydedildi.');
    }catch(error){setMessage(error instanceof Error?error.message:'Belge kaydedilemedi.')}
  }
  return (
    <div className="border-b py-4">
      {replacing && <ConfirmDialog title="Belge metnini değiştir" action="Metni değiştir" cancel={()=>setReplacing(null)} confirm={()=>{setReplacing(null);void read(replacing)}}>
        <p className="break-words font-medium">{replacing.name}</p>
        <p>Düzenleme alanındaki metin değiştirilsin mi? Kaydetmeden kayıtlı belge değişmez.</p>
      </ConfirmDialog>}
      <details ref={box} open={create?true:undefined}>
        <summary className="cursor-pointer font-semibold">{create?'Yeni belge':file.document || 'Belge ekle'}{file.title&&' · '+file.title}</summary>
        <fieldset disabled={reading} className="mt-3 min-w-0">
          <label>Belge adı<input maxLength={160} value={name} onChange={e=>{setName(e.target.value);setMessage('')}}/></label>
          <label>Dosyadan metin al<input type="file" accept=".pdf,.docx,.udf,.zip,.txt" onChange={e=>choose(e.currentTarget)}/></label>
          <label>Belge metni<textarea rows={13} maxLength={100000} className="resize-y font-serif leading-7"
            value={text} onChange={e=>{setText(e.target.value);setMessage('')}}/></label>
          <div className="flex flex-wrap items-center gap-3 py-3">
            <button type="button" disabled={!text.trim() || !name.trim()} onClick={save}>Kaydet</button>
            <span>{text.trim() ? text.trim().split(/\s+/).length : 0} kelime {dirty && '· Kaydedilmedi'}</span>
            {file.id&&<a href={'/dashboard/cases/'+encodeURIComponent(file.caseCode||file.id)}>İlgili dosyayı aç</a>}
          </div>
          {draftId&&<div className="flex flex-wrap items-end gap-3 pb-3">
            <label className="grow">Kaydedilecek dosya<select value={target} onChange={e=>{setTarget(e.target.value);setCopy(null)}}>
              <option value="">Dosya seçin</option>
              {guest?.files().map(f=><option key={f.id} value={f.id}>{f.caseCode} · {f.title}</option>)}
            </select></label>
            <button type="button" disabled={!target||!text.trim()||!name.trim()} onClick={toCase}>Dosyaya kaydet</button>
          </div>}
        </fieldset>
      </details>
      <div className="mt-3 flex flex-wrap gap-2">
        {['pdf','docx'].map(format=><button type="button" key={format} disabled={reading || !text.trim()} onClick={async()=>{
          try { await (await import('@/lib/hukuk-ai/files')).download(text,format,name.trim() || file.title); }
          catch { setMessage('Belge indirilemedi. Tekrar deneyin.'); }
        }}>{format.toUpperCase()} indir</button>)}
      </div>
      <div role="status">{reading ? 'Metin cihazınızda okunuyor…' : message}</div>
      {copy&&<div className="flex flex-wrap gap-x-4">
        <a href={'/editor?belge='+encodeURIComponent(copy.documentId)}>Dosyadaki belgeyi aç</a>
        <a href={'/dashboard/cases/'+encodeURIComponent(guest?.files().find(f=>f.id===copy.caseId)?.caseCode||copy.caseId)}>Dosyayı aç</a>
      </div>}
    </div>
  );
}
