'use client';
import { useEffect, useState } from 'react';
import { FileText, Landmark, PenLine, Plus, Sparkles, Upload } from 'lucide-react';
import { CaseDocumentList, type DocumentDetails } from '@/components/dashboard/case-document-list';
import { PetitionDetailFields } from '@/components/dashboard/petition-detail-fields';
import { petitionDetailsFromForm, readPetitionDetails } from '@/lib/dashboard/petition-details';
import { CaseAgenda, CaseHeader, isActive } from '@/components/dashboard/case-file-parts';
import { CaseSummary } from '@/components/dashboard/case-summary';
import { describeDocuments } from '@/lib/dashboard/case-document-list';
import { ActionMenu, field, menuItem, muted, panel, quietButton, solidButton } from '@/components/dashboard/action-menu';
import { DialogFrame } from '@/components/tools/udf/dialog-frame';
import { BulkUploadDialog, type CaseStore } from '@/components/tools/udf/bulk-upload-dialog';
import { UyapImportDialog } from '@/components/tools/udf/uyap-import-dialog';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Tabs } from '@/components/ui/tabs';
import { useFieldErrors } from '@/components/ui/field-errors';
import { formatDateTR } from '@/lib/date';
import { openWithDocument } from '@/lib/udf/document-transfer';
import { localDocuments, openInNoblerai } from '@/lib/hukuk-ai/case-documents';
import type { guestSource } from './data';
import { useGuest } from './context';

type FileItem = ReturnType<ReturnType<typeof guestSource>['files']>[number];
const PARTY = { plaintiff: 'Davacı', defendant: 'Davalı', consultant: 'Danışan' };
export function FocusedRecord({ route }: { route: string }) {
  const g = useGuest()!;
  const id = new URLSearchParams(location.search).get('record');
  const e = g.events().find((x) => x.id === id && (x.source === 'task_deadline') === (route === 'tasks'));
  const file = g.files().find((x) => x.id === e?.caseId);
  return (
    <section className="folio">
      <a href={'/dashboard/' + route}>← {route === 'tasks' ? 'Görevler' : 'Takvim'}</a>
      {e ? (
        <>
          <h2>{e.title}</h2>
          <p>
            {e.undated ? 'Tarih belirtilmedi' : formatDateTR(e.when)} ·{' '}
            {e.status === 'done' ? 'Tamamlandı' : 'Devam ediyor'}
          </p>
          <p>{e.description}</p>
          <a href={'/dashboard/cases/' + file?.caseCode}>{e.caseTitle}</a>
        </>
      ) : (
        <p>Kayıt bulunamadı.</p>
      )}
    </section>
  );
}

export function LocalNote({ caseId }: { caseId?: string }) {
  const g = useGuest()!;
  const [msg, set] = useState('');
  const problems = useFieldErrors();
  return (
    <details className="rounded-xl border p-4">
      <summary className="cursor-pointer font-semibold">{caseId ? 'Not ekle' : 'Duruşma Notu'}</summary>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget),
            message = String(fields.get('message') || '').trim();
          const f = g.data.cases.find((x) => x.id === (caseId || fields.get('file')));
          if (problems.check({ file: !f && 'Dosya seçin.', message: !message && 'Not metnini yazın.' }) || !f) {
            set('');
            return;
          }
          f.updatedAt = f.lastNoteAt = new Date().toISOString();
          g.data.notes.unshift({ id: crypto.randomUUID(), message, caseId: f.id, createdAt: f.updatedAt });
          if (g.save() === false) {
            g.data.notes.shift();
            set('Not saklanamadı. Sekme depolamasını kontrol edin.');
            return;
          }
          e.currentTarget.reset();
          set('Not kaydedildi.');
        }}
        className="grid gap-2 py-2"
      >
        {!caseId && (
          <select name="file" aria-label="Dosya" {...problems.field('file')} required defaultValue="">
            <option value="">Dosya seçin</option>
            {g.files().map((f) => (
              <option key={f.id} value={f.id}>
                {f.caseCode} · {f.title}
              </option>
            ))}
          </select>
        )}
        {problems.message('file')}
        <textarea className="rounded border p-2" {...problems.field('message')} required name="message" aria-label="Not metni" />
        {problems.message('message')}
        <button className="rounded bg-[var(--ink-accent,#1a4447)] p-2 text-white">Notu kaydet</button>
        <p role="status">{msg}</p>
      </form>
    </details>
  );
}

