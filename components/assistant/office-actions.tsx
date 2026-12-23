'use client';

import { useMemo, useRef, useState } from 'react';
import type { Route } from 'next';
import { usePathname } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CalendarPlus, ListTodo, NotebookPen } from 'lucide-react';
import { useGuest, WorkspaceLink as Link } from '@/components/guest/context';
import { useFieldErrors } from '@/components/ui/field-errors';
import { EVENT_KINDS, planOfficeAction, type OfficeActionKind } from '@/lib/assistant/office-actions';
import { BUBBLE_SIZES, type AssistantSettings } from '@/lib/assistant/bubble';
import { choice } from '@/lib/browser-preferences';
import { cn } from '@/lib/utils';

type CaseOption = { id: string; title: string; caseCode?: string | null; fileNo?: string | null };

const PAGE_SIZE = 100;
const ACTIONS = [
  { key: 'task', label: 'Görev', icon: ListTodo, submit: 'Görevi ekle' },
  { key: 'event', label: 'Duruşma / etkinlik', icon: CalendarPlus, submit: 'Takvime ekle' },
  { key: 'note', label: 'Dosya notu', icon: NotebookPen, submit: 'Notu ekle' },
] as const;
const LINKS = [
  { href: '/dashboard/cases?openCase=1', label: 'Yeni dosya aç' },
  { href: '/dashboard/clients?openInvite=1', label: 'Müvekkil ekle' },
  { href: '/tools/sure-hesaplayici', label: 'Süre hesapla' },
] as const;

const control =
  'mt-1 block w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2.5 text-base text-[var(--text)] md:text-sm';

interface OfficeActionsProps {
  active: boolean;
  action: OfficeActionKind;
  settings: AssistantSettings;
  onAction: (action: OfficeActionKind) => void;
  onSettings: (settings: AssistantSettings) => void;
  onLeave: () => void;
}

