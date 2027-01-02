'use client';

import { memo, useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { Monitor, Pencil, Smartphone, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useReturnFocus } from '@/components/ui/workspace-dialog';
import { ContactPage } from '@/components/site/contact-page';
import { CareerPage, OwnPage } from '@/components/site/extra-pages';
import { PostPage, PostsPage, postPath, type Look } from '@/components/site/posts-page';
import { SiteView } from '@/components/site/site-view';
import { hasCareer, newestFirst, partName, type SiteContent } from '@/lib/site/content';
import { siteStyle } from '@/lib/site/designs';
import { readQuery, type PostDraft } from '@/lib/site/post';
import type { Body } from '@/lib/site/post-body';
import { findPage, sitePage, words } from '@/lib/site/words';
import { cn } from '@/lib/utils';
import { postImage } from './use-post';

export type Device = 'pc' | 'telefon';
const WIDTH: Record<Device, number> = { pc: 1280, telefon: 390 };

export function DeviceToggle({ device, onChange, small = false }: { device: Device; onChange: (device: Device) => void; /** Yalnız simgeler. */ small?: boolean }) {
  return (
    <div role="group" aria-label="Görünüm genişliği" className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1">
      {([['pc', 'Bilgisayar', Monitor], ['telefon', 'Telefon', Smartphone]] as const).map(([id, label, Icon]) => (
        <button key={id} type="button" aria-pressed={device === id} title={small ? label : undefined} onClick={() => onChange(id)}
          className={cn('relative inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium', device === id ? 'bg-[var(--primary)] text-[var(--on-primary,#fff)]' : 'text-[var(--text)]')}>
          <Icon size={16} aria-hidden /><span className={small ? 'sr-only' : undefined}>{label}</span>
        </button>
      ))}
    </div>
  );
}

/** Görünümde düzenlenebilen yer: çerçevesi, adı ve basılınca yapılacak iş. */
export type Spot = { node: Element; label: string; go: () => void };
/** İçindeki siteyi gerçek genişliğinde çizer, sonra bulunduğu yere sığacak kadar küçültür. Bağlantılar başka sayfaya götürmez. */
export function PreviewFrame({ device, page: shown, label = 'Sitenizin görünümü', className, target, onGo, spot, children }: {
  device: Device;
  /** Değişince görünüm başa döner. */
  page: string;
  label?: string;
  className?: string;
  /** Görünüm bu bölüme kayar. */
  target?: string | null;
  /** Sitenin başka sayfasına giden bağlantıya basıldı. */
  onGo?: (path: string) => void;
  /** İmlecin altındaki düzenlenebilir yer. Aynı bölümler yandaki listede de olduğu için klavyeyle de düzenlenir. */
  spot?: (at: Element) => Spot | null;
  children: ReactNode;
}) {
  const pane = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ room: 0, tall: 0 });
  useEffect(() => {
    // Sayfa kapanırken gelen son ölçüm, kaldırılmış kutuya bakmasın.
    const outer = pane.current!;
    const inner = page.current!;
    const watch = new ResizeObserver(() => setSize({ room: outer.clientWidth, tall: inner.offsetHeight }));
    watch.observe(outer);
    watch.observe(inner);
    return () => watch.disconnect();
  }, []);
  // Yeni tarayıcılarda scrollTo bir söz döndürür; etki onu temizlik işlevi sanmasın.
  useEffect(() => {
    pane.current?.scrollTo(0, 0);
  }, [shown, device]);
  const [hot, setHot] = useState<{ node: Element; label: string; top: number; left: number; width: number; height: number } | null>(null);
  useEffect(() => setHot(null), [shown, device, size]);
  const drawn = size.room > 0;
  useEffect(() => {
    if (!target || !drawn) return;
    // Küçültme oranı uygulandıktan sonra ölçülür.
    const frame = requestAnimationFrame(() => {
      const part = page.current?.querySelector('#' + CSS.escape(target));
      const outer = pane.current;
      if (outer) outer.scrollTo({ top: part ? outer.scrollTop + part.getBoundingClientRect().top - outer.getBoundingClientRect().top : 0 });
    });
    return () => cancelAnimationFrame(frame);
  }, [target, drawn, shown, device]);

  // Pencere düzenlenen alandan genişse site de genişler, boş kenar kalmaz.
  const width = device === 'pc' ? Math.max(WIDTH.pc, size.room) : WIDTH.telefon;
  const scale = size.room ? Math.min(1, size.room / width) : 1;
  function follow(event: MouseEvent) {
    const link = (event.target as Element).closest('a');
    if (!link) return spot?.(event.target as Element)?.go();
    event.preventDefault();
    const href = link.getAttribute('href') ?? '';
    link.closest('details')?.removeAttribute('open');
    if (href.startsWith('/')) onGo?.(href);
    if (!href.startsWith('#')) return;
    const target = page.current?.querySelector('#' + CSS.escape(href.slice(1)));
    if (target) pane.current!.scrollBy({ top: target.getBoundingClientRect().top - pane.current!.getBoundingClientRect().top });
  }
  function point(event: MouseEvent) {
    const at = event.target as Element;
    const found = at.closest('a') ? null : spot?.(at);
    if (found?.node === hot?.node) return;
    if (!found) return setHot(null);
    const box = found.node.getBoundingClientRect();
    const base = page.current!.getBoundingClientRect();
    setHot({ node: found.node, label: found.label, top: box.top - base.top, left: box.left - base.left, width: box.width, height: box.height });
  }
  return (
    <div ref={pane} role="region" aria-label={label} tabIndex={0}
      className={cn('overflow-y-auto overflow-x-hidden overscroll-contain rounded-xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--text)_10%,var(--surface))]', className)}>
      <div onMouseOver={spot && point} onMouseLeave={spot && (() => setHot(null))} className={cn('relative mx-auto overflow-clip', hot && 'cursor-pointer')} style={{ width: width * scale, height: size.tall * scale || undefined, visibility: size.room ? 'visible' : 'hidden' }}>
        <div ref={page} onClickCapture={follow} onSubmitCapture={(event) => event.preventDefault()} className="absolute left-0 top-0 origin-top-left" style={{ width, transform: `scale(${scale})` }}>
          {children}
        </div>
        {hot && (
          <div aria-hidden className="pointer-events-none absolute z-50 border-2 border-[var(--primary)]" style={{ top: hot.top, left: hot.left, width: hot.width, height: hot.height }}>
            <span className="sticky left-0 top-0 inline-flex items-center gap-1.5 rounded-br-lg bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-[var(--on-primary,#fff)]"><Pencil size={13} />{hot.label}</span>
          </div>
        )}
      </div>
    </div>
  );
}

