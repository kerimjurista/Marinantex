import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { SiteView } from '@/components/site/site-view';
import { coverPictures } from '@/components/site/covers';
import { initials, longDate, mailHref, phoneHref, siteContentSchema, titleScale, type SiteContent } from '@/lib/site/content';
import { colors, contrast, DESIGNS, designOf, FONTS, GROUPS, mix, PALETTES } from '@/lib/site/designs';
import { SAMPLE_LAWYER, SAMPLE_OFFICE } from '@/lib/site/samples';

vi.mock('@/components/site/site.css', () => ({}));
vi.mock('@/components/site/site-premium.css', () => ({}));
vi.mock('@/components/site/site-fonts.css', () => ({}));

const render = (content: SiteContent, design: string, palette = 0, prefix = '') => renderToStaticMarkup(createElement(SiteView, { content, design, palette, prefix }));
const text = (html: string) => html.replace(/<[^>]+>/g, '\n').replace(/&#x27;/g, "'").replace(/&amp;/g, '&');
const MINIMAL = siteContentSchema.parse({ kind: 'avukat', name: 'Ada Er' });

describe('tasarım listesi', () => {
  it('altı grupta yedişer, adı ve düzeni ayrı 42 tasarım vardır', () => {
    expect(DESIGNS).toHaveLength(42);
    for (const group of GROUPS) expect(DESIGNS.filter((design) => design.group === group)).toHaveLength(7);
    expect(new Set(DESIGNS.map(({ key }) => key)).size).toBe(42);
    expect(new Set(DESIGNS.map(({ label }) => label)).size).toBe(42);
    // Yalnız rengi farklı iki tasarım olmaz: bölüm düzeni de yazı tipi de her çiftte aynı kalamaz.
    expect(new Set(DESIGNS.map(({ nav, order, about, areas, posts, contact, head }) => [nav, order, about, areas, posts, contact, head].join())).size).toBe(42);
  });
  it('bilinmeyen tasarım adı siteyi düşürmez', () => {
    expect(designOf('yok').key).toBe(DESIGNS[0].key);
    expect(designOf('__proto__').key).toBe(DESIGNS[0].key);
    expect(render(MINIMAL, 'yok', 9)).toContain('Ada Er');
  });
  it('her yazı tipinin dosyası vardır', () => {
    const css = readFileSync('components/site/site-fonts.css', 'utf8') + readFileSync('app/typefaces.css', 'utf8');
    for (const family of Object.values(FONTS)) expect(css).toContain(`font-family: ${family}`);
    for (const [, file] of css.matchAll(/url\(([^)]+)\)/g)) expect(existsSync(`public${file}`), file).toBe(true);
  });
  it('kurallar sitenin dışına taşmaz', () => {
    const css = (readFileSync('components/site/site.css', 'utf8') + readFileSync('components/site/site-premium.css', 'utf8')).replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, selector] of css.matchAll(/([^{}]+)\{/g)) {
      const name = selector.trim();
      if (!name.startsWith('@')) for (const part of name.split(/,(?![^(]*\))/)) expect(part.trim()).toMatch(/^\.ls\b/);
    }
  });
});

describe('okunurluk', () => {
  it.each(Object.entries(PALETTES))('%s renginde yazılar zeminden ayrılır', (_key, palette) => {
    const { bg, fg, ac, dk, on, ondk, mut, soft } = colors(palette);
    expect(contrast(fg, bg)).toBeGreaterThan(7);
    expect(contrast(on, ac)).toBeGreaterThan(4.5);
    expect(contrast(ondk, dk)).toBeGreaterThan(7);
    for (const ground of [bg, soft]) {
      expect(contrast(mut, ground)).toBeGreaterThan(4.5);
      expect(contrast(ac, ground)).toBeGreaterThan(4.5);
    }
    expect(contrast(mix(ondk, dk, 0.82), dk)).toBeGreaterThan(4.5);
  });
});

