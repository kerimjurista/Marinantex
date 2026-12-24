'use client';
import Link from 'next/link';
import type { Route } from 'next';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatDateTR } from '@/lib/date';

type Entry = { id: string; title: string; when: string; source: string; description?: string; caseId: string };
export type OfficeFields = {
  lawyer?: string;
  canEdit: boolean;
  clientName?: string;
  notes: { id: string; created_at: string; message: string }[] | null;
};
type FileData = OfficeFields & {
  id: string;
  updatedAt: string;
  status: string;
  title: string;
  fileNo: string | null;
  tags: string[];
  linkedClients: { id: string; fullName: string; phone?: string | null; email: string | null; party?: string | null }[];
};
const party: Record<string, string> = { plaintiff: 'Davacı', defendant: 'Davalı', consultant: 'Danışan' };
export function OfficeFile({ file, refresh }: { file: FileData; refresh: () => void }) {
  const [msg, set] = useState(''),
    [busy, lock] = useState(false);
  const removed = file.tags.includes('__lex_trash__');
  const active = !removed && ['open', 'in_progress'].includes(file.status);
  const events = useAgenda(file.id);
  async function update(action: string, fields?: FormData) {
    lock(true);
    set('');
    try {
      const r = await fetch('/api/dashboard/cases/detail', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          caseId: file.id,
          updatedAt: file.updatedAt,
          action,
          title: fields?.get('title'),
          fileNo: fields?.get('fileNo'),
          tags: String(fields?.get('tags') || '')
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
        }),
      });
      if (!r.ok || !(await r.json()).ok) {
        set(
          r.status === 409
            ? 'Dosya değişti. Yenileyip tekrar deneyin.'
            : 'İşlem yapılamadı. Alanları ve yetkinizi kontrol edin.',
        );
        return;
      }
      set(action === 'trash' ? 'Dosya çöp kutusuna taşındı. Çöp Kutusu sayfasından geri alabilir veya kalıcı silebilirsiniz.' : 'Değişiklikler kaydedildi.');
      refresh();
    } catch {
      set('Bağlantı hatası. Kaydı kontrol edin.');
    } finally {
      lock(false);
    }
  }
  return (
    <section className="grid min-w-0 gap-4 rounded-xl border bg-white p-4 text-sm text-slate-800">
      <p>
        Avukat · {file.lawyer || '—'}　 Etiketler · {file.tags.filter((t) => t !== '__lex_trash__').join(', ') || '—'}
      </p>
      {file.clientName && <p>{file.clientName}</p>}
      {file.linkedClients.map((c) => (
        <p key={c.id}>{[c.fullName, party[c.party || ''], c.phone, c.email].filter(Boolean).join(' · ')}</p>
      ))}
      {removed && <p><strong>Çöp kutusunda</strong> · <Link href={'/dashboard/trash?tur=dosyalar' as Route} className="underline">Çöp Kutusu’nu aç</Link></p>}
      {file.canEdit &&
        (removed ? (
          <button disabled={busy} onClick={() => update('restore')}>
            Geri yükle
          </button>
        ) : (
          <>
            <details>
              <summary className="cursor-pointer font-semibold">Dosyayı düzenle</summary>
              <form
                key={file.updatedAt}
                className="grid gap-3 py-3 sm:grid-cols-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void update('edit', new FormData(e.currentTarget));
                }}
              >
                <label>
                  Dosya adı
                  <input
                    className="block w-full rounded border p-2"
                    name="title"
                    required
                    minLength={3}
                    maxLength={180}
                    defaultValue={file.title}
                  />
                </label>
                <label>
                  Dosya numarası
                  <input
                    className="block w-full rounded border p-2"
                    name="fileNo"
                    maxLength={64}
                    defaultValue={file.fileNo || ''}
                  />
                </label>
                <label>
                  Etiketler (virgülle ayırın)
                  <input className="block w-full rounded border p-2" name="tags" defaultValue={file.tags.join(', ')} />
                </label>
                <button className="rounded bg-slate-900 p-2 text-white" disabled={busy}>
                  Değişiklikleri kaydet
                </button>
              </form>
            </details>
            <details>
              <summary className="cursor-pointer text-red-700">Dosyayı sil</summary>
              <p>Dosya çöp kutusuna taşınır. Siz kalıcı silene kadar belgeleri ve bağlı işlemleriyle orada durur, geri alabilirsiniz.</p>
              <button className="my-2 rounded border p-2 text-red-700" disabled={busy} onClick={() => update('trash')}>
                Çöp kutusuna taşı
              </button>
            </details>
          </>
        ))}
      <span role="status">{msg}</span>
      <div className="grid gap-4 sm:grid-cols-2">
        {['timeline_event', 'task_deadline'].map((source) => {
          const list = events.data?.filter((e) => e.source === source) || [];
          return (
            <section key={source}>
              <h2 className="mb-2 font-semibold">
                {source === 'timeline_event' ? 'Duruşmalar ve etkinlikler' : 'Tarihli görevler'}
              </h2>
              {events.isLoading
                ? 'Yükleniyor…'
                : events.isError
                  ? 'Kayıtlar alınamadı.'
                  : !list.length
                    ? <>
                        Kayıt yok.{' '}
                        {active && (
                          <a className="underline" href={'/dashboard/' + (source === 'task_deadline' ? 'tasks?openTask=1' : 'calendar?openHearing=1') + '&caseId=' + encodeURIComponent(file.id)}>
                            {source === 'task_deadline' ? 'Görev ekle' : 'Duruşma ekle'}
                          </a>
                        )}
                      </>
                    : list.map((e) => (
                        <article
                          key={e.id}
                          id={'record-' + e.id}
                          className="scroll-mt-24 rounded p-2 target:bg-blue-50"
                        >
                          <a
                            className="text-blue-800 underline"
                            href={
                              '/dashboard/' +
                              (e.source === 'task_deadline' ? 'tasks' : 'calendar') +
                              '?caseId=' +
                              file.id +
                              '&record=' +
                              encodeURIComponent(e.id)
                            }
                          >
                            {e.title} · {formatDateTR(e.when)}
                          </a>
                          <p>{e.description}</p>
                        </article>
                      ))}
            </section>
          );
        })}
      </div>
      <details open>
        <summary className="cursor-pointer font-semibold">Dosya notları</summary>
        <div className="max-h-64 overflow-auto">
          {file.notes === null
            ? 'Notlar alınamadı.'
            : file.notes.length
              ? file.notes.map((n) => (
                  <p key={n.id} className="whitespace-pre-wrap break-words border-b py-2">
                    {formatDateTR(n.created_at)} · {n.message}
                  </p>
                ))
              : <>
                  Henüz not yok.{' '}
                  {active && <a className="underline" href={'/dashboard/cases?openNote=1&caseId=' + encodeURIComponent(file.id)}>Not ekle</a>}
                </>}
        </div>
      </details>
    </section>
  );
}

