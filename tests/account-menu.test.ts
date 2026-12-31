import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { accountNav, NAV_GROUPS, sidebarNav } from '@/components/layout/workspace-nav';

const none = { pinned: [], hidden: [] };
const hrefs = (items: { href: string }[]) => items.map((item) => item.href);
const read = (path: string) => readFileSync(path, 'utf8');

describe('hesap menüsü', () => {
  it('beş hesap sayfasını tek menüde toplar', () => {
    expect(accountNav(none).map((item) => item.label)).toEqual(['Profil', 'Pro', 'Ayarlar', 'Davetler', 'Çöp Kutusu']);
  });

  it('yan menü ile hesap menüsü birlikte bütün sayfaları kapsar, hiçbiri iki kez geçmez', () => {
    const shown = [...sidebarNav(none).flatMap((group) => hrefs(group.items)), ...hrefs(accountNav(none))];
    expect([...shown].sort()).toEqual(NAV_GROUPS.flatMap((group) => hrefs(group.items)).sort());
    expect(new Set(shown).size).toBe(shown.length);
  });

  it('ziyaretçiye çöp kutusunu göstermez', () => {
    expect(hrefs(accountNav(none, false))).not.toContain('/dashboard/trash');
  });

  it('gizlenen sayfayı göstermez, Profil ve Ayarlar hep kalır', () => {
    const hidden = ['/dashboard/invites', '/dashboard/profile', '/dashboard/settings'];
    const shown = hrefs(accountNav({ hidden }));
    expect(shown).not.toContain('/dashboard/invites');
    expect(shown).toEqual(expect.arrayContaining(['/dashboard/profile', '/dashboard/settings']));
  });

  it('sabitlenen hesap sayfası başa gelir, hesap menüsünden de kaybolmaz', () => {
    const settings = { pinned: ['/dashboard/trash'], hidden: [] };
    expect(hrefs(sidebarNav(settings)[0]!.items)).toEqual(['/dashboard/trash']);
    expect(hrefs(accountNav(settings))).toContain('/dashboard/trash');
  });
});

describe('yüksek kontrast', () => {
  it('çalışma alanının kendi renklerini de değiştirir', () => {
    const css = read('app/globals.css');
    expect(css).toContain("html[data-theme][data-contrast-level='high'] .lex-workspace");
    expect(css).toContain("html[data-theme='dark-mode'][data-contrast-level='high'] .lex-workspace");
  });
});