/** Önizlenebilen sayfalar; listede yalnız dolu olanlar durur. */
export function previewPages(content: SiteContent): { path: string; label: string }[] {
  const { lang } = content;
  return [
    { path: sitePage('home', lang), label: words(lang).home },
    ...(content.posts.length ? [{ path: sitePage('posts', lang), label: partName(content, 'posts') }] : []),
    ...content.extras.filter(({ kind }) => kind === 'sayfa').map(({ slug, title }) => ({ path: sitePage('page', lang, slug), label: title })),
    ...(hasCareer(content) ? [{ path: sitePage('career', lang), label: partName(content, 'career') }] : []),
    ...(content.form ? [{ path: sitePage('contact', lang), label: words(lang).write }] : []),
  ];
}
export const PREVIEW = 'gorunum-';
type Site = { content: SiteContent; design: string; palette: number; /** Yayındaki yazının tamamını getirir; yoksa yazılar görünümde açılmaz. */ readPost?: (slug: string) => Promise<FullPost> };
export type FullPost = { post: PostDraft; body: Body };

function PostInside({ slug, read, imageSrc, ...look }: Look & { slug: string; read: (slug: string) => Promise<FullPost>; imageSrc: (id: string) => string }) {
  const [found, setFound] = useState<FullPost | 'error' | null>(null);
  useEffect(() => {
    let gone = false;
    setFound(null);
    read(slug).then((post) => !gone && setFound(post), () => !gone && setFound('error'));
    return () => { gone = true; };
  }, [slug, read]);
  if (!found || found === 'error') return <p role={found ? 'alert' : 'status'} className="bg-[var(--surface)] p-16 text-center text-2xl">{found ? 'Yazı açılamadı. Bağlantınızı kontrol edin.' : 'Yazı açılıyor…'}</p>;
  return <PostPage {...look} slug={slug} {...found} others={newestFirst(look.content.posts).filter(({ id }) => id !== slug).slice(0, 3)} imageSrc={imageSrc} />;
}
/** `path` listede yoksa (silinmiş sayfa gibi) ana sayfa gösterilir. */
export function SitePreview({ content, design, palette, readPost, device, className, path = '/', target, onGo, spot }: Site & { device: Device; className?: string; path?: string; target?: string | null; onGo?: (path: string) => void; spot?: (at: Element) => Spot | null }) {
  const opens = (to: string) => previewPages(content).some((item) => item.path === to) || Boolean(readPost && content.posts.some((post) => postPath(post) === to));
  const found = opens(path) ? findPage(path) : null;
  const look: Look = { content, design, palette, style: siteStyle(design, palette) as CSSProperties, hasPosts: content.posts.length > 0 };
  const own = content.extras.find(({ kind, slug }) => kind === 'sayfa' && slug === found?.item);
  const page = found?.page ?? 'home';
  const go = (href: string) => {
    const [to] = href.split('#');
    if (onGo && opens(to)) onGo(href);
  };
  return (
    <PreviewFrame device={device} page={design + path} target={page === 'home' ? target && PREVIEW + target : null} onGo={go} spot={spot} className={className}>
      {page === 'career' ? <CareerPage {...look} inside />
        : page === 'page' && own ? <OwnPage {...look} page={own} inside />
        : page === 'contact' ? <ContactPage {...look} lawyer={content.name} inside />
        : page === 'posts' && found?.item && readPost ? <PostInside {...look} slug={found.item} read={readPost} imageSrc={postImage} inside />
        : page === 'posts' ? <PostsPage {...look} all={newestFirst(content.posts)} found={newestFirst(content.posts)} query={readQuery(new URLSearchParams())} inside />
        : <SiteView content={content} design={design} palette={palette} prefix={PREVIEW} postHref={readPost && postPath} allPosts={content.posts.length ? sitePage('posts', content.lang) : undefined} />}
    </PreviewFrame>
  );
}

