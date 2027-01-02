'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, Check, ExternalLink, Eye } from 'lucide-react';
import { Logo } from '@/components/brand/Logo';
import { Button } from '@/components/ui/button';
import { checkDraft } from '@/lib/site/ad-check';
import { draftContent, draftProblems, freeDraft, proOnly, shows, unpublished, type SiteDraft, type SiteField } from '@/lib/site/draft';
import { cn } from '@/lib/utils';
import { DesignStep } from './design-step';
import { scenePlace } from '@/components/site/premium';
import { DetailsStep } from './details-step';
import { DeviceToggle, FullPreview, PageChoice, SitePreview, type Device } from './preview';
import { ReviewStep } from './review-step';
import { postsIn, shownPosts } from '@/lib/site/post';
import { withTeam } from '@/lib/site/team';
import { extraKey } from '@/lib/site/extras';
import { LANGS, sitePage, type Lang } from '@/lib/site/words';
import { useAssistantStore } from '@/store/assistant-store';
import { partOf, PARTS, partState, type Part } from './sections';
import { SiteTabs } from './tabs';
import { useSiteDraft } from './use-draft';
import { useTeam } from './use-team';
import { postImage, useSitePosts } from './use-post';

const STEPS = [
  { id: 'bilgiler', label: 'İçerik' },
  { id: 'tasarim', label: 'Tasarım' },
  { id: 'onizleme', label: 'Yayın' },
] as const;
type Step = (typeof STEPS)[number]['id'];

const SAVE_TEXT = { idle: '', saving: 'Kaydediliyor…', saved: '', error: '', stale: '' } as const;

/** Dar ekranda seçili bölüm, yana kayan listede görünür yere gelir. */
const reveal = (node: HTMLButtonElement | null) => {
  const list = node?.closest('ul');
  if (node && list && list.scrollWidth > list.clientWidth) list.scrollTo({ left: node.offsetLeft - list.offsetLeft - 12 });
};

