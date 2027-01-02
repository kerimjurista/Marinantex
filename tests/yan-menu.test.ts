import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ prefetch: () => {} }) }));
vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children?: unknown }) => createElement('a', { href, 'data-hizli': true }, children as string) }));

const { GuestContext, WorkspaceLink } = await import('@/components/guest/context');
const { sidebarNav } = await import('@/components/layout/workspace-nav');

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
});
