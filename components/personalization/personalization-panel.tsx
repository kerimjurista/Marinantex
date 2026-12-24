'use client';

import type { ReactNode } from 'react';
import { Check, Eye, EyeOff, Pin, PinOff } from 'lucide-react';
import { NAV_GROUPS } from '@/components/layout/workspace-nav';
import { effectiveTheme, useThemeSettings } from '@/components/theme/theme-settings-provider';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { Toggle } from '@/components/ui/toggle';
import { ACCENTS, ACCENT_NAMES, THEME_OPTIONS, THEME_PRESETS, WORKSPACE_LIGHT_PRIMARY, type ThemePresetName } from '@/lib/theme/theme-presets';
import {
  ALWAYS_VISIBLE,
  AVATAR_COLORS,
  COVERS,
  coverBackground,
  DEFAULT_PERSONALIZATION,
  MAX_PINNED,
  START_PAGES,
  WIDGETS,
  type AvatarColor,
} from '@/lib/personalization/settings';
import { cn } from '@/lib/utils';
import { SaveNote } from './profile-card';
import { usePersonalization } from './provider';

const keys = <T extends string>(value: Record<T, unknown>) => Object.keys(value) as T[];

function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0 border-t border-[var(--border)] pt-5">
      <legend className="float-left mb-1 w-full font-semibold">{title}</legend>
      <div className="clear-both">
        {hint && <p className="mb-3 text-sm text-[var(--secondary)]">{hint}</p>}
        {children}
      </div>
    </fieldset>
  );
}

function Swatch({ name, label, background, checked, wide, choose }: {
  name: string;
  label: string;
  background: string;
  checked: boolean;
  wide?: boolean;
  choose: () => void;
}) {
  return (
    <label className="relative flex cursor-pointer flex-col items-center gap-1.5 text-xs">
      <input type="radio" name={name} checked={checked} onChange={choose} className="peer absolute h-px w-px opacity-0" />
      <span
        className={cn(
          'grid place-items-center ring-offset-2 ring-offset-[var(--surface)] peer-checked:ring-2 peer-checked:ring-[var(--text)] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4',
          wide ? 'h-14 w-full rounded-xl' : 'h-10 w-10 rounded-full',
        )}
        style={{ background }}
      >
        {checked && <Check size={18} aria-hidden style={{ color: '#fff', filter: 'drop-shadow(0 1px 2px #000)' }} />}
      </span>
      {label}
    </label>
  );
}

