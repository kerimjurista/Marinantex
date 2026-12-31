'use client';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { petitionDetailsFromForm, hasPetitionDetails, PETITION_DETAIL_FIELDS, type PetitionDetails } from '@/lib/dashboard/petition-details';
import { PetitionDetailFields } from './petition-detail-fields';
import { field, muted, panel, quietButton, solidButton } from './action-menu';

type Entry = { id: string; title: string; when: string; source: string; description?: string; caseId: string; status?: string | null; taskStatus?: string | null };
export type OfficeFields = {
  lawyer?: string;
  canEdit: boolean;
  /** Okunamadıysa null. */
  petitionDetails?: PetitionDetails | null;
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
/** Dosyanın bilgileri; avukatı düzenler, çöp kutusuna taşır veya geri alır. */
export function CaseInfo({ file, refresh }: { file: FileData; refresh: () => void }) {
  const [msg, set] = useState(''),
    [busy, lock] = useState(false),
    [asking, ask] = useState(false),
    // Kaydedilemeyen dava bilgileri; form yenilenince de yazıldığı gibi durur.
    [unsaved, keep] = useState<PetitionDetails | null>(null);
  const removed = file.tags.includes('__lex_trash__');
  async function update(action: string, fields?: FormData) {
    const tags = String(fields?.get('tags') || '').split(',').map((tag) => tag.trim()).filter(Boolean);
    if (tags.length > 8 || tags.some((tag) => tag.length > 30)) return set('En çok 8 etiket yazabilirsiniz; her etiket en çok 30 karakter olabilir.');
    lock(true);
    set('');
    const petitionDetails = fields && file.petitionDetails ? petitionDetailsFromForm(fields) : undefined;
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
          tags,
          petitionDetails,
        }),
      });
      const answer = await r.json();
      if (!r.ok || !answer.ok) {
        set(
          r.status === 409
            ? 'Dosya değişti. Yenileyip tekrar deneyin.'
            : 'İşlem yapılamadı. Alanları ve yetkinizi kontrol edin.',
        );
        return;
      }
      keep(answer.petitionDetailsFailed ? petitionDetails ?? null : null);
      set(action === 'trash' ? 'Dosya çöp kutusuna taşındı. Çöp Kutusu sayfasından geri alabilir veya kalıcı silebilirsiniz.' : answer.petitionDetailsFailed ? 'Dosya kaydedildi ama dava bilgileri kaydedilemedi. Yeniden deneyin.' : 'Değişiklikler kaydedildi.');
      refresh();
    } catch {
      set('Bağlantı hatası. Kaydı kontrol edin.');
    } finally {
      lock(false);
    }
  }
  return (
    <section className={panel + ' grid content-start gap-4 text-sm'}>
      <h2 className="text-base font-semibold">Dosya bilgileri</h2>
      {file.linkedClients.map((c) => (
        <p key={c.id} className="break-words">{[c.fullName, party[c.party || ''], c.phone, c.email].filter(Boolean).join(' · ')}</p>
      ))}
      {!file.canEdit && file.petitionDetails && hasPetitionDetails(file.petitionDetails) && (
        <dl className="grid gap-2">
          {PETITION_DETAIL_FIELDS.filter(({ name }) => file.petitionDetails?.[name]).map(({ name, label }) => (
            <div key={name}>
              <dt className={`text-xs ${muted}`}>{label}</dt>
              <dd className="break-words font-medium">{file.petitionDetails?.[name]}</dd>
            </div>
          ))}
        </dl>
      )}
      {!file.canEdit && <p>Bu dosyanın bilgilerini yalnız sorumlu avukatı değiştirebilir.</p>}
      {file.canEdit &&
        (removed ? (
          <button type="button" className={quietButton} disabled={busy} onClick={() => update('restore')}>
            Geri yükle
          </button>
        ) : (
          <form
            key={file.updatedAt}
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void update('edit', new FormData(e.currentTarget));
            }}
          >
            <label>
              Dosya adı
              <input className={field + ' mt-1 block w-full'} name="title" required minLength={3} maxLength={180} defaultValue={file.title} />
            </label>
            <label>
              Dosya numarası
              <input className={field + ' mt-1 block w-full'} name="fileNo" maxLength={64} defaultValue={file.fileNo || ''} />
            </label>
            <label>
              Etiketler (virgülle ayırın)
              <input className={field + ' mt-1 block w-full'} name="tags" defaultValue={file.tags.join(', ')} />
            </label>
            {file.petitionDetails && <PetitionDetailFields values={unsaved ?? file.petitionDetails} open />}
            <div className="flex flex-wrap justify-between gap-2">
              <button type="submit" className={solidButton} disabled={busy}>Değişiklikleri kaydet</button>
              <button type="button" className={quietButton + ' !text-[var(--error)]'} disabled={busy} onClick={() => ask(true)}>Dosyayı sil</button>
            </div>
          </form>
        ))}
      <span role="status">{msg}</span>
      {asking && (
        <ConfirmDialog title="Dosya çöp kutusuna taşınsın mı?" action="Çöp kutusuna taşı" cancel={() => ask(false)} confirm={() => { ask(false); void update('trash'); }}>
          <p className="break-words font-medium">{file.title}</p>
          <p>Siz kalıcı silene kadar belgeleri ve bağlı işlemleriyle çöp kutusunda durur, geri alabilirsiniz.</p>
        </ConfirmDialog>
      )}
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

export function useAgenda(id: string) {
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