export function CaseFile({ file: f }: { file: FileItem }) {
  const g = useGuest()!,
    r = g.data.cases.find((x) => x.id === f.id)!,
    d = f.details;
  const [msg, set] = useState(''),
    [saved, setSaved] = useState(''),
    problems = useFieldErrors(),
    [dialog, show] = useState<'new' | 'delete' | 'files' | 'uyap' | null>(null),
    [readingId, read] = useState<string | null>(null);
  useEffect(() => {
    // Rota metadata'sı ("Dosya ayrıntıları") hidrasyondan sonra yazılır; dosya açıkken dosya adı korunur.
    const want = f.title + ' | Dosyalar | Lexlieu';
    const apply = () => {
      if (document.title !== want) document.title = want;
    };
    apply();
    const watch = new MutationObserver(apply);
    watch.observe(document.head, { subtree: true, childList: true, characterData: true });
    return () => watch.disconnect();
  }, [f.title]);
  function save() {
    r.updatedAt = new Date().toISOString();
    return g.save() !== false;
  }
  const events = g.events().filter((e) => e.caseId === f.id).map((e) => ({ ...e, done: e.status === 'done' })),
    notes = g.data.notes.filter((n) => n.caseId === f.id),
    documents = localDocuments(f);
  const query = 'caseId=' + encodeURIComponent(f.id);
  const active = isActive(f.status);
  const reading = documents.find((doc) => doc.id === readingId);
  const text = (id: string) => documents.find((doc) => doc.id === id)!;
  const openInEditor = (id: string) => openWithDocument('/tools/udf', text(id).document, text(id).note, { plain: true });
  function remove() {
    const old = { ...g.data };
    g.data.cases = g.data.cases.filter((x) => x.id !== f.id);
    g.data.events = g.data.events.filter((x) => x.caseId !== f.id);
    g.data.notes = g.data.notes.filter((x) => x.caseId !== f.id);
    if (g.save() === false) {
      Object.assign(g.data, old);
      show(null);
      return;
    }
    location.assign('/dashboard/cases');
  }
  // Bu hesapta sunucu alanı yoktur: evrakın metni okunup sekmedeki dosyaya yazılır.
  const store: CaseStore = {
    existing: () => new Set((r.documents ?? []).filter((doc) => doc.size).map((doc) => `${doc.document.normalize('NFC')}|${doc.size}`)),
    async save(source, found) {
      const { extractRaw, unreadableReason } = await import('@/lib/hukuk-ai/files');
      let note: string;
      try {
        note = await extractRaw(source);
      } catch (error) {
        throw new Error(unreadableReason(error));
      }
      r.documents ??= [];
      const added = { id: crypto.randomUUID(), document: source.name, note, found, size: source.size, addedAt: new Date().toISOString() };
      r.documents.unshift(added);
      if (save()) return;
      r.documents = r.documents.filter((doc) => doc !== added);
      throw new Error('Belge saklanamadı. Sekme depolaması dolmuş olabilir.');
    },
  };
  async function saveDetails(id: string, details: DocumentDetails) {
    const target = id === 'main' ? r : r.documents?.find((doc) => doc.id === id);
    if (!target) return 'Belge bulunamadı.';
    const old = { documentDate: target.documentDate, kind: target.kind };
    Object.assign(target, details);
    if (save()) return null;
    Object.assign(target, old);
    return 'Değişiklik saklanamadı. Sekme depolamasını kontrol edin.';
  }
  const tabs = [
    {
      value: 'documents',
      label: `Belgeler (${documents.length})`,
      content: (
        <section className={panel}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">Belgeler</h2>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={quietButton} onClick={() => show('uyap')}>
                <Landmark size={16} aria-hidden /> UYAP’tan evrak al
              </button>
              <ActionMenu label="Belge ekle" solid trigger={<><Plus size={16} aria-hidden /> Belge ekle</>}>
                <button type="button" className={menuItem} onClick={() => show('files')}><Upload size={16} aria-hidden /> Bilgisayardan seç</button>
                <button type="button" className={menuItem} onClick={() => show('new')}><PenLine size={16} aria-hidden /> Metin yazarak oluştur</button>
              </ActionMenu>
            </div>
          </div>
          <p role="status" className="text-sm empty:hidden [&:not(:empty)]:mb-3">{msg}</p>
          <CaseDocumentList
            items={documents.map((doc) => ({
              id: doc.id,
              name: doc.document,
              documentDate: doc.documentDate,
              chosenKind: doc.kind,
              found: doc.found,
              addedAt: doc.addedAt,
              format: 'Metin',
            }))}
            open={(item) => read(item.id)}
            saveDetails={(item, details) => saveDetails(item.id, details)}
            menu={(item) => (
              <>
                <a className={menuItem} href={openInNoblerai(f.caseCode, item.id)}>
                  <Sparkles size={16} aria-hidden /> Noblerai’de aç
                </a>
                {text(item.id).note.trim() && (
                  <button type="button" className={menuItem} onClick={() => openInEditor(item.id)}>
                    <FileText size={16} aria-hidden /> UDF Editörü’nde aç
                  </button>
                )}
              </>
            )}
            empty={<p className={`py-8 text-center text-sm ${muted}`}>Henüz belge yok. İlk belgeyi “Belge ekle” ile ekleyin.</p>}
          />
        </section>
      ),
    },
    {
      value: 'agenda',
      label: `Duruşma ve görevler (${events.length})`,
      content: <CaseAgenda caseId={f.id} entries={events} query={query} active={active} />,
    },
    {
      value: 'notes',
      label: `Notlar (${notes.length})`,
      content: (
        <section className={`${panel} space-y-3 text-sm`}>
          <h2 className="text-lg font-semibold">Notlar</h2>
          <LocalNote caseId={f.id} />
          {notes.length ? (
            <ul>
              {notes.map((n) => (
                <li key={n.id} className="border-t border-[var(--border)] py-3">
                  <time className={`text-xs ${muted}`}>{formatDateTR(n.createdAt)}</time>
                  <p className="whitespace-pre-wrap break-words">{n.message}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className={muted}>Henüz not yok.</p>
          )}
        </section>
      ),
    },
    {
      value: 'ai-summary',
      label: 'Dosya özeti',
      content: (
        <CaseSummary
          caseId={f.id}
          documents={describeDocuments(documents.map((doc) => ({
            id: doc.id, name: doc.document, documentDate: doc.documentDate, chosenKind: doc.kind, found: doc.found, addedAt: doc.addedAt, format: 'Metin',
          })))}
          saved={r.summary ?? null}
          save={async (summary, documentIds) => {
            const old = r.summary;
            r.summary = { text: summary, at: new Date().toISOString(), documentIds };
            if (save()) return null;
            r.summary = old;
            return 'Sekme depolaması dolmuş olabilir.';
          }}
        />
      ),
    },
    {
      value: 'info',
      label: 'Dosya bilgileri',
      content: (
        <section className={`${panel} space-y-4 text-sm`}>
          <h2 className="text-lg font-semibold">Dosya bilgileri</h2>
          <dl className="grid gap-3 sm:grid-cols-3">
            {Object.entries({ 'Taraf tipi': d?.partyType && PARTY[d.partyType], 'Ad veya unvan': d?.fullName, 'İlgili kişi': d?.contactName }).map(([k, v]) => (
              <div key={k}>
                <dt className={`text-xs ${muted}`}>{k}</dt>
                <dd className="break-words font-medium">{v || '—'}</dd>
              </div>
            ))}
          </dl>
          <form
            noValidate
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              const fields = new FormData(e.currentTarget),
                value = (key: string) => String(fields.get(key) || '').trim();
              if (problems.check({ title: !value('title') && 'Dosya adını yazın.' })) return setSaved('');
              r.title = value('title');
              r.fileNo = value('no');
              r.tags = value('tags')
                .split(',')
                .map((t) => t.trim())
                .filter(Boolean);
              r.petitionDetails = petitionDetailsFromForm(fields);
              r.details = { ...d, email: value('email'), phone: value('phone') };
              setSaved(save() ? 'Değişiklikler kaydedildi.' : 'Değişiklikler saklanamadı. Sekme depolamasını kontrol edin.');
            }}
          >
            {(
              [
                ['title', 'Dosya adı', f.title],
                ['no', 'Dosya numarası', f.fileNo],
                ['tags', 'Etiket', f.tags?.join(', ')],
                ['phone', 'Telefon', d?.phone],
                ['email', 'E-posta', d?.email],
              ] as const
            ).map(([name, label, value]) => (
              <label key={name}>
                {label}
                <input {...(name === 'title' ? problems.field('title') : {})} required={name === 'title'} type={name === 'email' ? 'email' : 'text'} name={name} defaultValue={value || ''} className={`${field} mt-1 block w-full`} />
                {name === 'title' && problems.message('title')}
              </label>
            ))}
            <PetitionDetailFields values={readPetitionDetails(f.petitionDetails)} open />
            <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2">
              <button type="submit" className={solidButton}>Değişiklikleri kaydet</button>
              <button type="button" className={`${quietButton} !text-[var(--error)]`} onClick={() => show('delete')}>Dosyayı sil</button>
            </div>
          </form>
          <p role="status">{saved}</p>
        </section>
      ),
    },
  ];
  return (
    <div className="space-y-4">
      <CaseHeader
        title={f.title}
        code={f.caseCode}
        fileNo={f.fileNo}
        status={f.status}
        clients={f.clients}
        clientName={f.clientName}
        lawyer={f.lawyer}
        tags={f.tags ?? []}
        agenda={events}
        caseId={f.id}
        query={query}
        onStatus={(status) => {
          r.status = status;
          save();
        }}
        links={<a href={'/dashboard/time-billing?' + query} className={quietButton}>Çalışma ve Tahsilat</a>}
      />
      <Tabs items={tabs} />
      {dialog === 'delete' && (
        <ConfirmDialog title="Dosya silinsin mi?" action="Dosyayı sil" cancel={() => show(null)} confirm={remove}>
          <p>{f.caseCode + ' dosyası, belgeleri, notları ve ilgili görev ve etkinlikler bu sekmeden silinir.'}</p>
        </ConfirmDialog>
      )}
      {dialog === 'uyap' && <UyapImportDialog caseId={f.id} caseTitle={f.title} store={store} close={() => show(null)} onUploaded={() => {}} />}
      {dialog === 'files' && <BulkUploadDialog caseId={f.id} store={store} close={() => show(null)} />}
      {dialog === 'new' && (
        <NewDocument
          close={() => show(null)}
          save={(document, note) => {
            r.documents ??= [];
            r.documents.unshift({ id: crypto.randomUUID(), document, note, addedAt: new Date().toISOString() });
            if (!save()) {
              r.documents.shift();
              return false;
            }
            set('Belge bu sekmeye kaydedildi.');
            return true;
          }}
        />
      )}
      {reading && (
        <DialogFrame title={reading.document} close={() => read(null)} wide>
          <p className="max-h-[55vh] overflow-auto whitespace-pre-wrap break-words rounded-lg border border-[var(--border)] p-4 text-sm leading-relaxed">
            {reading.note.trim() || 'Bu belgenin metni yok.'}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <a className={quietButton} href={openInNoblerai(f.caseCode, reading.id)}>Noblerai’de aç</a>
            {reading.note.trim() && <button type="button" className={quietButton} onClick={() => openInEditor(reading.id)}>UDF Editörü’nde aç</button>}
            <button type="button" autoFocus className={solidButton} onClick={() => read(null)}>Kapat</button>
          </div>
        </DialogFrame>
      )}
    </div>
  );
}

function NewDocument({ close, save }: { close: () => void; save: (name: string, text: string) => boolean }) {
  const problems = useFieldErrors();
  const [error, fail] = useState('');
  return (
    <DialogFrame title="Belge ekle" close={close}>
      <form
        noValidate
        className="space-y-3 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget),
            name = String(fields.get('name')).trim(),
            text = String(fields.get('body')).trim();
          fail('');
          if (problems.check({ name: !name && 'Belge adı gerekli.', body: !text && 'Belge metni gerekli.' })) return;
          if (save(name, text)) close();
          else fail('Belge saklanamadı. Sekme depolamasını kontrol edin.');
        }}
      >
        <label className="block font-medium">
          Belge adı
          <input name="name" {...problems.field('name')} className={`${field} mt-1 block w-full`} />
        </label>
        {problems.message('name')}
        <label className="block font-medium">
          Belge metni
          <textarea name="body" rows={7} {...problems.field('body')} className={`${field} mt-1 block w-full py-2`} />
        </label>
        {problems.message('body')}
        {error && <p role="alert" className="field-error font-medium">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={quietButton} onClick={close}>Vazgeç</button>
          <button type="submit" className={solidButton}>Belgeyi kaydet</button>
        </div>
      </form>
    </DialogFrame>
  );
}
