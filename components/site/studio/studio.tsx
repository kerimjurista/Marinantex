'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { useSearchParams } from 'next/navigation';
import { Maximize2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { checkDraft } from '@/lib/site/ad-check';
import { draftContent, draftProblems, freeDraft, proOnly, shows, unpublished, type SiteDraft, type SiteField } from '@/lib/site/draft';
import { cn } from '@/lib/utils';
import { DesignStep } from './design-step';
import { scenePlace } from '@/components/site/premium';
import { DetailsStep } from './details-step';
import { DeviceToggle, FullPreview, SitePreview, type Device } from './preview';
import { ReviewStep } from './review-step';
import { postsIn, shownPosts } from '@/lib/site/post';
import { withTeam } from '@/lib/site/team';
import { LANGS, type Lang } from '@/lib/site/words';
import { SiteTabs } from './tabs';
import { useSiteDraft } from './use-draft';
import { useTeam } from './use-team';
import { postImage, useSitePosts } from './use-post';

const STEPS = [
  { id: 'bilgiler', label: 'Bilgiler', next: 'Tasarım seç' },
  { id: 'tasarim', label: 'Tasarım', next: 'Önizle' },
  { id: 'onizleme', label: 'Önizleme', next: '' },
] as const;
type Step = (typeof STEPS)[number]['id'];

const SAVE_TEXT = { idle: '', saving: 'Kaydediliyor…', saved: '', error: '', stale: '' } as const;

export function SiteStudio() {
  const { status, account, state, saveState, change, flush, act, refresh, reload } = useSiteDraft();
  const wanted = useSearchParams()?.get('adim');
  const step: Step = STEPS.find(({ id }) => id === wanted)?.id ?? 'bilgiler';
  const [device, setDevice] = useState<Device>('pc');
  const [full, setFull] = useState(false);
  const [wantedLang, setLang] = useState<Lang>('tr');
  const top = useRef<HTMLParagraphElement>(null);
  const focus = useRef<string | null>(null);

  const go = useCallback((next: Step, field?: string) => {
    const url = new URL(location.href);
    url.searchParams.set('adim', next);
    focus.current = field ?? '';
    window.history.pushState(null, '', url);
  }, []);
  // Adım değişince odak yeni adıma, "Düzelt" ile gelindiyse ilgili alana geçer.
  useEffect(() => {
    if (focus.current === null) return;
    const field = focus.current;
    focus.current = null;
    const target = field && document.getElementById(field === 'areas' ? 'site-alan-0' : `site-${field}`);
    if (target) {
      target.scrollIntoView({ block: 'center' });
      target.focus({ preventScroll: true });
    } else {
      window.scrollTo(0, 0);
      top.current?.focus({ preventScroll: true });
    }
  }, [step]);

  const draft = state?.draft;
  const profilePhoto = account?.avatarVersion ? `/api/profile/avatar?v=${account.avatarVersion}` : null;
  const { rows, load: loadPosts } = useSitePosts(state?.remote ? (account?.id ?? null) : null);
  useEffect(() => void loadPosts(), [loadPosts]);
  const posts = useMemo(() => shownPosts(rows ?? [], postImage('')), [rows]);
  const { data: team } = useTeam(state?.remote && draft?.kind === 'buro' ? (account?.id ?? null) : null);
  const lang = draft?.en.on ? wantedLang : 'tr';
  const content = useMemo(
    () => draft && withTeam({ ...draftContent(draft, profilePhoto, undefined, lang), newsletter: draft.newsletter, posts: postsIn(posts, lang, draft.areas) }, team?.people ?? [], team?.ownerCard ?? false),
    [draft, profilePhoto, posts, lang, team],
  );
  // Önizleme adımı, yayınlanınca gerçekten görünecek hâli gösterir; diğer adımlarda Pro tasarımlar serbestçe denenir.
  const pro = Boolean(state?.site?.pro);
  const free = useMemo(() => draft && !pro && { draft: freeDraft(draft), content: draftContent(freeDraft(draft), profilePhoto) }, [draft, pro, profilePhoto]);
  const lost = useMemo(() => (draft && !pro ? proOnly(draft, { posts: posts.length, team: (team?.people.length ?? 0) + Number(Boolean(team?.ownerCard)) }) : []), [draft, pro, posts, team]);
  const problems = useMemo(() => (draft ? draftProblems(draft) : []), [draft]);
  const waiting = useMemo(() => Boolean(state?.site?.online && state.live && unpublished(state.draft, state.live)), [state]);
  const findings = useMemo(() => (draft ? checkDraft(draft) : []), [draft]);

  if (status === 'blocked')
    return <p className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">Web sitesini avukat kendi hesabından hazırlar. Asistan hesabında bu ekran açılmaz. Büronuzun sitesindeki kendi kartınızı <Link className="font-semibold underline" href={'/dashboard/site/ekip' as Route}>Ekip bölümünden</Link> yazabilirsiniz.</p>;
  if (status === 'error')
    return (
      <section className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <p role="alert">Siteniz alınamadı. Bağlantınızı kontrol edin.</p>
        <Button variant="outline" size="sm" onClick={() => location.reload()}>Yeniden dene</Button>
      </section>
    );
  if (!state || !draft || !content) return <div role="status" aria-label="Web siteniz yükleniyor" className="h-80 animate-pulse rounded-2xl bg-[var(--border)]" />;

  const at = STEPS.findIndex(({ id }) => id === step);
  const saved = saveState === 'saved' ? (state.remote ? 'Taslak hesabınıza kaydedildi.' : 'Taslak bu tarayıcıya kaydedildi.') : SAVE_TEXT[saveState];
  const next = () => {
    // İlk adımda hiçbir şey değiştirilmese de taslak kaydedilir; sonraki açılışta kaldığı yerden sürer.
    if (state.fresh) change({});
    go(STEPS[at + 1].id);
  };
  const seen = (visitor: boolean) =>
    visitor && free ? { content: free.content, design: free.draft.design, palette: free.draft.palette } : { content: pro ? { ...content, made: false } : content, design: draft.design, palette: draft.palette };
  const langs = (visitor: boolean) => draft.en.on && !(visitor && free) && (
    <div role="group" aria-label="Görünümün dili" className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1">
      {LANGS.map((code) => (
        <button key={code} type="button" aria-pressed={lang === code} onClick={() => setLang(code)}
          className={cn('min-h-10 rounded-lg px-3 text-sm font-medium', lang === code ? 'bg-[var(--primary)] text-[var(--on-primary,#fff)]' : 'text-[var(--text)]')}>
          {code === 'tr' ? 'Türkçe' : 'İngilizce'}
        </button>
      ))}
    </div>
  );
  const preview = (className: string, visitor = false) => (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Sitenizin görünümü</h2>
        <div className="flex flex-wrap gap-2">
          {langs(visitor)}
          <DeviceToggle device={device} onChange={setDevice} />
          {visitor && <Button variant="outline" onClick={() => setFull(true)}><Maximize2 size={16} aria-hidden />Tam sayfa gör</Button>}
        </div>
      </div>
      <SitePreview {...seen(visitor)} device={device} className={className} />
    </div>
  );
  const nextButton = (className: string) => (
    <div className={cn('pointer-events-none sticky bottom-20 z-10 flex md:bottom-4', className)}>
      <Button size="lg" className="pointer-events-auto" onClick={next}>{STEPS[at].next}</Button>
    </div>
  );
  const fix = (field: string) => {
    if (field in { photo: 1, about: 1, areas: 1, career: 1 } && !shows(draft, field as SiteField)) change({ hidden: draft.hidden.filter((item) => item !== field) });
    go('bilgiler', field);
  };

  return (
    <div className="space-y-5">
      <SiteTabs />
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <p ref={top} tabIndex={-1} className="max-w-2xl text-sm text-[var(--secondary)] outline-none">Bilgileriniz profilinizden gelir. Kontrol edin, tasarım seçin, sonucu görün.</p>
        <p role="status" className="min-h-5 text-sm text-[var(--secondary)]">{saved}</p>
      </header>

      <nav aria-label="Site hazırlama adımları">
        <ol className="grid grid-cols-3 gap-2">
          {STEPS.map(({ id, label }, index) => (
            <li key={id}>
              <button type="button" aria-current={step === id ? 'step' : undefined} onClick={() => step !== id && go(id)}
                className={cn('flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border px-2 text-sm font-semibold sm:justify-start sm:px-4', step === id ? 'border-[var(--primary)] bg-[var(--primary)] text-[var(--on-primary,#fff)]' : 'border-[var(--border)] bg-[var(--surface)]')}>
                <span aria-hidden className="hidden sm:inline">{index + 1}.</span>{label}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      {waiting && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--primary)] bg-[var(--surface)] p-4 text-sm">
          <p><strong className="font-semibold">Yayınlanmamış değişikliğiniz var.</strong> Ziyaretçiler sitenizin önceki hâlini görüyor.</p>
          {step !== 'onizleme' && <Button size="sm" onClick={() => go('onizleme')}>Önizle ve yayınla</Button>}
        </div>
      )}
      {saveState === 'error' && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--error)] bg-[var(--surface)] p-4 text-sm">
          <p>Son değişiklik kaydedilemedi. Bağlantınızı kontrol edin.</p>
          <Button size="sm" variant="outline" onClick={() => void flush()}>Yeniden kaydet</Button>
        </div>
      )}
      {saveState === 'stale' && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--error)] bg-[var(--surface)] p-4 text-sm">
          <p>Bu taslak başka bir sekmede veya cihazda değişti. Buradaki yeni değişiklikler kaydedilmiyor.</p>
          <Button size="sm" onClick={reload}>Son hâlini aç</Button>
        </div>
      )}
      {state.earlier && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">
          <p>Üye olmadan önce bu tarayıcıda bir site hazırlamışsınız.</p>
          <Button size="sm" variant="outline" onClick={() => change(state.earlier as SiteDraft)}>Onunla devam et</Button>
        </div>
      )}

      {step === 'bilgiler' && (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-2">
          <div className="min-w-0 space-y-4">
          <DetailsStep draft={draft} pro={pro} source={state.source} problems={problems} findings={findings} change={change} owner={state.remote ? (account?.id ?? null) : null} profilePhoto={profilePhoto} scenePlace={scenePlace(draft.design, content)} />
          {nextButton('justify-end')}
          </div>
          <div className="sticky top-24 hidden xl:block">{preview('h-[calc(100vh-13rem)] min-h-[24rem]')}</div>
        </div>
      )}
      {step === 'tasarim' && <DesignStep draft={draft} content={content} change={change} pro={pro} />}
      {step === 'onizleme' && (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
          {preview('h-[75vh] min-h-[26rem] xl:h-[calc(100vh-13rem)]', true)}
          <ReviewStep draft={draft} pro={pro} lost={lost} problems={problems} findings={findings} versions={state.versions} published={state.published} owner={account?.id ?? null} remote={state.remote} site={state.site} act={act} change={change} refresh={refresh} fix={fix} />
        </div>
      )}

      {full && <FullPreview {...seen(true)} tools={langs(true)} close={() => setFull(false)} />}
      {step === 'tasarim' && nextButton('justify-end md:pr-28')}
    </div>
  );
}
