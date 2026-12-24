'use client';
import NextLink from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { WorkspaceDialog } from '@/components/ui/workspace-dialog';
import { useFieldErrors } from '@/components/ui/field-errors';
import { formatDateTR } from '@/lib/date';
import { openWithDocument } from '@/lib/udf/document-transfer';
import { localDocuments, openInNoblerai } from '@/lib/hukuk-ai/case-documents';
import type { guestSource } from './data';
import { useGuest } from './context';

type FileItem = ReturnType<ReturnType<typeof guestSource>['files']>[number];
const labels = { open: 'Açık', in_progress: 'İlerliyor', closed: 'Kapalı', archived: 'Arşiv' };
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
  const [error, fail] = useState<{ field?: 'name' | 'body'; text: string } | null>(null),
    [msg, set] = useState(''),
    [deleting, askDelete] = useState(false);
  const deleteButton = useRef<HTMLButtonElement>(null);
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
  const events = g.events().filter((e) => e.caseId === f.id),
    notes = g.data.notes.filter((n) => n.caseId === f.id);
  const query = 'caseId=' + encodeURIComponent(f.id);
  function keep() {
    askDelete(false);
    requestAnimationFrame(() => deleteButton.current?.focus());
  }
  function remove() {
    const old = { ...g.data };
    g.data.cases = g.data.cases.filter((x) => x.id !== f.id);
    g.data.events = g.data.events.filter((x) => x.caseId !== f.id);
    g.data.notes = g.data.notes.filter((x) => x.caseId !== f.id);
    if (g.save() === false) {
      Object.assign(g.data, old);
      keep();
      return;
    }
    location.assign('/dashboard/cases');
  }
  return (
    <>
    {/* Klasik stil kuralları pencereye sızmasın diye .folio dışında durur. */}
    {deleting && (
      <WorkspaceDialog label="Dosyayı sil" close={keep}>
        <div className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-[var(--text)]">
          <h2 className="text-lg font-semibold">Dosyayı sil</h2>
          <p className="my-4">
            {f.caseCode + ' dosyası, belgeleri, notları ve ilgili görev ve etkinlikler bu sekmeden silinsin mi?'}
          </p>
          <div className="flex flex-wrap justify-end gap-3">
            <Button autoFocus variant="outline" onClick={keep}>Vazgeç</Button>
            <Button variant="destructive" onClick={remove}>Dosyayı sil</Button>
          </div>
        </div>
      </WorkspaceDialog>
    )}
    <section className="folio break-words">
      <NextLink href="/dashboard/cases">← Dosyalar</NextLink>
      <div className="flex flex-wrap items-center gap-3">
        <span>Dosya kodu · {f.caseCode}</span>
        <strong className="rounded-full bg-[color-mix(in_srgb,var(--primary)_14%,var(--surface))] px-3 py-1 text-[var(--text)]">{labels[f.status]}</strong>
      </div>
      <h1>{f.title}</h1>
      <a href={f.clientIds.length ? '/dashboard/clients/' + f.clientIds[0] : '/dashboard/clients'}>
        {f.clientName || 'Müvekkil atanmadı'}
      </a>
      <dl className="grid gap-3 rounded-xl border p-4 sm:grid-cols-2">
        {Object.entries({
          'Dosya numarası': f.fileNo,
          Avukat: f.lawyer,
          Etiket: f.tags?.join(', '),
          'Taraf tipi':
            d?.partyType && { plaintiff: 'Davacı', defendant: 'Davalı', consultant: 'Danışan' }[d.partyType],
          'Ad veya unvan': d?.fullName,
          'İlgili kişi': d?.contactName,
          Telefon: d?.phone,
          'E-posta': d?.email,
        }).map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs opacity-75">{k}</dt>
            <dd>{v || '—'}</dd>
          </div>
        ))}
      </dl>
      <nav aria-label="Dosya işlemleri" className="flex flex-wrap gap-3">
        {(Object.keys(labels) as Array<keyof typeof labels>)
          .filter((k) => k !== f.status)
          .map((k) => (
            <button
              key={k}
              onClick={() => {
                r.status = k;
                save();
              }}
            >
              {{ open: 'Açık yap', in_progress: 'İlerlet', closed: 'Kapat', archived: 'Arşivle' }[k]}
            </button>
          ))}
        <a href={'/dashboard/time-billing?' + query}>Çalışma ve Tahsilat</a>
        <button type="button" ref={deleteButton} className="file-delete" aria-haspopup="dialog" onClick={() => askDelete(true)}>
          Dosyayı sil
        </button>
      </nav>
      <details>
        <summary className="cursor-pointer font-semibold">Dosyayı düzenle</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget),
              value = (key: string) => String(fields.get(key) || '').trim();
            if (!value('title')) return;
            r.title = value('title');
            r.fileNo = value('no');
            r.tags = value('tags')
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean);
            r.details = { ...d, email: value('email'), phone: value('phone') };
            if (save()) e.currentTarget.closest('details')!.open = false;
          }}
        >
          <label>
            Dosya adı
            <input required name="title" defaultValue={f.title} />
          </label>
          <label>
            Dosya numarası
            <input name="no" defaultValue={f.fileNo || ''} />
          </label>
          <label>
            Etiket
            <input name="tags" defaultValue={f.tags?.join(', ')} />
          </label>
          <label>
            Telefon
            <input name="phone" defaultValue={d?.phone} />
          </label>
          <label>
            E-posta
            <input type="email" name="email" defaultValue={d?.email} />
          </label>
          <button>Değişiklikleri kaydet</button>
        </form>
      </details>
      {/* lg ve üstünde iki kolon: sol kayıtlar ve notlar, sağ belgeler */}
      <div className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-10">
      <div className="min-w-0">
      {(['timeline_event', 'task_deadline'] as const).map((source) => {
        const task = source === 'task_deadline',
          items = events.filter((e) => e.source === source),
          path = task ? '/dashboard/tasks' : '/dashboard/calendar';
        return (
          <section key={source} className="grid gap-2 border-t pt-4">
            <h2 className="folio-sub font-semibold">{task ? 'Görevler' : 'Duruşmalar ve etkinlikler'}</h2>
            {items.map((e) => (
              <a key={e.id} href={path + '?record=' + encodeURIComponent(e.id)}>
                {e.title} · {e.undated ? 'Tarih belirtilmedi' : formatDateTR(e.when)} {e.status === 'done' ? '✓' : ''}
              </a>
            ))}
            {!items.length && <p>Henüz kayıt yok.</p>}
            {['open', 'in_progress'].includes(f.status) && (
              <a href={path + (task ? '?openTask=1&' : '?openHearing=1&') + query}>
                {task ? 'Görev ekle' : 'Duruşma ekle'}
              </a>
            )}
            {task && ['open', 'in_progress'].includes(f.status) && <a href={'/tools/sure-hesaplayici?' + query}>Süre hesapla</a>}
          </section>
        );
      })}
      <h2 className="folio-sub border-t pt-4 font-semibold">Notlar</h2>
      {notes.length ? notes.map((n) => <p key={n.id}>{n.message}</p>) : <p>Henüz not yok.</p>}
      <LocalNote caseId={f.id} />
      </div>
      <div className="min-w-0">
      <h2 className="folio-sub border-t pt-4 font-semibold">Belgeler</h2>
      {localDocuments(f).map(
        (doc) => (
          <details key={doc.id}>
            <summary className="cursor-pointer">{doc.document}</summary>
            <p className="whitespace-pre-wrap">{doc.note}</p>
            <a href={openInNoblerai(f.caseCode, doc.id)}>
              Noblerai’de aç<span className="sr-only">: {doc.document}</span>
            </a>{' '}
            {doc.note.trim() && (
              <button type="button" onClick={() => openWithDocument('/tools/udf', doc.document, doc.note, { plain: true })}>
                UDF Editörü’nde aç<span className="sr-only">: {doc.document}</span>
              </button>
            )}
          </details>
        ),
      )}
      <a href="/tools/udf">UDF Editörü’nü aç</a>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          set('');
          const fields = new FormData(e.currentTarget),
            document = String(fields.get('name')).trim(),
            note = String(fields.get('body')).trim();
          if (!document || !note) {
            const field = document ? 'body' : 'name';
            fail({ field, text: document ? 'Belge metni gerekli.' : 'Belge adı gerekli.' });
            (e.currentTarget.elements.namedItem(field) as HTMLElement).focus();
            return;
          }
          r.documents ??= [];
          r.documents.unshift({ id: crypto.randomUUID(), document, note });
          if (!save()) {
            r.documents.shift();
            fail({ text: 'Belge saklanamadı. Sekme depolamasını kontrol edin.' });
            return;
          }
          fail(null);
          e.currentTarget.reset();
          set('Belge bu sekmeye kaydedildi.');
        }}
      >
        <h3>Yeni belge</h3>
        <label>
          Belge adı
          <input required name="name" aria-invalid={error?.field === 'name'} aria-describedby={error?.field === 'name' ? 'new-doc-error' : undefined} />
        </label>
        {error?.field === 'name' && (
          <p id="new-doc-error" role="alert" className="text-sm text-red-700">
            {error.text}
          </p>
        )}
        <label>
          Belge metni
          <textarea required name="body" aria-invalid={error?.field === 'body'} aria-describedby={error?.field === 'body' ? 'new-doc-error' : undefined} />
        </label>
        {error && error.field !== 'name' && (
          <p id="new-doc-error" role="alert" className="text-sm text-red-700">
            {error.text}
          </p>
        )}
        <button>Belgeyi kaydet</button>
        <p role="status">{msg}</p>
      </form>
      </div>
      </div>
    </section>
    </>
  );
}
