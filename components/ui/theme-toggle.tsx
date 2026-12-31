'use client';

import { BookOpen, Droplet, MonitorSmartphone, Moon, Sun, type LucideIcon } from 'lucide-react';
import { useThemeSettings } from '@/components/theme/theme-settings-provider';
import { Toggle } from '@/components/ui/toggle';
import type { ThemePresetName } from '@/lib/theme/theme-presets';

const THEMES: { value: ThemePresetName | 'system'; short: string; label: string; icon: LucideIcon }[] = [
  { value: 'light-mode', short: 'Açık', label: 'Açık tema', icon: Sun },
  { value: 'dark-mode', short: 'Koyu', label: 'Koyu tema', icon: Moon },
  { value: 'young-mode', short: 'Mavi', label: 'Mavi tema', icon: Droplet },
  { value: 'reading-mode', short: 'Okuma', label: 'Okuma modu', icon: BookOpen },
  { value: 'system', short: 'Cihaz', label: 'Cihazla aynı', icon: MonitorSmartphone },
];

/** Hesap menüsündeki kısa görünüm ayarı: tema ve kontrast. Ayrıntılar profildeki Görünüm bölümündedir. */
export function ThemeToggle() {
  const { settings, updateSettings, setContrastLevel } = useThemeSettings();
  const selected = settings.followSystem ? 'system' : settings.theme;

  return (
    <div>
      <fieldset className="min-w-0">
        <legend className="mb-1.5 px-1 text-xs text-[var(--secondary)]">Tema</legend>
        <div className="grid grid-cols-5 gap-0.5 rounded-xl bg-[color-mix(in_srgb,var(--text)_6%,var(--surface))] p-1">
          {THEMES.map(({ value, short, label, icon: Icon }) => (
            <label key={value} title={label} className="relative cursor-pointer">
              <input
                type="radio"
                name="menu-tema"
                aria-label={label}
                checked={selected === value}
                onChange={() => updateSettings(value === 'system' ? { followSystem: true } : { theme: value, followSystem: false })}
                className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0"
              />
              <span className="flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-lg border border-transparent text-[11px] leading-none text-[var(--secondary)] peer-checked:border-[var(--border)] peer-checked:bg-[var(--surface)] peer-checked:font-semibold peer-checked:text-[var(--text)] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-[var(--primary)]">
                <Icon size={16} aria-hidden />
                {short}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mt-1 flex min-h-[44px] items-center justify-between gap-3 px-1 text-sm">
        <span>
          Yüksek kontrast
          <span className="block text-xs text-[var(--secondary)]">Yazılar ve çizgiler belirginleşir</span>
        </span>
        <Toggle
          aria-label="Yüksek kontrast"
          checked={settings.contrastLevel === 'high'}
          onCheckedChange={(high) => setContrastLevel(high ? 'high' : 'normal')}
        />
      </div>
    </div>
  );
}
