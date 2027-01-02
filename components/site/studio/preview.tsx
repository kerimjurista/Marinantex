'use client';

import { memo, useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Monitor, Smartphone, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useReturnFocus } from '@/components/ui/workspace-dialog';
import { SiteView } from '@/components/site/site-view';
import type { SiteContent } from '@/lib/site/content';
import { cn } from '@/lib/utils';

export type Device = 'pc' | 'telefon';
const WIDTH: Record<Device, number> = { pc: 1280, telefon: 390 };

export function DeviceToggle({ device, onChange }: { device: Device; onChange: (device: Device) => void }) {
  return (
    <div role="group" aria-label="Görünüm genişliği" className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1">
      {([['pc', 'Bilgisayar', Monitor], ['telefon', 'Telefon', Smartphone]] as const).map(([id, label, Icon]) => (
        <button key={id} type="button" aria-pressed={device === id} onClick={() => onChange(id)}
          className={cn('inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-medium', device === id ? 'bg-[var(--primary)] text-[var(--on-primary,#fff)]' : 'text-[var(--text)]')}>
          <Icon size={16} aria-hidden />{label}
        </button>
      ))}
    </div>
  );
}

/** İçindeki siteyi gerçek genişliğinde çizer, sonra bulunduğu yere sığacak kadar küçültür. Bağlantılar başka sayfaya götürmez. */
export function PreviewFrame({ device, page: shown, label = 'Sitenizin görünümü', className, children }: {
  device: Device;
  /** Değişince görünüm başa döner. */
  page: string;
  label?: string;
  className?: string;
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

  // Pencere düzenlenen alandan genişse site de genişler, boş kenar kalmaz.
  const width = device === 'pc' ? Math.max(WIDTH.pc, size.room) : WIDTH.telefon;
  const scale = size.room ? Math.min(1, size.room / width) : 1;
  function follow(event: MouseEvent) {
    const link = (event.target as Element).closest('a');
    if (!link) return;
    event.preventDefault();
    const href = link.getAttribute('href') ?? '';
    if (!href.startsWith('#')) return;
    link.closest('details')?.removeAttribute('open');
    const target = page.current?.querySelector('#' + CSS.escape(href.slice(1)));
    if (target) pane.current!.scrollBy({ top: target.getBoundingClientRect().top - pane.current!.getBoundingClientRect().top });
  }
  return (
    <div ref={pane} role="region" aria-label={label} tabIndex={0}
      className={cn('overflow-y-auto overflow-x-hidden overscroll-contain rounded-xl border border-[var(--border)] bg-[color-mix(in_srgb,var(--text)_10%,var(--surface))]', className)}>
      <div className="relative mx-auto overflow-hidden" style={{ width: width * scale, height: size.tall * scale || undefined, visibility: size.room ? 'visible' : 'hidden' }}>
        <div ref={page} onClickCapture={follow} className="absolute left-0 top-0 origin-top-left" style={{ width, transform: `scale(${scale})` }}>
          {children}
        </div>
      </div>
    </div>
  );
}

export function SitePreview({ content, design, palette, device, className }: { content: SiteContent; design: string; palette: number; device: Device; className?: string }) {
  return (
    <PreviewFrame device={device} page={design} className={className}>
      <SiteView content={content} design={design} palette={palette} prefix="gorunum-" />
    </PreviewFrame>
  );
}

/** Site pencerenin tamamında, küçültülmeden açılır. Yayınlamadan önce ziyaretçinin göreceği hâl burada incelenir. */
export function FullPreview({ close, tools, ...site }: { close: () => void; tools?: ReactNode; content: SiteContent; design: string; palette: number }) {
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
      className="h-dvh max-h-none w-screen max-w-none border-0 bg-[var(--surface)] p-0 text-[var(--text)] open:flex open:flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-2">
        <p className="text-sm font-semibold max-sm:sr-only">Yayınlayınca böyle görünecek</p>
        <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
          {tools}
          <DeviceToggle device={device} onChange={setDevice} />
          <Button variant="outline" autoFocus onClick={close}><X size={16} aria-hidden />Kapat</Button>
        </div>
      </div>
      <SitePreview {...site} device={device} className="min-h-0 flex-1 rounded-none border-0" />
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