export function OfficeActions({ active, action, settings, onAction, onSettings, onLeave }: OfficeActionsProps) {
  const openCase = usePathname()?.match(/^\/dashboard\/cases\/([^/]+)$/)?.[1];
  // Misafir ve bürosuz üyenin kayıtları sekmede durur; büro hesabınınki sunucuya gider.
  const guest = useGuest();
  const queryClient = useQueryClient();
  const problems = useFieldErrors();
  const [search, setSearch] = useState('');
  // undefined: kullanıcı henüz seçmedi, açık olan dosya önerilir.
  const [picked, setPicked] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ text: string; href: string; label: string } | null>(null);
  const sending = useRef(false);

  const cases = useQuery<CaseOption[]>({
    queryKey: ['assistant', 'case-options', search],
    enabled: active,
    staleTime: guest ? 0 : 60_000,
    retry: false,
    placeholderData: (previous) => previous,
    queryFn: async ({ signal }) => {
      if (guest) return (await guest.list({ quickView: 'active', pageSize: PAGE_SIZE, query: search })).items;
      const params = new URLSearchParams({ itemsOnly: '1', quickView: 'active', pageSize: String(PAGE_SIZE) });
      if (search) params.set('q', search);
      const response = await fetch('/api/dashboard/cases/list?' + params, { cache: 'no-store', signal });
      if (!response.ok) throw new Error('Dosyalar alınamadı.');
      return ((await response.json()) as { items?: CaseOption[] }).items ?? [];
    },
  });
  const options = useMemo(() => cases.data ?? [], [cases.data]);
  // Dosya listesi bir sayfaya sığmıyorsa arama açılır ve açık kalır.
  const [searchable, setSearchable] = useState(false);
  if (!searchable && options.length >= PAGE_SIZE) setSearchable(true);
  // Aramayla listeden çıkan dosya seçili sayılmaz; ekranda görünmeyen dosyaya kayıt eklenmesin.
  const caseId =
    picked === undefined
      ? (options.find((item) => item.id === openCase || item.caseCode === openCase)?.id ?? '')
      : (options.find((item) => item.id === picked)?.id ?? '');
  const current = ACTIONS.find((item) => item.key === action)!;

  function choose(next: OfficeActionKind) {
    problems.check();
    setError('');
    setDone(null);
    onAction(next);
  }

  async function submit(form: HTMLFormElement) {
    if (sending.current) return;
    const plan = planOfficeAction(action, { ...Object.fromEntries(new FormData(form)), caseId }, Boolean(guest));
    setError('');
    setDone(null);
    if (!plan.ok) {
      // Odak ekranda ilk görünen hatalı alana gider.
      const { title, note, when, caseId: file } = plan.problems;
      problems.check(action === 'note' ? { caseId: file, note } : { title, when, caseId: file });
      return;
    }
    problems.check();
    sending.current = true;
    setBusy(true);
    try {
      const response = await (guest?.request ?? fetch)(plan.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(plan.body),
      });
      if (!response.ok || response.redirected) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        setError(payload.error ?? 'Kaydedilemedi. Yeniden deneyin.');
        return;
      }
      form.reset();
      setDone({ text: plan.done, href: plan.link.href, label: plan.link.label });
      // Arkadaki sayfa yeni kaydı hemen göstersin.
      void queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'assistant' });
    } catch {
      setError('Kaydedilemedi. Bağlantınızı kontrol edip yeniden deneyin.');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  const caseField = (
    <div>
      {searchable && (
        <label className="mb-2 block text-sm font-medium">
          Dosya ara
          <input type="search" className={control} value={search} maxLength={120} onChange={(event) => setSearch(event.target.value)} />
        </label>
      )}
      <label className="block text-sm font-medium">
        {action === 'task' ? 'Dosya (isteğe bağlı)' : 'Dosya'}
        <select {...problems.field('caseId')} className={control} value={caseId} onChange={(event) => setPicked(event.target.value)}>
          <option value="">{action === 'task' ? 'Dosyasız, kişisel görev' : cases.isLoading ? 'Dosyalar yükleniyor…' : 'Dosya seçin'}</option>
          {options.map((item) => (
            <option key={item.id} value={item.id}>
              {item.fileNo ? `${item.title} · ${item.fileNo}` : item.title}
            </option>
          ))}
        </select>
      </label>
      {problems.message('caseId')}
      {cases.isError && (
        <p role="alert" className="mt-1 text-sm">
          Dosyalar alınamadı.{' '}
          <button type="button" className="underline" onClick={() => void cases.refetch()}>Tekrar dene</button>
        </p>
      )}
      {cases.isSuccess && !options.length && (
        <p className="mt-1 text-sm text-[var(--secondary)]">{search ? 'Aramaya uyan açık dosya yok.' : 'Açık dosyanız yok.'}</p>
      )}
    </div>
  );

  return (
    <div className="grid content-start gap-4 p-4 text-[var(--text)]">
      <div role="group" aria-label="Eklenecek kayıt" className="grid grid-cols-3 gap-2">
        {ACTIONS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            disabled={busy}
            aria-pressed={action === key}
            onClick={() => choose(key)}
            className={cn(
              'flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-center text-xs font-medium leading-tight',
              action === key
                ? 'border-[var(--ink-accent,#1a4447)] bg-[var(--ink-accent,#1a4447)] text-white'
                : 'border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--bg)]',
            )}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      <form
        key={action}
        noValidate
        aria-label={current.submit}
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(event.currentTarget);
        }}
      >
        {action === 'note' ? (
          <>
            {caseField}
            <div>
              <label className="block text-sm font-medium">
                Not
                <textarea {...problems.field('note')} name="note" rows={4} maxLength={4000} className={control} />
              </label>
              {problems.message('note')}
              <p className="mt-1 text-xs text-[var(--secondary)]">{guest ? 'Not yalnız sizin çalışma alanınızda görünür.' : 'Not büro içinde kalır, müvekkile gösterilmez.'}</p>
            </div>
          </>
        ) : (
          <>
            {action === 'event' && (
              <label className="block text-sm font-medium">
                Tür
                <select name="eventKind" defaultValue="hearing" className={control}>
                  {EVENT_KINDS.map((item) => (
                    <option key={item.value} value={item.value}>{item.label}</option>
                  ))}
                </select>
              </label>
            )}
            <div>
              <label className="block text-sm font-medium">
                {action === 'task' ? 'Ne yapılacak?' : 'Başlık'}
                <input {...problems.field('title')} name="title" maxLength={180} autoComplete="off" className={control} />
              </label>
              {problems.message('title')}
            </div>
            <div className={cn('grid gap-3', action === 'task' && 'sm:grid-cols-2')}>
              <div className="min-w-0">
                <label className="block text-sm font-medium">
                  {action === 'task' ? 'Son tarih (isteğe bağlı)' : 'Tarih ve saat'}
                  <input {...problems.field('when')} name="when" type="datetime-local" className={control} />
                </label>
                {problems.message('when')}
              </div>
              {action === 'task' && (
                <label className="block min-w-0 text-sm font-medium">
                  Öncelik
                  <select name="priority" defaultValue="normal" className={control}>
                    <option value="low">Düşük</option>
                    <option value="normal">Normal</option>
                    <option value="high">Acil</option>
                  </select>
                </label>
              )}
            </div>
            {caseField}
          </>
        )}
        <button
          type="submit"
          // disabled odağı düşürür, sonraki Esc paneli kapatmaz; çift kaydı submit içindeki kilit önler.
          aria-disabled={busy}
          className="min-h-11 rounded-xl bg-[var(--ink-accent,#1a4447)] px-4 text-sm font-semibold text-white aria-disabled:opacity-60"
        >
          {busy ? 'Kaydediliyor…' : current.submit}
        </button>
        <div role="status" className="text-sm empty:hidden">
          {done && (
            <p className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--bg)] px-3 py-2">
              <span>{done.text}</span>
              <Link href={done.href as Route} onClick={onLeave} className="font-medium underline">{done.label}</Link>
            </p>
          )}
        </div>
        {error && <p role="alert" className="field-error text-sm font-medium">{error}</p>}
        {guest && <p className="text-xs text-[var(--secondary)]">Kayıtlar bu sekmede tutulur, sekme kapanınca silinir.</p>}
      </form>

      <nav aria-label="Diğer büro işlemleri" className="grid border-t border-[var(--border)] pt-2">
        {LINKS.map((item) => (
          <Link
            key={item.href}
            href={item.href as Route}
            onClick={onLeave}
            className="flex min-h-11 items-center justify-between rounded-xl px-2 text-sm font-medium hover:bg-[var(--bg)]"
          >
            {item.label}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        ))}
      </nav>

      <details className="border-t border-[var(--border)] pt-3 text-sm">
        <summary className="cursor-pointer px-2 py-1 font-medium">Ahtapot ayarları</summary>
        <div className="grid gap-3 px-2 pt-3">
          <label className="block font-medium">
            Boyut
            <select
              className={control}
              value={settings.size}
              onChange={(event) => onSettings({ ...settings, size: event.target.value as keyof typeof BUBBLE_SIZES })}
            >
              <option value="small">Küçük</option>
              <option value="medium">Orta</option>
              <option value="large">Büyük</option>
            </select>
          </label>
          <label className="flex min-h-9 items-center gap-3">
            <input type="checkbox" checked={settings.motion} onChange={(event) => onSettings({ ...settings, motion: event.target.checked })} />
            Hareketli simge
          </label>
          {!guest && (
            <label className="flex min-h-9 items-center gap-3">
              <input type="checkbox" checked={settings.alerts} onChange={(event) => onSettings({ ...settings, alerts: event.target.checked })} />
              Gün sonu ve duruşma günü hava uyarıları
            </label>
          )}
          <p className="text-xs text-[var(--secondary)]">
            {choice() ? 'Bu tarayıcıda hatırlanır.' : 'Çerez tercihlerinde işlevsel kayıtlar kapalı olduğu için sayfa yenilenince sıfırlanır.'}
          </p>
        </div>
      </details>
    </div>
  );
}
