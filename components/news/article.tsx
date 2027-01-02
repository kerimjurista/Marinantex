'use client';

import { useEffect, useId, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Bookmark, BookmarkCheck, ExternalLink, Link2, Mail, MessageCircle, Share2, Users } from 'lucide-react';
import { cn } from '@/lib/utils';

/** Haberler sayfasındaki bütün düğmeler aynı boyda ve aynı yerdedir. */
export const ACTION =
  'inline-flex min-h-[44px] items-center gap-1.5 !rounded-[10px] px-2.5 text-sm font-medium text-[var(--text)] transition-colors hover:bg-[color-mix(in_srgb,var(--primary),transparent_92%)] sm:gap-2 sm:px-3.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] disabled:opacity-50';
export const ACTION_MAIN = cn(ACTION, 'border border-[color-mix(in_srgb,var(--primary),transparent_65%)] text-[color-mix(in_srgb,var(--primary),var(--text)_25%)]');

/** Açık renkli temalarda da beyaz yazı okunsun diye ana renk koyulaştırılır. */
export const SELECTED =
  'border-[color-mix(in_srgb,var(--primary),black_35%)] bg-[color-mix(in_srgb,var(--primary),black_35%)] text-white';

export type ShareTarget = { title: string; url: string; onTeam?: () => void; onCopied: (ok: boolean) => void };

export function SaveButton({ title, saved, busy, onToggle }: { title: string; saved: boolean; busy?: boolean; onToggle: () => void }) {
  const Icon = saved ? BookmarkCheck : Bookmark;
  return (
    <button type="button" aria-pressed={saved} aria-label={`${saved ? 'Kaydı kaldır' : 'Kaydet'}: ${title}`} disabled={busy} onClick={onToggle}
      className={cn(ACTION, saved && 'text-[color-mix(in_srgb,var(--primary),var(--text)_25%)]')}>
      <Icon aria-hidden className="h-[18px] w-[18px]" fill={saved ? 'currentColor' : 'none'} fillOpacity={saved ? 0.18 : undefined} />
      {saved ? 'Kaydedildi' : 'Kaydet'}
    </button>
  );
}

export function SourceLink({ href, title, className }: { href: string; title: string; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`Kaynağa git: ${title}`} className={cn(ACTION, className)}>
      <ExternalLink aria-hidden className="h-[18px] w-[18px]" />
      Kaynağa git
    </a>
  );
}

const CHOICE = 'flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 text-left text-sm text-[var(--text)] hover:bg-[color-mix(in_srgb,var(--primary),transparent_92%)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--primary)]';

export function ShareButton({ title, url, onTeam, onCopied, busy }: ShareTarget & { busy?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>('[data-choice]')?.focus({ preventScroll: true });
    // Ekranın altında açılan menü kesik kalmasın.
    box.current?.querySelector('[role="group"]')?.scrollIntoView({ block: 'nearest' });
    const outside = (event: Event) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const key = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', key);
    };
  }, [open]);
  const done = () => {
    setOpen(false);
    button.current?.focus();
  };
  const message = encodeURIComponent(`${title}\n${url}`);
  return (
    <div ref={box} className="relative">
      <button ref={button} type="button" aria-expanded={open} aria-controls={id} aria-label={`Paylaş: ${title}`} disabled={busy} onClick={() => setOpen((value) => !value)} className={ACTION}>
        <Share2 aria-hidden className="h-[18px] w-[18px]" />
        Paylaş
      </button>
      {open ? (
        <>
        {/* Telefonda seçenekler altta açılır; arkası karartılır. */}
        <div aria-hidden onClick={() => setOpen(false)} className="fixed inset-0 z-40 bg-black/35 sm:hidden" />
        <div id={id} role="group" aria-label="Paylaşma seçenekleri" className="fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 rounded-2xl sm:absolute sm:inset-x-auto sm:bottom-auto sm:left-0 sm:top-full sm:mt-1 sm:w-64 border border-[var(--border)] bg-[var(--surface)] p-1.5 shadow-xl">
          {onTeam ? (
            <button type="button" data-choice className={CHOICE} onClick={() => { done(); onTeam(); }}>
              <Users aria-hidden className="h-[18px] w-[18px]" />Ekip sohbetinde paylaş
            </button>
          ) : null}
          <a data-choice className={CHOICE} href={`https://wa.me/?text=${message}`} target="_blank" rel="noopener noreferrer" onClick={done}>
            <MessageCircle aria-hidden className="h-[18px] w-[18px]" />WhatsApp ile gönder
          </a>
          <a data-choice className={CHOICE} href={`mailto:?subject=${encodeURIComponent(title)}&body=${message}`} onClick={done}>
            <Mail aria-hidden className="h-[18px] w-[18px]" />E-postayla gönder
          </a>
          <button type="button" data-choice className={CHOICE} onClick={() => {
            done();
            // Güvenli olmayan bağlantıda tarayıcı pano nesnesini hiç vermez.
            Promise.resolve().then(() => navigator.clipboard.writeText(url)).then(() => onCopied(true), () => onCopied(false));
          }}>
            <Link2 aria-hidden className="h-[18px] w-[18px]" />Bağlantıyı kopyala
          </button>
        </div>
        </>
      ) : null}
    </div>
  );
}

/** Okuma düzeni: üstte tür ve tarih, sonra başlık, sonra özet, en altta düğmeler. */
export function Article({ meta, title, official, summary, lead, actions, children }: {
  meta: ReactNode;
  title: string;
  official?: string;
  summary?: ReactNode;
  lead?: boolean;
  actions: ReactNode;
  children?: ReactNode;
}) {
  return (
    <article className={cn('px-5 py-6 sm:px-8', lead && 'bg-[color-mix(in_srgb,var(--primary),transparent_95%)] sm:py-8')}>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[13px] text-[var(--secondary)]">{meta}</div>
      <h3 className={cn('mt-3 max-w-[44rem] break-words font-serif !font-semibold text-[var(--text)]', lead ? '!text-[24px] !leading-[1.25] sm:!text-[30px]' : '!text-[19px] !leading-[1.35] sm:!text-[21px]')}>{title}</h3>
      {official ? <p className="mt-2 max-w-[44rem] break-words text-[13px] leading-5 text-[var(--secondary)]">{official}</p> : null}
      {summary ? <div className={cn('mt-3 max-w-[44rem] break-words text-[var(--text)]', lead ? 'text-[17px] leading-[1.7]' : 'text-[15px] leading-[1.7]')}>{summary}</div> : null}
      {children}
      <div className="-ml-2.5 mt-3 flex flex-wrap items-center sm:-ml-3.5 sm:gap-1">{actions}</div>
    </article>
  );
}

export type OpenDocument = (event: MouseEvent, title: string, url: string, bytes?: number | null) => void;
