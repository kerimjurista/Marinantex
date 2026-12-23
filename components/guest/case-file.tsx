'use client';
import NextLink from 'next/link';
import { useEffect, useState } from 'react';
import { formatDateTR } from '@/lib/date';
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
  return (
    <details className="rounded-xl border p-4">
      <summary className="cursor-pointer font-semibold">{caseId ? 'Not ekle' : 'Duruşma Notu'}</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget),
            message = String(fields.get('message') || '').trim();
          const f = g.data.cases.find((x) => x.id === (caseId || fields.get('file')));
          if (!f || !message) {
            set('Dosya seçin ve not yazın.');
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
          <select name="file" aria-label="Dosya" required defaultValue="">
            <option value="">Dosya seçin</option>
            {g.files().map((f) => (
              <option key={f.id} value={f.id}>
                {f.caseCode} · {f.title}
              </option>
            ))}
          </select>
        )}
        <textarea className="rounded border p-2" required name="message" aria-label="Not metni" />
        <button className="rounded bg-slate-900 p-2 text-white">Notu kaydet</button>
        <p role="status">{msg}</p>
      </form>
    </details>
  );
}

export function CaseFile({ file: f }: { file: FileItem }) {
  const g = useGuest()!,
    r = g.data.cases.find((x) => x.id === f.id)!,
    d = f.details;
  const [error, fail] = useState(''),
    [msg, set] = useState('');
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
  return (
    <section className="folio break-words">
      <NextLink href="/dashboard/cases">← Dosyalar</NextLink>
      <div className="flex flex-wrap items-center gap-3">
        <span>Dosya kodu · {f.caseCode}</span>
        <strong className="rounded-full bg-blue-50 px-3 py-1 text-blue-900">{labels[f.status]}</strong>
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
            d?.partyType && { plaintiff: 'Davacı', defendant: 'Davalı', consultant: 'Danışman' }[d.partyType],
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
              {{ open: 'Aç', in_progress: 'İlerlet', closed: 'Kapat', archived: 'Arşivle' }[k]}
            </button>
          ))}
        <a href={'/dashboard/time-billing?' + query}>Zaman ve Tahsilat</a>
        <button
          onClick={() => {
            if (
              !confirm(
                f.caseCode + ' dosyası, belgeleri, notları ve ilgili görev ve etkinlikler bu sekmeden silinsin mi?',
              )
            )
              return;
            const old = { ...g.data };
            g.data.cases = g.data.cases.filter((x) => x.id !== f.id);
            g.data.events = g.data.events.filter((x) => x.caseId !== f.id);
            g.data.notes = g.data.notes.filter((x) => x.caseId !== f.id);
            if (g.save() === false) {
              Object.assign(g.data, old);
              return;
            }
            location.assign('/dashboard/cases');
          }}
        >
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
            <h3 className="font-semibold">{task ? 'Görevler' : 'Duruşmalar ve etkinlikler'}</h3>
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
          </section>
        );
      })}
      <h3 className="border-t pt-4 font-semibold">Notlar</h3>
      {notes.length ? notes.map((n) => <p key={n.id}>{n.message}</p>) : <p>Henüz not yok.</p>}
      <LocalNote caseId={f.id} />
      </div>
      <div className="min-w-0">
      <h3 className="border-t pt-4 font-semibold">Belgeler</h3>
      {[...(f.document ? [{ id: 'main', document: f.document, note: f.note }] : []), ...(f.documents || [])].map(
        (doc) => (
          <details key={doc.id}>
            <summary className="cursor-pointer">{doc.document}</summary>
            <p className="whitespace-pre-wrap">{doc.note}</p>
          </details>
        ),
      )}
      <NextLink href="/editor">Belge düzenleyiciyi aç</NextLink>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          set('');
          const fields = new FormData(e.currentTarget),
            document = String(fields.get('name')).trim(),
            note = String(fields.get('body')).trim();
          if (!document || !note) {
            fail(!document ? 'Belge adı gerekli.' : 'Belge metni gerekli.');
            return;
          }
          r.documents ??= [];
          r.documents.unshift({ id: crypto.randomUUID(), document, note });
          if (!save()) {
            r.documents.shift();
            fail('Belge saklanamadı. Sekme depolamasını kontrol edin.');
            return;
          }
          fail('');
          e.currentTarget.reset();
          set('Belge bu sekmeye kaydedildi.');
        }}
      >
        <h3>Yeni belge</h3>
        <label>
          Belge adı
          <input required name="name" />
        </label>
        {error.startsWith('Belge adı') && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <label>
          Belge metni
          <textarea required name="body" />
        </label>
        {error && !error.startsWith('Belge adı') && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <button>Belgeyi kaydet</button>
        <p role="status">{msg}</p>
      </form>
      </div>
      </div>
    </section>
  );
}