describe.each(DESIGNS.map(({ key }) => key))('%s', (key) => {
  it('avukatın yazdığı hiçbir bilgiyi kaybetmez', () => {
    for (const content of [SAMPLE_LAWYER, SAMPLE_OFFICE]) {
      const shown = text(render(content, key)).replace(/\u00a0/g, ' ');
      for (const value of [content.name, content.bar, content.start, content.languages, content.phone, content.email, content.kep, content.address, content.registry, content.school]) expect(shown).toContain(value);
      for (const value of content.about) expect(shown).toContain(value);
      for (const area of content.areas) { expect(shown).toContain(area.name); expect(shown).toContain(area.text); }
      for (const post of content.posts) expect(shown).toContain(post.title);
      for (const person of content.team) { expect(shown).toContain(person.name); expect(shown).toContain(person.role); }
    }
  });
  it('tek birinci başlık taşır, menüsü var olan yerlere gider, kimlikler tekrarlanmaz', () => {
    for (const content of [SAMPLE_LAWYER, SAMPLE_OFFICE, MINIMAL]) {
      const html = render(content, key, 0, 'x-');
      expect(html.match(/<h1/g)).toHaveLength(1);
      const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const [, target] of html.matchAll(/href="#([^"]+)"/g)) expect(ids).toContain(target);
    }
  });
  it('yalnız adla da açılır ve boş başlık göstermez', () => {
    const html = render(MINIMAL, key);
    expect(text(html)).toContain('Ada Er');
    for (const title of ['Hakkımda', 'Faaliyet alanları', 'Yayınlar', 'Ekip']) expect(text(html)).not.toContain(title);
    expect(html).not.toMatch(/undefined|null|NaN|\[object/);
    expect(html).not.toMatch(/<(ul|ol|dl|h2|h3|p)[^>]*><\/\1>/);
  });
  it('yazılanı kod olarak çalıştırmaz', () => {
    const bad = '<img src=x onerror=alert(1)>';
    const html = render(siteContentSchema.parse({ ...SAMPLE_OFFICE, name: bad, about: [bad], phone: 'javascript:alert(1)', email: 'javascript:alert(1)@x.tr', areas: [{ name: bad, text: bad }], team: [{ name: bad }] }), key);
    expect(html).not.toContain('<img src=x');
    expect(html).not.toMatch(/href="javascript/);
  });
});

describe('içerik', () => {
  it('dış resim adresini kabul etmez', () => {
    for (const photo of ['https://a.com/x.jpg', '//a.com/x.jpg', '/\\a.com/x.jpg', 'javascript:alert(1)', '/a"onerror="x']) expect(siteContentSchema.safeParse({ kind: 'avukat', name: 'A', photo }).success, photo).toBe(false);
    expect(siteContentSchema.safeParse({ kind: 'avukat', name: 'A', photo: '/api/x?v=1' }).success).toBe(true);
  });
  it('telefon ve e-posta bağlantısını yalnız geçerliyse kurar', () => {
    expect(phoneHref('0212 555 00 00')).toBe('tel:02125550000');
    expect(phoneHref('+90 (212) 555 00 00')).toBe('tel:+902125550000');
    expect(phoneHref('yok')).toBeNull();
    expect(mailHref('a@b.av.tr')).toBe('mailto:a@b.av.tr');
    expect(mailHref('a@b.tr?bcc=c@d.tr')).toBeNull();
  });
  it('baş harfleri Türkçe büyütür, tarihi kaydırmaz', () => {
    expect(initials('ilker ışık')).toBe('İI');
    expect(initials('Stj. Av. Umut Demir')).toBe('UD');
    expect(initials('Ada')).toBe('A');
    expect(longDate('2026-01-01')).toBe('1 Ocak 2026');
  });
  it('uzun adı küçültür, kısa ada dokunmaz', () => {
    expect(titleScale('Avukat Deniz Kaya')).toBe(1);
    expect(titleScale('Av. Çekoslovakyalıoğlu')).toBeLessThan(0.6);
  });
  it('yeni yazı eklenince eski kapaklar değişmez, komşu kapaklar aynı olmaz', () => {
    const posts = Array.from({ length: 20 }, (_, at) => ({ id: `y${at}`, date: `2026-01-${String(at + 1).padStart(2, '0')}` }));
    const before = coverPictures(posts.slice(0, 19));
    const after = coverPictures(posts);
    for (const [id, scene] of before) expect(after.get(id)).toBe(scene);
    const order = posts.map(({ id }) => after.get(id));
    for (let at = 1; at < order.length; at++) expect(order[at]).not.toBe(order[at - 1]);
  });
});
