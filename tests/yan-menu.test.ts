import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ prefetch: () => {} }) }));
vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children?: unknown }) => createElement('a', { href, 'data-hizli': true }, children as string) }));

const { GuestContext, WorkspaceLink } = await import('@/components/guest/context');
const { NAV_INK, sidebarNav } = await import('@/components/layout/workspace-nav');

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

  it('büronun sayfalarını araçlardan ayırır ve her satırın ikon rengi vardır', () => {
    const groups = sidebarNav({ pinned: [], hidden: [] });
    expect(groups.map((group) => group.label)).toEqual(['Büro', 'Araçlar']);
    expect(groups[1]!.items[0]!.label).toBe('Noblerai');
    for (const { href } of groups.flatMap((group) => group.items)) expect(NAV_INK[href], href).toBeTruthy();
    for (const ink of new Set(Object.values(NAV_INK))) if (ink !== 'yesil') expect(read('app/globals.css').split(`.side [data-ink=${ink}]{--ink:`).length, ink).toBe(3);
  });

  it('bütün araçlar gizlenince başlığı da gizlenir', () => {
    const hidden = ['/tools/hukuk-ai', '/tools/arac-sihirbazi', '/tools/udf', '/tools/kaynak-ictihat-arama'];
    expect(sidebarNav({ pinned: [], hidden }).map((group) => group.label)).toEqual(['Büro']);
  });
});
