'use client';
import { useState, useReducer, useEffect, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { QueryClientProvider, QueryClient } from '@tanstack/react-query';
import { GuestContext, useGuest, WorkspaceLink } from './context';
import { useFieldErrors } from '@/components/ui/field-errors';
import { guestSource, sample } from './data';
import { AssistantShellGate } from '@/components/assistant/assistant-shell-gate';
import dynamic from 'next/dynamic';

// Bu dosya her sayfanın iskeletinde yer alır; misafir ekranları ve belge araçları yalnız açılınca iner.
const loading = () => <p role="status" className="p-8">Yükleniyor…</p>;
const CaseFile = dynamic(() => import('./case-file').then((part) => part.CaseFile), { loading });
const FocusedRecord = dynamic(() => import('./case-file').then((part) => part.FocusedRecord), { loading });
const LegalSearch = dynamic(() => import('@/components/tools/legal-search').then((part) => part.LegalSearch), { loading });
const Personal = dynamic(() => import('./personal').then((part) => part.Personal), { loading });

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
        <AssistantShellGate />
      </QueryClientProvider>
    </GuestContext.Provider>
  );
}
export function RecordContent({ children }: { children: ReactNode }) {
  const guest = useGuest();
  const [notice, notify] = useState('');
  const problems=useFieldErrors();
  if (!guest) return children;
  const route = guest.path.replace(/^\/dashboard\/|^\//, '');
  if(['calendar','tasks'].includes(route)&&new URLSearchParams(location.search).has('record'))return <FocusedRecord route={route}/>;
  if (route==='tools/kaynak-ictihat-arama')return <LegalSearch/>;
  if (['office','time-billing','settings','invites','profile'].includes(route)) return <Personal key={route} route={route}/>;
  if (!route.startsWith('cases/') && !route.startsWith('clients/')) return children;
  const files = guest.files();
  const person = guest.data.clients.find((c) => route === 'clients/' + c.id);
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
              // Dosya bilgilerindeki taraf adı da müvekkille birlikte değişir.
              for (const file of guest.data.cases)
                if (file.clientIds.includes(person.id) && file.details?.fullName === person.fullName) file.details = { ...file.details, fullName: name };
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
