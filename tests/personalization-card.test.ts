import { afterEach, describe, expect, it, vi } from 'vitest';

const mocked = vi.hoisted(() => ({ owner: vi.fn() }));
vi.mock('@/lib/personalization/access.server', () => ({
  profileOwner: mocked.owner,
  reply: (value: unknown, status = 200) => Response.json(value, { status }),
}));

import { GET } from '@/app/api/profile/year/route';
import { cardData, cardName, signatureHtml, vcard, webLink } from '@/lib/personalization/business-card';
import {
  CARD_STYLES, DEFAULT_PERSONALIZATION, activePresence, coverBackground, personalizationPatch, readPersonalization,
} from '@/lib/personalization/settings';
import { summaryYear, yearRange } from '@/lib/personalization/year';

const card = { ...DEFAULT_PERSONALIZATION.card, phone: '+90 (212) 000-00 00', bar: 'İstanbul Barosu', registry: '12345', web: 'ornek.av.tr', address: 'Moda Cad. 1, Kadıköy; İstanbul' };

describe('kartvizit', () => {
  it('yalnızca kartta bulunabilecek unvanı yazar', () => {
    expect([cardName('Arb. Av.', 'Ayşe Işık'), cardName('Dr. Av.', 'Ayşe Işık'), cardName('', 'Ayşe Işık')]).toEqual(['Av. Ayşe Işık', 'Dr. Av. Ayşe Işık', 'Ayşe Işık']);
  });
  it('rehber kaydını kaçışlarıyla kurar', () => {
    const text = vcard(cardData('Av.', 'Ayşe Nur Işık', 'a@ornek.test', card), 'Ayşe Nur Işık');
    expect(text.split('\r\n')).toEqual([
      'BEGIN:VCARD', 'VERSION:3.0', 'N:Işık;Ayşe Nur;;;', 'FN:Av. Ayşe Nur Işık', 'TEL;TYPE=WORK,VOICE:+902120000000',
      'EMAIL;TYPE=WORK:a@ornek.test', 'URL:https://ornek.av.tr/', 'ADR;TYPE=WORK:;;Moda Cad. 1\\, Kadıköy\\; İstanbul;;;;',
      'NOTE:İstanbul Barosu · Sicil No: 12345', 'END:VCARD', '',
    ]);
  });
  it('karekod metni adres ve sicil taşımaz', () => {
    const text = vcard(cardData('Av.', 'Ayşe Işık', 'a@ornek.test', card), 'Ayşe Işık', true);
    expect(text).toContain('TEL;');
    expect(text).not.toMatch(/ADR|NOTE/);
  });
  it('web dışında bir protokolü bağlantıya çevirmez', () => {
    expect([webLink('javascript:alert(1)'), webLink('data:text/html,x'), webLink('yok'), webLink('')]).toEqual([null, null, null, null]);
    expect(webLink('http://ornek.av.tr/iletisim')).toBe('http://ornek.av.tr/iletisim');
  });
  it('imzada HTML çalıştırılamaz', () => {
    const html = signatureHtml(cardData('Av.', '<img src=x>', 'a@b.c', { ...card, address: '"><script>' }), '#000000');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script');
  });
  it('görünümlerin yazısı ve çizgisi zeminde okunur', () => {
    const light = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (a: string, b: string) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);
    for (const { paper, ink, line } of Object.values(CARD_STYLES)) {
      expect(ratio(paper, ink)).toBeGreaterThan(7);
      expect(ratio(paper, line)).toBeGreaterThan(4.5);
    }
  });
  it('bozuk kart alanını kabul etmez', () => {
    expect(personalizationPatch.safeParse({ card }).success).toBe(true);
    expect(personalizationPatch.safeParse({ card: { ...card, phone: 'abc' } }).success).toBe(false);
    expect(personalizationPatch.safeParse({ card: { ...card, logo: 'x' } }).success).toBe(false);
    expect(readPersonalization({ card: { style: 'yok' } }).card).toEqual(DEFAULT_PERSONALIZATION.card);
  });
});

describe('durum ve kapak', () => {
  it('süresi dolan durumu göstermez', () => {
    const now = Date.parse('2026-12-24T09:00:00Z');
    expect(activePresence({ state: 'izin', until: '2026-12-24T08:59:59Z' }, now)).toBeNull();
    expect(activePresence({ state: 'izin', until: '2026-12-24T09:30:00Z' }, now)).not.toBeNull();
    expect(activePresence({ state: 'izin', until: null }, now)).not.toBeNull();
    expect(personalizationPatch.safeParse({ presence: null }).success).toBe(true);
  });
  it('kapak fotoğrafı yoksa hazır zemine döner', () => {
    expect(coverBackground('foto', null)).toBe(coverBackground('gece', null));
    expect(coverBackground('foto', 'v1', true)).toContain('linear-gradient');
  });
});

describe('yıl özeti', () => {
  afterEach(() => void vi.useRealTimers());
  const db = (results: Record<string, unknown>) => ({
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const name of ['select', 'eq', 'not', 'gte', 'lt']) chain[name] = () => chain;
      chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(results[table]).then(resolve);
      return chain;
    },
  });
  it('ocakta biten yılı, sonra içinde bulunulan yılı gösterir', () => {
    expect([summaryYear(new Date('2026-12-31T20:59:00Z')), summaryYear(new Date('2026-12-31T21:01:00Z')), summaryYear(new Date('2027-01-31T21:01:00Z'))]).toEqual([2026, 2026, 2027]);
    expect(yearRange(2026)).toEqual({ from: '2026-01-01T00:00:00+03:00', to: '2027-01-01T00:00:00+03:00' });
  });
  it('okunamayan sayıyı sıfır göstermez, müvekkile hiçbir sayı vermez', async () => {
    const results = { cases: { count: 4, error: null }, office_tasks: { count: null, error: { code: 'x' } }, udf_drafts: { count: 0, error: null } };
    mocked.owner.mockResolvedValue({ ok: true, id: 'a', role: 'lawyer', db: db(results) });
    expect((await (await GET()).json()).items).toEqual([{ label: 'açılan dosya', value: 4 }]);
    mocked.owner.mockResolvedValue({ ok: true, id: 'a', role: 'client', db: db(results) });
    expect((await (await GET()).json()).items).toEqual([]);
  });
});