export function NewCaseDocument({ upload, busy }: { upload: (f: File) => Promise<boolean>; busy: boolean }) {
  const [error, set] = useState<{ field?: 'name' | 'text'; text: string } | null>(null),
    [working, lock] = useState(false);
  return (
    <form
      noValidate
      className="mb-5 grid gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget,
          fields = new FormData(form),
          name = String(fields.get('name')).trim(),
          text = String(fields.get('text')).trim();
        if (!name || !text) {
          const field = name ? 'text' : 'name';
          set({ field, text: name ? 'Belge metni gerekli.' : 'Belge adı gerekli.' });
          (form.elements.namedItem(field) as HTMLElement).focus();
          return;
        }
        lock(true);
        set(null);
        try {
          const { Document, Packer, Paragraph } = await import('docx');
          const blob = await Packer.toBlob(
            new Document({ sections: [{ children: text.split(/\r?\n/).map((t) => new Paragraph(t)) }] }),
          );
          if (
            await upload(
              new File([blob], name.replace(/\.docx$/i, '') + '.docx', {
                type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              }),
            )
          )
            form.reset();
        } catch {
          set({ text: 'Belge oluşturulamadı.' });
        } finally {
          lock(false);
        }
      }}
    >
      <label>
        Belge adı
        <input className="block w-full rounded border p-2" name="name" maxLength={120} aria-invalid={error?.field === 'name'} aria-describedby={error?.field === 'name' ? 'new-case-doc-error' : undefined} />
      </label>
      {error?.field === 'name' && (
        <p id="new-case-doc-error" role="alert" className="text-red-700">
          {error.text}
        </p>
      )}
      <label>
        Belge metni
        <textarea className="block w-full rounded border p-2" rows={5} name="text" maxLength={100000} aria-invalid={error?.field === 'text'} aria-describedby={error?.field === 'text' ? 'new-case-doc-error' : undefined} />
      </label>
      {error && error.field !== 'name' && (
        <p id="new-case-doc-error" role="alert" className="text-red-700">
          {error.text}
        </p>
      )}
      <button disabled={working || busy} className="rounded bg-slate-900 p-2 text-white">
        Belgeyi kaydet
      </button>
    </form>
  );
}

function useAgenda(id: string) {
  return useQuery<Entry[]>({
    enabled: !!id,
    queryKey: ['case-agenda', id],
    queryFn: async () => {
      const r = await fetch('/api/dashboard/calendar?caseId=' + id + '&from=2000-01-01&to=2099-12-31', {
        cache: 'no-store',
      });
      if (!r.ok) throw Error();
      return (await r.json()).items.filter((e: Entry) => e.caseId === id);
    },
  });
}
export function OfficeRecord({ children, task = false }: { children: React.ReactNode; task?: boolean }) {
  const params = useSearchParams(),
    id = params?.get('caseId') || '',
    record = params?.get('record');
  const valid = /^[a-f0-9-]{36}$/i.test(id) && !!record;
  const events = useAgenda(valid ? id : '');
  if (!valid) return children;
  const entry = events.data?.find((e) => e.id === record && (e.source === 'task_deadline') === task);
  return (
    <section className="grid gap-4 rounded-xl border bg-white p-5 text-slate-800">
      <a href={'/dashboard/cases/' + id}>← Dosyaya dön</a>
      {events.isLoading ? (
        'Kayıt yükleniyor…'
      ) : !entry ? (
        'Kayıt bulunamadı veya erişim izniniz yok.'
      ) : (
        <>
          <h2 className="text-xl font-semibold">{entry.title}</h2>
          <time>{new Date(entry.when).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })}</time>
          <p>{entry.description}</p>
        </>
      )}
      <a href={task ? '/dashboard/tasks' : '/dashboard/calendar'}>{task ? 'Tüm görevler' : 'Takvimi aç'}</a>
    </section>
  );
}
