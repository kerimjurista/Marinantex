import { describe, expect, it, vi } from 'vitest';
import { buildUdfContentXml, mapEditorJsonToDocModel } from '@/apps/web/lib/editor/udf';
import { dictatedText } from '@/lib/udf/dictation';
import { findTools } from '@/lib/udf/tool-search';

describe('sesle yazma', () => {
  it.each([
    ['davacı kira bedelini ödemedi nokta ihtar çekildi', '', 'Davacı kira bedelini ödemedi. İhtar çekildi'],
    ['ile birlikte', 'Kira bedeli', ' ile birlikte'],
    [' virgül ve', 'Kira bedeli', ', ve'],
    ['talep ederiz nokta yeni paragraf ıslah dilekçesi iki nokta', 'x ', 'talep ederiz.\nIslah dilekçesi:'],
    ['bu noktada durum nedir soru işareti', 'Bitti.', ' Bu noktada durum nedir?'],
    ['yeni paragraf', 'Son', '\n'],
    ['bir', '(', 'bir'],
  ])('%j', (spoken, before, expected) => expect(dictatedText(spoken, before)).toBe(expected));
});

describe('araç arama', () => {
  const tool = (label: string, place = 'Biçim') => ({ label, place, onSelect: vi.fn() });
  const tools = [tool('Yazı rengi'), tool('Görsel', 'Ekle'), tool('Dar kenar boşluğu', 'Sayfa'), tool('Kes', 'Belge'), tool('Kes', 'Sağ tık'), tool('İmza bölümü')];
  const names = (query: string) => findTools(tools, query).map(({ label }) => label);

  it('Türkçe harf ve büyük küçük fark etmez, eş anlam bulur, aynı araç bir kez çıkar', () => {
    expect(names('KENAR bosluk')).toEqual([]);
    expect(names('kenar boslu')).toEqual(['Dar kenar boşluğu']);
    expect(names('ımza')).toEqual(['İmza bölümü']);
    expect(names('resim')).toEqual(['Görsel']);
    expect(names('kes')).toEqual(['Kes']);
    expect(names('')).toHaveLength(5);
  });
});

it('onay listesi UDF’ye kutu işaretiyle yazılır', () => {
  const item = (checked: boolean, text: string) => ({ type: 'taskItem', attrs: { checked }, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
  const { contentXml } = buildUdfContentXml(mapEditorJsonToDocModel({ type: 'doc', content: [{ type: 'taskList', content: [item(true, 'Vekâletname'), item(false, 'Harç')] }] }));
  expect(contentXml).toContain('☑ Vekâletname');
  expect(contentXml).toContain('☐ Harç');
});
