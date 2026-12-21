'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Palette } from 'lucide-react';
import { cn } from '@/lib/utils';
import { THEME_OPTIONS } from '@/lib/theme/theme-presets';
import { useThemeSettings } from '@/components/theme/theme-settings-provider';

interface ThemeToggleProps {
  compact?: boolean;
  className?: string;
}

export function ThemeToggle({ compact = false, className }: ThemeToggleProps) {
  if (compact) return <CompactThemeToggle className={className} />;
  return <ThemeControls className={className} />;
}

/** Daraltılmış kenar çubuğu: açıkkenki tema listesini açılır panelde gösterir. */
function CompactThemeToggle({ className }: { className?: string }) {
  const { settings } = useThemeSettings();
  const [place, setPlace] = useState<{ left: number; bottom: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const current = THEME_OPTIONS.find((item) => item.value === settings.theme) ?? THEME_OPTIONS[0];

  useEffect(() => {
    if (!place) return;
    const close = (event: Event) => {
      const target = event.target as Node | null;
      if (event instanceof KeyboardEvent) {
        if (event.key !== 'Escape') return;
        setPlace(null);
        button.current?.focus();
        return;
      }
      if (target && (panel.current?.contains(target) || button.current?.contains(target))) return;
      setPlace(null);
    };
    const reset = () => setPlace(null);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    window.addEventListener('resize', reset);
    panel.current?.querySelector<HTMLElement>('select')?.focus();
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
      window.removeEventListener('resize', reset);
    };
  }, [place]);

  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={() => {
          if (place) return setPlace(null);
          const rect = button.current!.getBoundingClientRect();
          setPlace({ left: rect.right + 12, bottom: Math.max(8, window.innerHeight - rect.bottom) });
        }}
        title={`Görünüm (${current.label})`}
        aria-label={`Görünüm ayarlarını aç. Geçerli tema: ${current.label}`}
        aria-haspopup="dialog"
        aria-expanded={Boolean(place)}
        className={cn(
          'group relative grid h-10 w-10 min-h-[40px] min-w-[40px] shrink-0 place-items-center rounded-[var(--radius-sm)] border p-0 leading-none',
          'transition-all duration-200',
          'border-[var(--sidebar-border,var(--main-border,var(--border)))]',
          'bg-[color-mix(in_srgb,var(--sidebar-bg-1,var(--surface)),transparent_8%)]',
          'text-[var(--sidebar-text,var(--text))]',
          'shadow-[var(--shadow-elev-0)]',
          'hover:scale-[1.03] hover:border-[color-mix(in_srgb,var(--primary),white_24%)]',
          'hover:bg-[color-mix(in_srgb,var(--sidebar-hover,color-mix(in_srgb,var(--surface),var(--primary)_8%)),transparent_4%)]',
          'active:scale-[0.98]',
          className,
        )}
      >
        {/* Tema hissi glow */}
        <span className="pointer-events-none absolute inset-1 rounded-lg opacity-80 [background:radial-gradient(circle_at_30%_25%,color-mix(in_srgb,var(--primary),white_10%),transparent_55%),radial-gradient(circle_at_75%_75%,color-mix(in_srgb,var(--accent),white_10%),transparent_55%)]" />

        {/* Mini chip - dışarı taşmadan */}
        <span className="pointer-events-none absolute right-1 top-1 flex items-center gap-0.5 rounded-full border border-[color-mix(in_srgb,var(--sidebar-border,var(--border)),white_12%)] bg-[color-mix(in_srgb,var(--sidebar-bg-1,var(--surface)),transparent_4%)] px-1 py-0.5 shadow-sm">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--primary)]" />
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)]" />
        </span>

        <Palette className="relative z-[1] h-4 w-4 text-[var(--primary)] transition-transform duration-200 group-hover:rotate-6" />
      </button>
      {place &&
        createPortal(
          <div
            ref={panel}
            role="dialog"
            aria-label="Görünüm"
            style={{ left: place.left, bottom: place.bottom }}
            className="fixed z-[60] grid gap-2 rounded-2xl border border-[var(--main-border,var(--border))] bg-[var(--main-surface-1,var(--surface))] p-3 text-[var(--main-text,var(--text))] shadow-xl"
          >
            <p className="text-sm font-semibold">Görünüm</p>
            <ThemeControls />
          </div>,
          document.body,
        )}
    </>
  );
}

function ThemeControls({ className }: { className?: string }) {
  const { settings, setTheme, setContrastLevel } = useThemeSettings();
  const nextContrastLevel = settings.contrastLevel === 'high' ? 'normal' : 'high';

  return (
    <div className={cn('inline-flex items-center gap-2', className)}>
      <span className="text-xs font-medium text-[var(--main-muted,var(--secondary))]">Tema</span>
      <select
        aria-label="Tema"
        value={settings.theme}
        onChange={(event) => setTheme(event.target.value as (typeof THEME_OPTIONS)[number]['value'])}
        className={cn(
          'h-10 rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-surface-3,var(--surface)),transparent_4%)] px-3 text-sm text-[var(--main-text,var(--text))]',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]',
        )}
      >
        {THEME_OPTIONS.map((theme) => (
          <option key={theme.value} value={theme.value}>
            {theme.label}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => setContrastLevel(nextContrastLevel)}
        className={cn(
          'h-10 rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-surface-3,var(--surface)),transparent_4%)] px-3 text-xs font-medium text-[var(--main-text,var(--text))]',
          'hover:bg-[color-mix(in_srgb,var(--main-surface-2,var(--surface)),var(--accent)_10%)]',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring,var(--primary))]',
        )}
        aria-label={settings.contrastLevel==='high'?'Yüksek kontrastı kapat ve normal görünüme dön':'Okunabilirlik için yüksek kontrastı aç'}
        title="Kontrast seviyesini değiştir"
      >
        Kontrast: {settings.contrastLevel === 'high' ? 'Yüksek' : 'Normal'}
      </button>
    </div>
  );
}
