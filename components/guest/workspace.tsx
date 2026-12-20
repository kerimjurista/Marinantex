'use client';
import { formatDateTR } from '@/lib/date';
import { useState, useReducer, useEffect, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { QueryClientProvider, QueryClient } from '@tanstack/react-query';
import { GuestContext, useGuest, WorkspaceLink } from './context';
import { Personal, PublicSearch } from './personal';
import { guestSource, sample } from './data';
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
        notify('Tarayıcı depolaması kapalı. Değişiklikler yenilemede silinir.');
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
  if (!guest) return children;
  const route = guest.path.replace(/^\/dashboard\/|^\//, '');
  if (route==='tools/kaynak-ictihat-arama')return <PublicSearch/>;
  if (['office','time-billing','settings','invites','profile'].includes(route)) return <Personal key={route} route={route}/>;
  if (!route.startsWith('cases/') && !route.startsWith('clients/') && route !== 'editor') return children;
  const files = guest.files();
  const person = guest.data.clients.find((c) => route === 'clients/' + c.id);
  const file = files.find((f) => route === 'cases/' + f.id);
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
              if(name.length<3){notify('Ad veya unvan en az üç karakter olmalı.');return;}
              person.fullName = name;
              guest.save();
              notify('Müvekkil kaydedildi.');
            }}
          >
            <label>
              Ad soyad veya unvan
              <input required minLength={3} name="fullName" pattern=".*\S.*" defaultValue={person.fullName} />
            </label>
            <button>Kaydet</button>
          </form>
          <h3>İlgili dosyalar</h3>
          {files
            .filter((f) => f.clientIds.includes(person.id))
            .map((f) => (
              <a key={f.id} href={'/dashboard/cases/' + f.id}>
                {f.title}
              </a>
            ))}
          <WorkspaceLink href="/dashboard/cases">Dosya yönetimine git →</WorkspaceLink>
        </section>
      ) : route === 'editor' ? (
        <section className="folio">
          <h2>Dosya belgeleri</h2>
          <p>Örnek belgeleri düzenlemek için dosyayı açın. Yükleme kapalıdır.</p>
          <label>Belge ara<input type="search" value={search} onChange={e=>setSearch(e.target.value)}/></label>
          {files.filter(f=>[f.title,f.document,f.note].join(' ').toLocaleLowerCase('tr-TR').includes(search.trim().toLocaleLowerCase('tr-TR'))).map(f=>(
            <div key={f.id} className="flex flex-wrap items-center gap-2">
              <a href={'/dashboard/cases/'+f.id}>{f.document || 'Belge ekle'} · {f.title}</a>
              {f.note && ['pdf','docx'].map(format=><button type="button" key={format} onClick={async()=>{
                try {await (await import('@/lib/hukuk-ai/files')).download(f.note,format,f.document || f.title);}
                catch {notify('Belge indirilemedi. Tekrar deneyin.');}
              }}>{format.toUpperCase()} indir</button>)}
            </div>
          ))}
        </section>
      ) : file ? (
        <section className="folio">
          <WorkspaceLink href="/dashboard/cases">← Dosyalar</WorkspaceLink>
          <h2>{file.title}</h2>
          <a href={file.clientIds.length ? '/dashboard/clients/' + file.clientIds[0] : '/dashboard/clients'}>
            {file.clientName || 'Müvekkil atanmadı'}
          </a>
          <p>Dosya kodu · {file.caseCode}</p>
          {file.fileNo && <p>Dosya numarası · {file.fileNo}</p>}
          {['open','in_progress'].includes(file.status) && <nav aria-label="Dosya işlemleri" className="flex flex-wrap gap-4">
            <a href={'/dashboard/calendar?openHearing=1&caseId='+encodeURIComponent(file.id)}>Duruşma ekle</a>
            <a href={'/dashboard/tasks?openTask=1&caseId='+encodeURIComponent(file.id)}>Görev ekle</a>
            <a href={'/dashboard/cases?openNote=1&caseId='+encodeURIComponent(file.id)}>Not ekle</a>
          </nav>}
          {!guest.events().some(e=>e.caseId===file.id) && <p>Henüz duruşma veya görev yok.</p>}
          {!guest.data.notes.some(n=>n.caseId===file.id) && <p>Henüz not yok.</p>}
          {guest
            .events()
            .filter((e) => e.caseId === file.id)
            .map((e) => (
              <a href={e.source === 'task_deadline' ? '/dashboard/tasks' : '/dashboard/calendar'} key={e.id}>
                {e.title} · {e.undated ? 'Tarih belirtilmedi' : formatDateTR(e.when)}{' '}
                {e.status === 'done' ? '✓' : ''}
              </a>
            ))}
          {guest.data.notes
            .filter((n) => n.caseId === file.id)
            .map((n) => (
              <p key={n.id}>{n.message}</p>
            ))}
          <form noValidate
            onSubmit={(e) => {
              e.preventDefault();
              const fields = new FormData(e.currentTarget);
              if(!String(fields.get('name')||'').trim()){notify('Belge adı gerekli.');return;}
              const record = guest.data.cases.find((f) => f.id === file.id)!;
              record.document = String(fields.get('name')).trim();
              record.note = String(fields.get('body'));
              guest.save();
              notify('Belge kaydedildi.');
            }}
          >
            <label>
              Belge adı
              <input required pattern=".*\S.*" name="name" defaultValue={file.document} />
            </label>
            <label>
              Belge metni
              <textarea name="body" required defaultValue={file.note} />
            </label>
            <button>Belgeyi kaydet</button>
          </form>
        </section>
      ) : (
        <section className="folio">
          <h2>Kayıt bulunamadı</h2>
          <WorkspaceLink href="/dashboard">Genel bakışa dön</WorkspaceLink>
        </section>
      )}
    </div>
  );
}
