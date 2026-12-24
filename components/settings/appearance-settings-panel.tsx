'use client';

import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select } from '@/components/ui/select';
import { Toggle } from '@/components/ui/toggle';
import { useThemeSettings } from '@/components/theme/theme-settings-provider';

import {
  CONTRAST_LEVEL_OPTIONS,
  FONT_FAMILY_OPTIONS,
  FONT_SIZE_OPTIONS,
  LINE_HEIGHT_OPTIONS,
  SIDEBAR_DENSITY_OPTIONS,
} from '@/lib/theme/theme-presets';

export function AppearanceSettingsPanel({ portal = false }: { portal?: boolean }) {
  const {
    settings,
    setFontFamily,
    setFontSize,
    setLineHeight,
    setSidebarDensity,
    setContrastLevel,
    setReduceMotion,
    resetSettings,
  } = useThemeSettings();

  return (
    <Card className="border-[var(--main-border,var(--border))]">
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <div>
            <CardTitle>Okuma ve erişilebilirlik</CardTitle>
            {!portal && (
              <p className="mt-1 text-sm text-[var(--main-muted,var(--secondary))]">
                Tema ve renkler <a className="underline" href="/dashboard/profile?bolum=gorunum">profilinizin Görünüm bölümündedir</a>.
              </p>
            )}
          </div>
          <Button type="button" variant="outline" size="sm" onClick={resetSettings}>
            <RotateCcw className="h-4 w-4" />
            Sıfırla
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div>
            <label htmlFor="settings-font-family" className="mb-1 block text-xs font-medium uppercase tracking-wide text-[var(--main-muted,var(--secondary))]">
              Yazı tipi
            </label>
            <Select id="settings-font-family"
              value={settings.fontFamily}
              onChange={(event) =>
                setFontFamily(event.target.value as (typeof FONT_FAMILY_OPTIONS)[number]['value'])
              }
            >
              {FONT_FAMILY_OPTIONS.filter(f=>['inter','system','serif',settings.fontFamily].includes(f.value)).map((fontFamily) => (
                <option key={fontFamily.value} value={fontFamily.value}>
                  {fontFamily.label}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label htmlFor="settings-font-size" className="mb-1 block text-xs font-medium uppercase tracking-wide text-[var(--main-muted,var(--secondary))]">Yazı boyutu</label>
            <Select id="settings-font-size"
              value={settings.fontSize}
              onChange={(event) => setFontSize(event.target.value as (typeof FONT_SIZE_OPTIONS)[number]['value'])}
            >
              {FONT_SIZE_OPTIONS.map((fontSize) => (
                <option key={fontSize.value} value={fontSize.value}>
                  {fontSize.label}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label htmlFor="settings-line-height" className="mb-1 block text-xs font-medium uppercase tracking-wide text-[var(--main-muted,var(--secondary))]">Satır yüksekliği</label>
            <Select id="settings-line-height"
              value={settings.lineHeight}
              onChange={(event) =>
                setLineHeight(event.target.value as (typeof LINE_HEIGHT_OPTIONS)[number]['value'])
              }
            >
              {LINE_HEIGHT_OPTIONS.map((lineHeight) => (
                <option key={lineHeight.value} value={lineHeight.value}>
                  {lineHeight.label}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label htmlFor="settings-sidebar-density" className="mb-1 block text-xs font-medium uppercase tracking-wide text-[var(--main-muted,var(--secondary))]">Kenar çubuğu yoğunluğu</label>
            <Select id="settings-sidebar-density"
              value={settings.sidebarDensity}
              onChange={(event) =>
                setSidebarDensity(event.target.value as (typeof SIDEBAR_DENSITY_OPTIONS)[number]['value'])
              }
            >
              {SIDEBAR_DENSITY_OPTIONS.map((sidebarDensity) => (
                <option key={sidebarDensity.value} value={sidebarDensity.value}>
                  {sidebarDensity.label}
                </option>
              ))}
            </Select>
          </div>

          <div>
            <label htmlFor="settings-contrast-level" className="mb-1 block text-xs font-medium uppercase tracking-wide text-[var(--main-muted,var(--secondary))]">
              Kontrast Seviyesi
            </label>
            <Select id="settings-contrast-level"
              value={settings.contrastLevel}
              onChange={(event) =>
                setContrastLevel(event.target.value as (typeof CONTRAST_LEVEL_OPTIONS)[number]['value'])
              }
            >
              {CONTRAST_LEVEL_OPTIONS.map((contrastLevel) => (
                <option key={contrastLevel.value} value={contrastLevel.value}>
                  {contrastLevel.label}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-1">
          <div className="flex items-center justify-between rounded-[var(--radius-sm)] border border-[var(--main-border,var(--border))] bg-[color-mix(in_srgb,var(--main-surface-3,var(--surface)),transparent_4%)] px-3 py-2">
            <div>
              <p className="text-sm font-medium text-[var(--main-text,var(--text))]">Animasyonları azalt</p>
              <p className="text-xs text-[var(--main-muted,var(--secondary))]">Hareketli geçişleri azaltır.</p>
            </div>
            <Toggle aria-label="Animasyonları azalt" checked={settings.reduceMotion} onCheckedChange={setReduceMotion} />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
