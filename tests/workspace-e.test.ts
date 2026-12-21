import { it, expect, vi, afterEach } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Personal, PublicSearch } from '@/components/guest/personal';
import { AccountIdentity } from '@/components/settings/account-identity';
import { DocumentEditor } from '@/components/guest/document-editor';
import { sample } from '@/components/guest/data';
const testState = vi.hoisted(() => ({ tab: 'notifications' }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams({ tab: testState.tab }) }));
vi.mock('@/components/guest/context', () => ({ useGuest: () => ({ files: () => [], signedIn: false }) }));
vi.mock('@/components/settings/noblerai-preferences', () => ({}));
vi.mock('@/components/settings/account-tools', () => ({}));
vi.mock('@/components/settings/appearance-settings-panel', () => ({}));
vi.mock('@/utils/supabase/client', () => ({ createClient: vi.fn() }));
afterEach(() => vi.unstubAllGlobals());
const render = (route: string) => renderToStaticMarkup(createElement(Personal, { route }));
it.each([
  ['notifications', 'Bildirimler'],
  ['team', 'Ekip'],
  ['tasks', 'Görevler'],
  ['notes', 'Notlar'],
  ['unknown', 'Notlar'],
])('selects only the requested office tab for %s', (tab, label) => {
  testState.tab = tab;
  const html = render('office');
  expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
  expect(html).toContain('✓ </span>' + label);
});
it('shows local referral history and an explicit status without implying office access', () => {
  vi.stubGlobal('location', { origin: 'https://example.invalid' });
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) =>
      key.includes('referrals')
        ? JSON.stringify([{ id: 'test', topic: 'Noblerai', created: '2026-12-21', copied: true }])
        : '[]',
  });
  const html = render('invites');
  expect(html).toContain('Davet oluştur');
  expect(html).toContain('Kopyalandı');
  expect(html).toContain('/signup?intro=Noblerai');
  expect(html).not.toContain('signup?invite=');
});
it('separates account requests from guest access', () => {
  const view = (member: boolean) => renderToStaticMarkup(createElement(AccountIdentity, { member }));
  expect(view(false)).not.toContain('Silme talebini gönder');
  expect(view(true)).toContain('KVKK veri talebi');
  expect(view(true)).toContain('Şifre yenileme');
});
it('offers a blank writable new document', () => {
  const file = { ...sample().cases[0], note: '', document: '' };
  const html = renderToStaticMarkup(createElement(DocumentEditor, { file, create: () => {} }));
  expect(html).toContain('Yeni belge');
  expect(html).toContain('<textarea');
  expect(html).toContain('Kaydet');
});
it('carries an actual search phrase into institution links', () => {
  vi.stubGlobal('location', { search: '?q=kira' });
  const html = renderToStaticMarkup(createElement(PublicSearch));
  expect(html).toContain('site%3Akarararama.yargitay.gov.tr%20kira');
});