export function SiteStudio() {
  const { status, account, state, saveState, change, flush, act, refresh, reload } = useSiteDraft();
  const params = useSearchParams();
  const wanted = params?.get('adim');
  const part: Part = PARTS.find(({ id }) => id === params?.get('bolum'))?.id ?? 'kimlik';
  const [extra, setExtra] = useState<string | null>(null);
  const [path, setPath] = useState('/');
  const askHelp = useAssistantStore((store) => store.setOpen);
  const step: Step = STEPS.find(({ id }) => id === wanted)?.id ?? 'bilgiler';
  const [device, setDevice] = useState<Device>('pc');
  // Telefonda hazırlayan, sitesini de telefon boyunda görür.
  useEffect(() => { if (window.innerWidth < 768) setDevice('telefon'); }, []);
  const [full, setFull] = useState(false);
  const [wantedLang, setLang] = useState<Lang>('tr');
  const top = useRef<HTMLDivElement>(null);
  const focus = useRef<string | null>(null);

  const go = useCallback((next: Step, to?: Part, field?: string) => {
    const url = new URL(location.href);
    url.searchParams.set('adim', next);
    if (next === 'bilgiler' && to) url.searchParams.set('bolum', to);
    else url.searchParams.delete('bolum');
    focus.current = field ?? '';
    window.history.pushState(null, '', url);
  }, []);
  // Yer değişince odak yeni bölüme, "Düzelt" ile gelindiyse ilgili alana geçer.
  useEffect(() => {
    if (focus.current === null) return;
    const field = focus.current;
    focus.current = null;
    const target = field && document.getElementById(field === 'areas' ? 'site-alan-0' : `site-${field}`);
    if (target) {
      target.scrollIntoView({ block: 'center' });
      target.focus({ preventScroll: true });
    } else {
      // Üst şerit ve bölüm listesi yerinde kalıyorsa sayfa yerinden oynatılmaz.
      const box = top.current;
      if (box && box.getBoundingClientRect().top < 0) box.scrollIntoView({ block: 'start' });
      box?.focus({ preventScroll: true });
    }
  }, [step, part]);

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
  const trContent = useMemo(() => (lang === 'tr' ? content : draft && { ...draftContent(draft, profilePhoto), posts: postsIn(posts, 'tr', draft.areas) }), [lang, content, draft, profilePhoto, posts]);
  // Yandaki görünüm, düzenlenen bölümün durduğu sayfaya ve yere gelir.
  const editing = draft?.extras.find(({ id }) => id === extra);
  useEffect(() => {
    if (step !== 'bilgiler') return setPath('/');
    setPath(part === 'kariyer' ? sitePage('career', lang) : part === 'sayfalar' && editing?.kind === 'sayfa' ? sitePage('page', lang, editing.slug || editing.id) : '/');
  }, [step, part, lang, editing?.kind, editing?.slug, editing?.id]);
  const target = step !== 'bilgiler' ? null : part === 'sayfalar' ? editing && extraKey(editing.id) : ({ iletisim: 'contact', hakkimda: 'about', alanlar: 'areas', kimlik: 'top', fotograf: 'top', menu: 'top' } as Partial<Record<Part, string>>)[part];
  // Yayın adımı, yayınlanınca gerçekten görünecek hâli gösterir; diğer adımlarda Pro tasarımlar serbestçe denenir.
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

  const saved = saveState === 'saved' ? (state.remote ? 'Kaydedildi' : 'Bu tarayıcıya kaydedildi') : SAVE_TEXT[saveState];
  const leave = (next: Step, to?: Part) => {
    // İlk adımda hiçbir şey değiştirilmese de taslak kaydedilir; sonraki açılışta kaldığı yerden sürer.
    if (state.fresh) change({});
    go(next, to);
  };
  const { site } = state;
  const condition = site?.blocked != null ? 'Kapatıldı' : site?.online ? (waiting ? 'Yayında, yeni değişiklik var' : 'Yayında') : site?.pending ? 'Onay bekliyor' : 'Taslak';
  const order = PARTS.findIndex(({ id }) => id === part);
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
  const preview = (className: string, visitor = false) => {
    const shown = seen(visitor);
    return (
      <div className="min-w-0 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] p-2">
          <h2 className="px-2 text-sm font-semibold">{visitor ? 'Ziyaretçinin göreceği' : 'Sitenizin görünümü'}</h2>
          <div className="flex flex-wrap items-center gap-2">
            <PageChoice content={shown.content} path={path} onChange={setPath} />
            {langs(visitor)}
            <DeviceToggle small={!visitor} device={device} onChange={setDevice} />
          </div>
        </div>
        <SitePreview {...shown} device={device} path={path} target={target} onGo={(href) => setPath(href.split('#')[0])} className={cn('rounded-none border-0', className)} />
      </div>
    );
  };
  const fix = (field: string) => {
    if (field in { photo: 1, about: 1, areas: 1, career: 1 } && !shows(draft, field as SiteField)) change({ hidden: draft.hidden.filter((item) => item !== field) });
    if (field.startsWith('x-')) setExtra(field.slice(2));
    go('bilgiler', partOf(field), field);
  };

  return (
    <div className="space-y-5">
      <SiteTabs />
      <header className="flex flex-wrap items-center gap-3">
        <nav aria-label="Site hazırlama adımları" className="w-full sm:w-auto">
          <ol className="grid grid-cols-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1 sm:inline-grid">
            {STEPS.map(({ id, label }, index) => (
              <li key={id}>
                <button type="button" aria-current={step === id ? 'step' : undefined} onClick={() => step !== id && leave(id)}
                  className={cn('flex min-h-10 w-full items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold sm:px-5', step === id ? 'bg-[var(--primary)] text-[var(--on-primary,#fff)]' : 'text-[var(--secondary)] hover:text-[var(--text)]')}>
                  <span aria-hidden className="text-xs opacity-80">{index + 1}</span>{label}
                </button>
              </li>
            ))}
          </ol>
        </nav>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="inline-flex items-center gap-2 font-medium"><span aria-hidden className={cn('h-2 w-2 rounded-full', site?.online ? 'bg-[var(--success,#15803d)]' : 'bg-[var(--warning,#b45309)]')} />{condition}</span>
          {site?.online && site.url && <a className="inline-flex min-w-0 items-center gap-1 underline underline-offset-4" href={site.url} target="_blank" rel="noreferrer"><span className="truncate">{site.url.slice(8)}</span><ExternalLink size={14} aria-label="yeni sekmede açılır" className="shrink-0" /></a>}
          <span role="status" className="inline-flex items-center gap-1 text-[var(--secondary)]">{saveState === 'saved' && <Check size={14} aria-hidden />}{saved}</span>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => askHelp(true)}><Logo alt="" iconOnly width={20} height={20} />Soru sor</Button>
          <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => setFull(true)}><Eye size={16} aria-hidden />Tam sayfa gör</Button>
        </div>
      </header>

      {waiting && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--primary)] bg-[var(--surface)] p-4 text-sm">
          <p><strong className="font-semibold">Yayınlanmamış değişikliğiniz var.</strong> Ziyaretçiler sitenizin önceki hâlini görüyor.</p>
          {step !== 'onizleme' && <Button size="sm" onClick={() => leave('onizleme')}>Kontrol et ve yayınla</Button>}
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

      <div ref={top} tabIndex={-1} className="scroll-mt-20 outline-none">
      {step === 'bilgiler' && (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[12.5rem_minmax(0,1fr)] xl:grid-cols-[12.5rem_minmax(0,1fr)_minmax(0,1.05fr)]">
          <nav aria-label="İçerik bölümleri" className="min-w-0 lg:sticky lg:top-24">
            <ul className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] lg:mx-0 lg:flex-col lg:gap-0.5 lg:p-0">
              {PARTS.map(({ id, label, icon: Icon }) => {
                const mark = partState(id, draft, problems);
                const name = id === 'hakkimda' && draft.kind === 'buro' ? 'Hakkımızda' : label;
                return (
                  <li key={id} className="shrink-0">
                    <button type="button" aria-current={part === id ? 'true' : undefined} onClick={() => part !== id && go('bilgiler', id)} ref={part === id ? reveal : undefined}
                      className={cn('relative flex min-h-11 w-full items-center gap-2.5 whitespace-nowrap rounded-xl border px-3 text-left text-sm lg:whitespace-normal', part === id ? 'border-[var(--primary)] bg-[var(--surface)] font-semibold' : 'border-[var(--border)] bg-[var(--surface)] lg:border-transparent lg:bg-transparent lg:hover:bg-[var(--surface)]')}>
                      <Icon size={17} aria-hidden className="shrink-0" />
                      <span className="flex-1">{name}</span>
                      {mark === 'eksik' ? <><span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-[var(--error)]" /><span className="sr-only">, eksik var</span></> : mark === 'dolu' && <><Check size={15} aria-hidden className="shrink-0 text-[var(--secondary)]" /><span className="sr-only">, dolu</span></>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
          <div className="min-w-0 space-y-4">
            <DetailsStep part={part} live={state.live} content={trContent ?? content} extra={extra} openExtra={(id) => { setExtra(id); if (id && part !== 'sayfalar') go('bilgiler', 'sayfalar'); }}
              draft={draft} pro={pro} source={state.source} problems={problems} findings={findings} change={change} owner={state.remote ? (account?.id ?? null) : null} profilePhoto={profilePhoto} scenePlace={scenePlace(draft.design, content)} />
            <div className="flex items-center justify-between gap-2">
              {order > 0 ? <Button variant="ghost" onClick={() => go('bilgiler', PARTS[order - 1].id)}><ArrowLeft size={16} aria-hidden />Geri</Button> : <span />}
              {order < PARTS.length - 1
                ? <Button onClick={() => leave('bilgiler', PARTS[order + 1].id)}>{PARTS[order + 1].label}<ArrowRight size={16} aria-hidden /></Button>
                : <Button onClick={() => leave('tasarim')}>Tasarım seç<ArrowRight size={16} aria-hidden /></Button>}
            </div>
          </div>
          <div className="sticky top-24 hidden min-w-0 xl:block">{preview('h-[calc(100vh-11rem)] min-h-[24rem]')}</div>
        </div>
      )}
      {step === 'tasarim' && <DesignStep draft={draft} content={content} change={change} pro={pro} />}
      {step === 'onizleme' && (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="max-lg:order-2">{preview('h-[75vh] min-h-[26rem] lg:h-[calc(100vh-11rem)]', true)}</div>
          <ReviewStep draft={draft} pro={pro} lost={lost} problems={problems} findings={findings} versions={state.versions} published={state.published} owner={account?.id ?? null} remote={state.remote} site={state.site} act={act} change={change} refresh={refresh} fix={fix} />
        </div>
      )}
      </div>

      {full && <FullPreview {...seen(step === 'onizleme')} title={step === 'onizleme' ? undefined : 'Sitenizin taslağı'} start={path} tools={langs(step === 'onizleme')} close={() => setFull(false)} />}
    </div>
  );
}