/** portal: müvekkil portalında menü ve genel bakış seçenekleri yoktur. */
export function PersonalizationPanel({ portal = false }: { portal?: boolean }) {
  const { status, account, settings, save } = usePersonalization();
  const { settings: look, systemDark, updateSettings } = useThemeSettings();
  if (status === 'error') return null;
  if (status === 'loading') return <div className="h-64 animate-pulse rounded-2xl bg-[var(--border)]" />;

  const items = NAV_GROUPS.flatMap((group) => group.items.map(({ href, label, icon }) => ({ href: href as string, label, icon })));
  const shown = effectiveTheme(look, systemDark);
  const dark = shown === 'dark-mode';
  // Portal temanın kendi rengini, çalışma alanı ise açık temada koyu yeşili kullanır.
  const palette = (theme: ThemePresetName) =>
    theme === 'light-mode' && !portal ? { ...THEME_PRESETS[theme], primary: WORKSPACE_LIGHT_PRIMARY } : THEME_PRESETS[theme];
  const without = (list: string[], value: string) => list.filter((entry) => entry !== value);

  return (
    <section
      id="kisisellestir"
      aria-label="Kişiselleştirme"
      className="scroll-mt-24 space-y-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-sm sm:p-6"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Kişiselleştirme</h2>
          <p className="text-sm text-[var(--secondary)]">Seçimleriniz hemen uygulanır.</p>
          <SaveNote />
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            const { cover, avatarColor, startPage, pinned, hidden, hiddenWidgets } = DEFAULT_PERSONALIZATION;
            save(portal ? { cover, avatarColor } : { cover, avatarColor, startPage, pinned, hidden, hiddenWidgets });
            updateSettings({ theme: 'light-mode', followSystem: false, accent: 'default' });
          }}
        >
          Varsayılana dön
        </Button>
      </header>

      <Group title="Tema">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {[{ value: 'system' as const, label: 'Cihazla aynı' }, ...THEME_OPTIONS].map(({ value, label }) => {
            const checked = value === 'system' ? look.followSystem : !look.followSystem && look.theme === value;
            const light = palette(value === 'system' ? 'light-mode' : value);
            const right = value === 'system' ? THEME_PRESETS['dark-mode'] : light;
            return (
              <label key={value} className="relative cursor-pointer">
                <input
                  type="radio"
                  name="kisisel-tema"
                  checked={checked}
                  onChange={() => updateSettings(value === 'system' ? { followSystem: true } : { theme: value, followSystem: false })}
                  className="peer absolute h-px w-px opacity-0"
                />
                <span className="block rounded-xl border border-[var(--border)] p-2 peer-checked:border-[var(--primary)] peer-checked:ring-2 peer-checked:ring-[var(--primary)] peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-4">
                  <span aria-hidden className="flex h-16 overflow-hidden rounded-lg border" style={{ borderColor: light.border }}>
                    {[light, right].map((colors, index) => (
                      <span key={index} className="flex flex-1 flex-col gap-1.5 p-2" style={{ background: colors.bg }}>
                        <span className="h-1.5 w-3/4 rounded" style={{ background: colors.text }} />
                        <span className="h-1.5 w-1/2 rounded" style={{ background: colors.secondary }} />
                        <span className="mt-auto h-3 w-2/3 rounded" style={{ background: colors.primary }} />
                      </span>
                    ))}
                  </span>
                  <span className="mt-2 flex items-center justify-between gap-1 text-sm">
                    {label}
                    {checked && <Check size={16} aria-hidden />}
                  </span>
                </span>
              </label>
            );
          })}
        </div>
      </Group>

      <Group
        title="Vurgu rengi"
        hint={look.contrastLevel === 'high' ? 'Yüksek kontrast açıkken vurgu rengi uygulanmaz.' : 'Düğmelerin, bağlantıların ve seçili menünün rengi.'}
      >
        <div className="flex flex-wrap gap-4">
          {ACCENT_NAMES.map((name) => {
            const option = name === 'default' ? null : ACCENTS[name];
            return (
              <Swatch
                key={name}
                name="kisisel-vurgu"
                label={option?.label ?? 'Temanın rengi'}
                background={option ? option[dark ? 'dark' : 'light'] : palette(shown).primary}
                checked={look.accent === name}
                choose={() => updateSettings({ accent: name })}
              />
            );
          })}
        </div>
      </Group>

      <Group title="Kapak" hint={portal ? 'Profilinizin üst zemini.' : 'Profilinizin ve karşılama kartının zemini.'}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {keys<keyof typeof COVERS>(COVERS).map((name) => (
            <Swatch key={name} wide name="kisisel-kapak" label={COVERS[name].label} background={COVERS[name].background}
              checked={settings.cover === name} choose={() => save({ cover: name })} />
          ))}
          {account?.coverVersion && (
            <Swatch wide name="kisisel-kapak" label="Fotoğrafım" background={coverBackground('foto', account.coverVersion)}
              checked={settings.cover === 'foto'} choose={() => save({ cover: 'foto' })} />
          )}
        </div>
      </Group>

      <Group title="Baş harflerin rengi" hint="Fotoğrafınız yokken görünür.">
        <div className="flex flex-wrap gap-4">
          {keys<AvatarColor>(AVATAR_COLORS).map((name) => (
            <Swatch key={name} name="kisisel-harf" label={AVATAR_COLORS[name].label} background={AVATAR_COLORS[name].hex}
              checked={settings.avatarColor === name} choose={() => save({ avatarColor: name })} />
          ))}
        </div>
      </Group>

      {!portal && (
        <>
          <Group title="Açılış sayfası" hint="Giriş yaptığınızda bu sayfa açılır.">
            <Select aria-label="Açılış sayfası" className="max-w-xs" value={settings.startPage} onChange={(event) => save({ startPage: event.target.value })}>
              {START_PAGES.map((page) => <option key={page.href} value={page.href}>{page.label}</option>)}
            </Select>
          </Group>

          <Group title="Genel bakışta görünenler">
            <ul className="grid gap-2 sm:grid-cols-2">
              {WIDGETS.map(({ id, label }) => {
                const visible = !settings.hiddenWidgets.includes(id);
                return (
                  <li key={id} className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border)] px-3 py-2 text-sm">
                    {label}
                    <Toggle
                      aria-label={label}
                      checked={visible}
                      onCheckedChange={(show) =>
                        save({ hiddenWidgets: show ? settings.hiddenWidgets.filter((entry) => entry !== id) : [...settings.hiddenWidgets, id] })
                      }
                    />
                  </li>
                );
              })}
            </ul>
          </Group>

          <Group title="Menü" hint={`En çok ${MAX_PINNED} sayfayı menünün başına sabitleyin, kullanmadıklarınızı gizleyin. Gizlenen sayfalar aramada bulunur.`}>
            <ul className="grid gap-2 sm:grid-cols-2">
              {items.map(({ href, label, icon: Icon }) => {
                const pinned = settings.pinned.includes(href);
                const hidden = settings.hidden.includes(href);
                const button = 'grid h-10 w-10 place-items-center rounded-lg hover:bg-[color-mix(in_srgb,var(--surface),var(--primary)_12%)] disabled:opacity-35';
                return (
                  <li key={href} className="flex items-center gap-2 rounded-xl border border-[var(--border)] py-1 pl-3 pr-1 text-sm">
                    <Icon size={17} aria-hidden className="shrink-0" />
                    <span className={cn('min-w-0 flex-1 truncate', hidden && 'text-[var(--secondary)] line-through')}>{label}</span>
                    <button
                      type="button"
                      className={button}
                      aria-pressed={pinned}
                      aria-label={`${label}: sabitle`}
                      title={pinned ? 'Sabitlemeyi kaldır' : 'Başa sabitle'}
                      disabled={!pinned && settings.pinned.length >= MAX_PINNED}
                      onClick={() =>
                        save({
                          pinned: pinned ? without(settings.pinned, href) : [...settings.pinned, href],
                          hidden: without(settings.hidden, href),
                        })
                      }
                    >
                      {pinned ? <PinOff size={17} aria-hidden className="text-[var(--primary)]" /> : <Pin size={17} aria-hidden />}
                    </button>
                    <button
                      type="button"
                      className={button}
                      aria-pressed={hidden}
                      aria-label={`${label}: gizle`}
                      title={hidden ? 'Menüde göster' : 'Menüde gizle'}
                      disabled={ALWAYS_VISIBLE.includes(href)}
                      onClick={() =>
                        save({
                          hidden: hidden ? without(settings.hidden, href) : [...settings.hidden, href],
                          pinned: without(settings.pinned, href),
                        })
                      }
                    >
                      {hidden ? <EyeOff size={17} aria-hidden /> : <Eye size={17} aria-hidden />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </Group>
        </>
      )}
    </section>
  );
}
