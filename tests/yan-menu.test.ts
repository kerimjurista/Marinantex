import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ prefetch: () => {} }) }));
vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children?: unknown }) => createElement('a', { href, 'data-hizli': true }, children as string) }));

const { GuestContext, WorkspaceLink } = await import('@/components/guest/context');
const { NAV_GROUPS, sidebarNav } = await import('@/components/layout/workspace-nav');

const link = (href: string, path: string) =>
  renderToStaticMarkup(createElement(GuestContext.Provider, { value: { path, signedIn: false } as never }, createElement(WorkspaceLink, { href } as never)));
const read = (file: string) => readFileSync(file, 'utf8');

describe('yan menü', () => {
  it('misafirde hiçbir menü satırı sayfayı baştan yüklemez', () => {
    for (const { href } of sidebarNav({ pinned: [], hidden: [] }, false).flatMap((group) => group.items)) expect(link(href, '/dashboard'), href).toContain('data-hizli');
  });

  it('Araç Sihirbazı’ndan çıkış tarayıcının uyarısını atlatmaz', () => {
    expect(link('/tools/hukuk-ai', '/tools/arac-sihirbazi/pdf-birlestir')).not.toContain('data-hizli');
  });

  it('adresinde bilgi taşıyan bağlantı sayfayı baştan açar', () => {
    expect(link('/dashboard/time-billing?caseId=1', '/dashboard')).not.toContain('data-hizli');
  });

  it('kayıtlı genişliği ilk boyamadan önce uygular, sonra işareti kaldırır', () => {
    expect(read('app/layout.tsx')).toContain("setAttribute('data-menu', menu)");
    expect(read('app/globals.css')).toContain('html[data-menu=dar] #workspace-sidebar');
    expect(read('components/layout/dashboard-sidebar.tsx')).toContain('delete document.documentElement.dataset.menu');
  });

  it('büronun sayfalarını, araçları ve ofisi ayırır; hiçbir sayfa menüden düşmez', () => {
    const groups = sidebarNav({ pinned: [], hidden: [] });
    expect(groups.map((group) => group.label)).toEqual(['Büro', 'Araçlar', 'Ofis ve gündem']);
    expect(groups[1]!.items[0]!.label).toBe('Noblerai');
    expect(groups.flatMap((group) => group.items.map(({ href }) => href)).sort()).toEqual(NAV_GROUPS[0].items.map(({ href }) => href).sort());
  });

  it('her sayfanın kendi çizilmiş ikonu vardır: tek dolu parça, aynı çizgi, ekran okuyucudan gizli', () => {
    const items = NAV_GROUPS.flatMap((group) => [...group.items]);
    expect(new Set(items.map(({ icon }) => icon)).size).toBe(items.length);
    for (const { icon, label } of items) {
      const svg = renderToStaticMarkup(createElement(icon as never));
      expect(svg.split('class="mark"'), label).toHaveLength(2);
      expect(svg, label).toContain('stroke-width="1.5"');
      expect(svg, label).toContain('aria-hidden="true"');
    }
    expect(read('components/layout/workspace-nav.ts')).not.toContain('lucide-react');
  });

  it('bütün araçlar gizlenince başlığı da gizlenir', () => {
    const hidden = ['/tools/hukuk-ai', '/tools/arac-sihirbazi', '/tools/udf', '/tools/kaynak-ictihat-arama'];
    expect(sidebarNav({ pinned: [], hidden }).map((group) => group.label)).toEqual(['Büro', 'Ofis ve gündem']);
  });
});
