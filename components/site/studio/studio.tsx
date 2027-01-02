'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import type { Route } from 'next';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, Check, ChevronRight, ExternalLink, Eye, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { checkDraft } from '@/lib/site/ad-check';
import { draftContent, draftProblems, freeDraft, proOnly, shows, unpublished, type SiteDraft, type SiteField } from '@/lib/site/draft';
import { cn } from '@/lib/utils';
import { DesignStep } from './design-step';
import { scenePlace } from '@/components/site/premium';
import { DetailsStep } from './details-step';
import { DeviceToggle, FullPreview, PageChoice, PREVIEW, SitePreview, type Device, type FullPost, type Spot } from './preview';
import { ReviewStep } from './review-step';
import { postsIn, shownPosts } from '@/lib/site/post';
import { withTeam } from '@/lib/site/team';
import { extraKey } from '@/lib/site/extras';
import { LANGS, sitePage, type Lang } from '@/lib/site/words';
import { postCount, PostsPart, TeamPart } from './linked-parts';
import { GROUP_NAMES, partOf, PARTS, partState, PLACE_PART, PRO_PARTS, type Part } from './sections';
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

export function SiteStudio() {
  const { status, account, state, saveState, change: store, flush, act, refresh, reload } = useSiteDraft();
  const params = useSearchParams();
  const wanted = params?.get('adim');
  /** Bölüm seçilmemişse içerik listesi durur. */
  const part: Part | null = PARTS.find(({ id }) => id === params?.get('bolum'))?.id ?? null;
  const [extra, setExtra] = useState<string | null>(null);
  const [path, setPath] = useState('/');
  const step: Step = STEPS.find(({ id }) => id === wanted)?.id ?? 'bilgiler';
  const [device, setDevice] = useState<Device>('pc');
  // Telefonda hazırlayan, sitesini de telefon boyunda görür.
  useEffect(() => { if (window.innerWidth < 768) setDevice('telefon'); }, []);
  const [full, setFull] = useState(false);
  const [wantedLang, setLang] = useState<Lang>('tr');
  const top = useRef<HTMLDivElement>(null);
  const work = useRef<HTMLDivElement>(null);
  // Çalışma alanı pencerenin altına kadar uzar; böylece sayfa kaymadan ilerleme düğmesi görünür.
  const ready = Boolean(state);
  useEffect(() => {
    const box = work.current;
    if (!box) return;
    const fit = () => box.style.setProperty('--room', `${Math.max(440, innerHeight - Math.round(box.getBoundingClientRect().top + scrollY) - 20)}px`);
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(box.parentElement!);
    window.addEventListener('resize', fit);
    return () => { watch.disconnect(); window.removeEventListener('resize', fit); };
  }, [ready]);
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
      box?.scrollTo(0, 0);
      if (box && box.getBoundingClientRect().top < 0) box.scrollIntoView({ block: 'start' });
      box?.focus({ preventScroll: true });
    }
  }, [step, part]);

  const draft = state?.draft;
  // Geri al: art arda yazılan harfler tek adım sayılır.
  const past = useRef<{ list: SiteDraft[]; at: number }>({ list: [], at: 0 });
  const change = useCallback((patch: Partial<SiteDraft>) => {
    const { list, at } = past.current;
    const now = Date.now();
    past.current = { list: draft && Object.keys(patch).length && now - at > 1000 ? [...list.slice(-29), draft] : list, at: now };
    store(patch);
  }, [draft, store]);
  const undo = () => {
    const last = past.current.list.at(-1);
    if (!last) return;
    past.current = { list: past.current.list.slice(0, -1), at: 0 };
    store(last);
  };
  const profilePhoto = account?.avatarVersion ? `/api/profile/avatar?v=${account.avatarVersion}` : null;
  const { rows, load: loadPosts } = useSitePosts(state?.remote ? (account?.id ?? null) : null);
  useEffect(() => void loadPosts(), [loadPosts]);
  const readPost = useCallback(async (slug: string): Promise<FullPost> => {
    const row = rows?.find((item) => item.slug === slug);
    const response = row && await fetch(`/api/site/posts?owner=${account?.id}&id=${row.id}`, { cache: 'no-store' });
    if (!response?.ok) throw new Error('post');
    const found = (await response.json()) as { post: { draft: FullPost['post']; live: FullPost['post'] | null }; body: FullPost['body'] };
    return { post: found.post.live ?? found.post.draft, body: found.body };
  }, [rows, account?.id]);
  const posts = useMemo(() => shownPosts(rows ?? [], postImage('')), [rows]);
  const { data: team } = useTeam(state?.remote && draft?.kind === 'buro' ? (account?.id ?? null) : null);
  const lang = draft?.en.on ? wantedLang : 'tr';
  const content = useMemo(
    () => draft && withTeam({ ...draftContent(draft, profilePhoto, undefined, lang), newsletter: draft.newsletter, posts: postsIn(posts, lang, draft.areas) }, team?.people ?? [], team?.ownerCard ?? false),
    [draft, profilePhoto, posts, lang, team],
  );
  const trContent = useMemo(() => (lang === 'tr' ? content : draft && { ...draftContent(draft, profilePhoto), posts: postsIn(posts, 'tr', draft.areas) }), [lang, content, draft, profilePhoto, posts]);
  // Yandaki görünüm, düzenlenen bölümün durduğu sayfaya ve yere gelir.
  const hasPosts = Boolean(content?.posts.length);
  const editing = draft?.extras.find(({ id }) => id === extra);
  useEffect(() => {
    if (step !== 'bilgiler') return setPath('/');
    setPath(part === 'yayinlar' && hasPosts ? sitePage('posts', lang) : part === 'kariyer' ? sitePage('career', lang) : part === 'sayfalar' && editing?.kind === 'sayfa' ? sitePage('page', lang, editing.slug || editing.id) : '/');
  }, [step, part, lang, hasPosts, editing?.kind, editing?.slug, editing?.id]);
  const target = step !== 'bilgiler' ? 'top' : !part ? null : part === 'sayfalar' ? editing && extraKey(editing.id) : ({ iletisim: 'contact', hakkimda: 'about', alanlar: 'areas', ekip: 'team', kimlik: 'top', fotograf: 'top', menu: 'top' } as Partial<Record<Part, string>>)[part];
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
  const parts = PARTS.filter(({ id }) => id !== 'ekip' || draft.kind === 'buro');
  const order = parts.findIndex(({ id }) => id === part);
  const nameOf = (id: Part) => (id === 'hakkimda' && draft.kind === 'buro' ? 'Hakkımızda' : PARTS.find((item) => item.id === id)!.label);
  const people = [...(team?.ownerCard ? [draft.name] : []), ...(team?.people ?? []).map(({ card }) => card.name)];
  const note = (id: Part): { text: string; bad?: boolean } => {
    if (id === 'yayinlar') return { text: rows ? postCount(rows) || 'Boş' : '' };
    if (id === 'ekip') return { text: people.length ? `${people.length} kişi` : 'Boş' };
    const mark = partState(id, draft, problems);
    return mark === 'eksik' ? { text: 'Eksik var', bad: true } : { text: mark === 'dolu' ? (id === 'bulten' || id === 'ingilizce' ? 'Açık' : id === 'menu' ? 'Değiştirildi' : 'Dolu') : id === 'bulten' || id === 'ingilizce' ? 'Kapalı' : id === 'menu' ? 'Hazır sıra' : 'Boş' };
  };
  /** Görünümde basılan yer: o bölümün alanları solda açılır. */
  const spot = (at: Element): Spot | null => {
    const open = (node: Element | null | undefined, to: Part, field?: string, own?: string) => node ? { node, label: `${own ? draft.extras.find(({ id }) => id === own)?.title || nameOf(to) : nameOf(to)}: düzenle`, go: () => { if (own) setExtra(own); go('bilgiler', to, field); } } : null;
    const root = at.closest('.ls');
    if (path !== '/' && path !== sitePage('home', lang)) {
      const own = content.extras.find(({ kind, slug }) => kind === 'sayfa' && sitePage('page', lang, slug) === path);
      return open(root, own ? 'sayfalar' : path === sitePage('career', lang) ? 'kariyer' : path === sitePage('contact', lang) ? 'iletisim' : 'yayinlar', undefined, own?.id);
    }
    if (at.closest('.ls-newsletter')) return open(at.closest('.ls-newsletter'), 'bulten');
    const box = at.closest(`[id^="${PREVIEW}"]`);
    const key = box?.id.slice(PREVIEW.length) ?? '';
    if (key.startsWith('x-')) return open(box, 'sayfalar', undefined, key.slice(2));
    if (key !== 'top' && PLACE_PART[key]) return open(box, PLACE_PART[key]);
    return at.closest('img') ? open(at.closest('.ls-hero'), 'fotograf') : open(at.closest('.ls-hero'), 'kimlik');
  };
  const seen = (asVisitor: boolean) =>
    asVisitor && free ? { content: free.content, design: free.draft.design, palette: free.draft.palette } : { content: pro ? { ...content, made: false } : content, design: draft.design, palette: draft.palette };
  const langs = (asVisitor: boolean) => draft.en.on && !(asVisitor && free) && (
    <div role="group" aria-label="Görünümün dili" className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1">
      {LANGS.map((code) => (
        <button key={code} type="button" aria-pressed={lang === code} onClick={() => setLang(code)}
          className={cn('min-h-10 rounded-lg px-3 text-sm font-medium', lang === code ? 'bg-[var(--primary)] text-[var(--on-primary,#fff)]' : 'text-[var(--text)]')}>
          {code === 'tr' ? 'Türkçe' : 'İngilizce'}
        </button>
      ))}
    </div>
  );
  const visitor = step === 'onizleme';
  const shown = seen(visitor);
  const preview = (
    <section aria-label="Canlı görünüm" className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] max-lg:hidden lg:h-[var(--room)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] p-2">
        <h2 className="px-2 text-sm font-semibold">{visitor ? 'Ziyaretçinin göreceği' : 'Siteniz'}{!visitor && <span className="ml-2 font-normal text-[var(--secondary)] max-xl:hidden">Değiştirmek istediğiniz yere basın</span>}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <PageChoice content={shown.content} path={path} onChange={setPath} />
          {langs(visitor)}
          <DeviceToggle small device={device} onChange={setDevice} />
        </div>
      </div>
      <SitePreview {...shown} readPost={readPost} device={device} path={path} target={target} onGo={(href) => setPath(href.split('#')[0])} spot={visitor ? undefined : spot} className="min-h-0 flex-1 rounded-none border-0" />
    </section>
  );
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
          <Button variant="outline" size="icon" className="h-11 w-11 shrink-0 disabled:opacity-40" aria-label="Son değişikliği geri al" title="Geri al" disabled={!past.current.list.length} onClick={undo}><Undo2 size={17} aria-hidden /></Button>
          <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => setFull(true)}><Eye size={16} aria-hidden />Tam sayfa gör</Button>
          {/* Telefonda alttaki "Devam" düğmesi aynı yere götürür. */}
          {!visitor && <Button className="max-sm:hidden" onClick={() => leave('onizleme')}>{waiting ? 'Değişikliği yayınla' : 'Yayınla'}</Button>}
        </div>
      </header>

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

      <div ref={work} className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[24rem_minmax(0,1fr)]">
        <div className="min-w-0 lg:flex lg:h-[var(--room)] lg:flex-col lg:overflow-hidden lg:rounded-2xl lg:border lg:border-[var(--border)] lg:bg-[var(--bg,var(--background))]">
          <div ref={top} tabIndex={-1} className="scroll-mt-20 outline-none lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain lg:p-3">
            {step === 'bilgiler' && !part && (
              <nav aria-label="İçerik bölümleri" className="space-y-4">
                {(Object.keys(GROUP_NAMES) as (keyof typeof GROUP_NAMES)[]).map((group) => (
                  <section key={group}>
                    <h2 className="px-1 pb-2 text-sm font-semibold text-[var(--secondary)]">{GROUP_NAMES[group]}</h2>
                    <ul className="divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
                      {parts.filter((item) => item.group === group).map(({ id, icon: Icon }) => {
                        const { text, bad } = note(id);
                        return (
                          <li key={id}>
                            <button type="button" onClick={() => leave('bilgiler', id)} className="flex min-h-12 w-full items-center gap-3 px-4 text-left text-sm hover:bg-[var(--bg,var(--background))] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--primary)]">
                              <Icon size={18} aria-hidden className="shrink-0 text-[var(--secondary)]" />
                              <span className="flex-1 font-medium">{nameOf(id)}{!pro && PRO_PARTS.includes(id) && <span className="ml-2 rounded-full border border-[var(--border)] px-2 text-xs leading-5">Pro</span>}</span>
                              <span className={cn('text-right text-xs', bad ? 'font-semibold text-[var(--error)]' : 'text-[var(--secondary)]')}>{text}</span>
                              <ChevronRight size={16} aria-hidden className="shrink-0 text-[var(--secondary)]" />
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                ))}
              </nav>
            )}
            {step === 'bilgiler' && part && (
              <div className="space-y-3">
                <button type="button" onClick={() => go('bilgiler')} className="inline-flex min-h-10 items-center gap-2 rounded-lg px-1 text-sm font-semibold underline-offset-4 hover:underline"><ArrowLeft size={16} aria-hidden />Bütün bölümler</button>
                {part === 'yayinlar' ? <PostsPart rows={rows} pro={pro} owner={state.remote ? (account?.id ?? null) : null} />
                  : part === 'ekip' ? <TeamPart names={people} pro={pro} />
                  : <DetailsStep part={part} live={state.live} content={trContent ?? content} extra={extra} openExtra={(id) => { setExtra(id); if (id && part !== 'sayfalar') go('bilgiler', 'sayfalar'); }}
                      draft={draft} pro={pro} source={state.source} problems={problems} findings={findings} change={change} owner={state.remote ? (account?.id ?? null) : null} profilePhoto={profilePhoto} scenePlace={scenePlace(draft.design, content)} />}
              </div>
            )}
            {step === 'tasarim' && <DesignStep draft={draft} content={content} change={change} pro={pro} />}
            {visitor && <ReviewStep draft={draft} pro={pro} lost={lost} problems={problems} findings={findings} versions={state.versions} published={state.published} owner={account?.id ?? null} remote={state.remote} site={state.site} act={act} change={change} refresh={refresh} fix={fix} />}
          </div>
          {/* İlerleme düğmeleri her adımda, liste ne kadar uzun olursa olsun görünür. */}
          <div className={cn('z-20 flex items-center justify-between gap-2 border-[var(--border)] bg-[var(--surface)] p-3 max-lg:mt-4 max-lg:rounded-2xl max-lg:border lg:border-t', !visitor && 'max-lg:sticky max-lg:bottom-[calc(4.25rem+env(safe-area-inset-bottom))] max-lg:shadow-lg')}>
            {step === 'bilgiler' ? (part ? <Button variant="ghost" onClick={() => go('bilgiler', parts[order - 1]?.id)}><ArrowLeft size={16} aria-hidden />Geri</Button> : <span className="text-sm text-[var(--secondary)]">{problems.length ? `${problems.length} eksik var` : 'Gerekli bilgiler tamam'}</span>)
              : <Button variant="ghost" onClick={() => leave(visitor ? 'tasarim' : 'bilgiler')}><ArrowLeft size={16} aria-hidden />{visitor ? 'Tasarım' : 'İçerik'}</Button>}
            {step === 'bilgiler' && part && order < parts.length - 1
              ? <Button className="min-w-0" onClick={() => leave('bilgiler', parts[order + 1].id)}><span className="truncate">Sonraki: {nameOf(parts[order + 1].id)}</span><ArrowRight size={16} aria-hidden className="shrink-0" /></Button>
              : !visitor && <Button onClick={() => leave(step === 'tasarim' ? 'onizleme' : 'tasarim')}>{step === 'tasarim' ? 'Devam: Yayın' : 'Devam: Tasarım'}<ArrowRight size={16} aria-hidden /></Button>}
          </div>
        </div>
        {preview}
      </div>

      {full && <FullPreview {...shown} readPost={readPost} title={step === 'onizleme' ? undefined : 'Sitenizin taslağı'} start={path} tools={langs(step === 'onizleme')} close={() => setFull(false)} />}
    </div>
  );
}
