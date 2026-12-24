import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { expect, it } from 'vitest';

type Article = { id: string; label: string; text: string };
const words = (text: string) => text.replace(/\((?:Mülga|İptal)\)/gu, '').toLocaleLowerCase('tr-TR').replace(/[^\p{L}\p{N}]+/gu, '');

// Noblerai'nin kanun metni ile editörün kanun metni aynı resmî kaynaktan gelir; ayrışırsa biri eksiktir.
it.each(['6100', '6098', '5271'])('%s sayılı Kanunun geçici maddeleri ayrı durur', (no) => {
  const { articles } = JSON.parse(readFileSync(`lib/mevzuat/data/${no}.json`, 'utf8')) as { articles: Article[] };
  const official = new Map((JSON.parse(gunzipSync(readFileSync(`public/mevzuat/${no}.gz`)).toString()) as string[][]).map((row) => [row[0], row[2]]));
  expect(articles.filter((article) => /\nGEÇİCİ MADDE \d/u.test(article.text)).map((article) => article.id)).toEqual([]);
  for (const article of articles.filter((item) => item.id.startsWith('geçici-'))) {
    expect(words(article.text), article.id).toBe(words(official.get(article.label) ?? ''));
  }
});

it('CMK 253 bütün fıkralarıyla durur', () => {
  const { articles } = JSON.parse(readFileSync('lib/mevzuat/data/5271.json', 'utf8')) as { articles: Article[] };
  const text = articles.find((article) => article.id === '253')!.text;
  expect([...text.matchAll(/^\((\d+)\)/gmu)].map((match) => Number(match[1]))).toEqual(Array.from({ length: 25 }, (_, index) => index + 1));
});
