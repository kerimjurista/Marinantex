'use client';
import NextLink from 'next/link';
import {CaseFile,FocusedRecord} from './case-file';
import { useState, useReducer, useEffect, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { QueryClientProvider, QueryClient } from '@tanstack/react-query';
import { GuestContext, useGuest, WorkspaceLink } from './context';
import {SavedAnswers} from '@/components/hukuk-ai/saved';
import {DocumentEditor} from './document-editor';
import {ConfirmDialog} from '@/components/ui/confirm-dialog';
import { useFieldErrors } from '@/components/ui/field-errors';
import { Personal, PublicSearch } from './personal';
import { guestSource, sample, type Sample } from './data';
export function LocalRecords({ children, memberId }: { children: ReactNode; memberId: string | null }) {
  const path = usePathname() || '/dashboard';
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready ? (
    <Records key={memberId || 'public'} path={path} memberId={memberId}>
      {children}
    </Records>
  ) : (
    <p role="status" className="p-8">
      Çalışma alanı açılıyor…
    </p>
  );
}
// Dosyası seçilmemiş taslak için boş dosya bilgisi.
const emptyFile: Sample['cases'][number] = { id: '', title: '', clientName: '', clientIds: [], document: '', note: '', status: 'open', fileNo: '', updatedAt: '', lastTaskAt: null, lastNoteAt: null };
function Records({ path, memberId, children }: { path: string; memberId: string | null; children: ReactNode }) {
  const [client] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } } }),
  );
  const key = 'lexlieu.local.v2.' + (memberId || 'public');
  const [notice, notify] = useState('');
  const [, refresh] = useReducer((n) => n + 1, 0);
  const [guest] = useState(() => {
    let data = sample();
    try {
      const raw = sessionStorage.getItem(key);
      if (raw) data = JSON.parse(raw);
    } catch {}
    return guestSource(data, () => {
      try {
        sessionStorage.setItem(key, JSON.stringify(data));
      } catch {
        notify('Tarayıcı depolaması kapalı. Değişiklikler yenilemede silinir.');return false;
      }
      refresh();
    });
  });

  return (
    <GuestContext.Provider value={{ ...guest, path, memberId, signedIn: Boolean(memberId) }}>
      <QueryClientProvider client={client}>
        {notice && <p role="status">{notice}</p>}
        {children}
      </QueryClientProvider>
    </GuestContext.Provider>
  );
}
export function RecordContent({ children }: { children: ReactNode }) {
  const guest = useGuest();
  const [notice, notify] = useState('');
  const [search,setSearch] = useState('');
  const [draft,setDraft]=useState('');
  const [closing,setClosing]=useState(false);
  const problems=useFieldErrors();
  if (!guest) return children;
  const route = guest.path.replace(/^\/dashboard\/|^\//, '');
  if(['calendar','tasks'].includes(route)&&new URLSearchParams(location.search).has('record'))return <FocusedRecord route={route}/>;
  if (route==='tools/kaynak-ictihat-arama')return <PublicSearch/>;
  if (['office','time-billing','settings','invites','profile'].includes(route)) return <Personal key={route} route={route}/>;
  if (!route.startsWith('cases/') && !route.startsWith('clients/') && route !== 'editor') return children;
  const files = guest.files();
  const person = guest.data.clients.find((c) => route === 'clients/' + c.id);
  const wanted = route === 'editor' ? new URLSearchParams(location.search).get('belge') : null;
  const file = files.find((f) => route === 'cases/' + f.id || route === 'cases/' + f.caseCode);
  return (
    <div key={route}>
      {notice && <p role="status">{notice}</p>}
      {person ? (
        <section className="folio">
          <WorkspaceLink href="/dashboard/clients">← Müvekkiller</WorkspaceLink>
          <h2>{person.fullName}</h2>
          <form noValidate
            onSubmit={(e) => {
              e.preventDefault();
              const name = String(new FormData(e.currentTarget).get('fullName')).trim();
              if(problems.check({fullName:name.length<3&&'Ad veya unvan en az üç karakter olmalı.'})){notify('');return;}
              person.fullName = name;
              guest.save();
              notify('Müvekkil kaydedildi.');
            }}
          >
            <label>
              Ad soyad veya unvan
              <input {...problems.field('fullName')} required minLength={3} name="fullName" pattern=".*\S.*" defaultValue={person.fullName} />
              {problems.message('fullName')}
            </label>
            <button>Kaydet</button>
          </form>
          <h3>İlgili dosyalar</h3>
          {files
            .filter((f) => f.clientIds.includes(person.id))
            .map((f) => (
              <a key={f.id} href={'/dashboard/cases/' + f.caseCode}>
                {f.title}
              </a>
            ))}
          {!files.some((f) => f.clientIds.includes(person.id)) && <p>Henüz dosya yok. <a href={'/dashboard/cases?openCase=1&clientId=' + encodeURIComponent(person.id)}>Dosya ekle</a></p>}
          <WorkspaceLink href="/dashboard/cases">Dosya yönetimine git →</WorkspaceLink>
        </section>
      ) : route === 'editor' ? (
        <section className="folio">
          <SavedAnswers owner={guest.memberId||'guest'}/>
          <p>Belge adına tıklayarak metni düzenleyin. PDF, DOCX ve TXT dosyalarından yalnızca metin alınır. Bu alandaki değişiklikler sekmede tutulur. Gerçek müvekkil verisi kullanmayın.</p>
          {files.length>0&&<div className="rounded-xl border p-4">
            {!draft?<form className="flex flex-wrap items-end gap-2" onSubmit={e=>{e.preventDefault();setDraft(String(new FormData(e.currentTarget).get('file')));notify('')}}>
              <label className="grow">Belgenin ekleneceği dosya<select name="file">{files.map(f=><option key={f.id} value={f.id}>{f.caseCode} · {f.title}</option>)}</select></label>
              <button>Yeni belge oluştur</button>
            </form>:files.filter(f=>f.id===draft).map(f=><div key={f.id}>
              <DocumentEditor file={{...f,note:'',document:''}} create={()=>{setDraft('');setSearch('');notify('Belge bu sekmeye kaydedildi.')}}/>
              <button type="button" onClick={()=>setClosing(true)}>Vazgeç</button>
              {closing&&<ConfirmDialog title="Yeni belgeyi kapat" action="Belgeyi kapat" cancel={()=>setClosing(false)} confirm={()=>{setClosing(false);setDraft('')}}>
                <p>Kaydedilmemiş belge kapatılsın mı?</p>
              </ConfirmDialog>}
            </div>)}
          </div>}
          {!!guest.data.drafts?.length && <section aria-labelledby="noblerai-taslaklari">
            <h2 id="noblerai-taslaklari" className="folio-sub font-semibold">Noblerai taslakları</h2>
            <p>Taslaklar yalnızca bu tarayıcı sekmesinde saklanır. Dosyaya kaydedene kadar dosyada görünmez.</p>
            {guest.data.drafts.map(d=>{
              const parent=files.find(f=>f.id===d.caseId);
              return <DocumentEditor key={d.id} draftId={d.id} focus={d.id===wanted} file={{...(parent||{...emptyFile}),document:d.document,note:d.note}}/>;
            })}
          </section>}
          <label>Belge ara<input type="search" value={search} onChange={e=>setSearch(e.target.value)}/></label>
          {files.map(f=><div key={f.id} hidden={![f.title,f.document,f.note,...(f.documents||[]).flatMap(d=>[d.document,d.note])].join(' ').toLocaleLowerCase('tr-TR').includes(search.trim().toLocaleLowerCase('tr-TR'))}>
            <DocumentEditor file={f}/>
            {f.documents?.map(d=><DocumentEditor key={d.id} file={{...f,document:d.document,note:d.note}} docId={d.id} focus={d.id===wanted}/>)}
          </div>)}
          {!files.length && <NextLink href="/dashboard/cases">Belge eklemek için bir dosya oluşturun</NextLink>}
        </section>
      ) : file ? (
        <CaseFile key={file.id} file={file}/>
      ) : (
        <section className="folio">
          <h2>Kayıt bulunamadı</h2>
          <WorkspaceLink href="/dashboard">Genel bakışa dön</WorkspaceLink>
        </section>
      )}
    </div>
  );
}