export function PageChoice({ content, path, onChange }: { content: SiteContent; path: string; onChange: (path: string) => void }) {
  const pages = previewPages(content);
  const post = content.posts.find((item) => postPath(item) === path);
  if (post) pages.push({ path, label: post.title });
  if (pages.length < 2) return null;
  return (
    <label className="inline-flex min-w-0 items-center gap-2 text-sm">
      <span className="sr-only">Gösterilen sayfa</span>
      <select value={pages.some((page) => page.path === path) ? path : pages[0].path} onChange={(event) => onChange(event.target.value)} className="h-10 min-w-0 max-w-44 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 font-medium">
        {pages.map((page) => <option key={page.path} value={page.path}>{page.label}</option>)}
      </select>
    </label>
  );
}

/** Site pencerenin tamamında, küçültülmeden açılır. Yayınlamadan önce ziyaretçinin göreceği hâl burada incelenir. */
export function FullPreview({ close, tools, title = 'Yayınlayınca böyle görünecek', start = '/', ...site }: Site & { close: () => void; tools?: ReactNode; title?: string; start?: string }) {
  const [path, setPath] = useState(start);
  const ref = useRef<HTMLDialogElement>(null);
  const [device, setDevice] = useState<Device>(() => (window.innerWidth < 768 ? 'telefon' : 'pc'));
  useReturnFocus();
  useEffect(() => {
    const dialog = ref.current!;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
    };
  }, []);
  return (
    <dialog ref={ref} aria-label="Tam sayfa önizleme" onCancel={(event) => { event.preventDefault(); close(); }} style={{ margin: 0 }}
      className="h-dvh max-h-none w-screen max-w-none rounded-none border-0 bg-[var(--surface)] p-0 text-[var(--text)] open:flex open:flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-2">
        <p className="text-sm font-semibold max-sm:sr-only">{title}</p>
        <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
          {tools}
          <PageChoice content={site.content} path={path} onChange={setPath} />
          <DeviceToggle device={device} onChange={setDevice} />
          <Button variant="outline" autoFocus onClick={close}><X size={16} aria-hidden />Kapat</Button>
        </div>
      </div>
      <SitePreview {...site} path={path} onGo={(href) => setPath(href.split('#')[0])} device={device} className="min-h-0 flex-1 rounded-none border-0" />
    </dialog>
  );
}

/** Seçim listesindeki küçük görünüm. Yalnız ekrana yaklaşınca çizilir, klavye ve ekran okuyucu içine girmez. */
export const SiteThumb = memo(function SiteThumb({ content, design, palette }: { content: SiteContent; design: string; palette: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const node = box.current!;
    const size = new ResizeObserver(() => setScale(node.clientWidth / WIDTH.pc));
    const view = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), { rootMargin: '400px' });
    size.observe(node);
    view.observe(node);
    return () => {
      size.disconnect();
      view.disconnect();
    };
  }, []);
  return (
    <div ref={box} inert aria-hidden="true" className="relative aspect-[16/10] w-full overflow-hidden bg-white">
      {near && scale > 0 && (
        <div className="pointer-events-none absolute left-0 top-0 origin-top-left" style={{ width: WIDTH.pc, transform: `scale(${scale})` }}>
          <SiteView content={content} design={design} palette={palette} prefix={`${design}-`} />
        </div>
      )}
    </div>
  );
});
