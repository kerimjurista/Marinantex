import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PERSONALIZATION, MAX_LAW_FAVORITES, personalizationPatch, readPersonalization } from '@/lib/personalization/settings';
import { LAWS, articleBlocks, articleIndex, articleText, citeArticle, favoriteKey, findLaws, loadLaw, readFavorites, type LawArticle } from '@/lib/udf/laws';

const folder = path.join(process.cwd(), 'public/mevzuat');
const law = (no: string) => LAWS.find((item) => item.no === no)!;
vi.stubGlobal('fetch', async (url: string) => new Response(new Uint8Array(readFileSync(path.join(process.cwd(), 'public', url)))));
afterEach(() => vi.restoreAllMocks());
const labels = (articles: LawArticle[]) => articles.map((article) => article.label);

describe('Kanunlar bölümü', () => {
  it('dizindeki her kanunun metni vardır ve fazladan dosya yoktur', async () => {
    expect(readdirSync(folder).sort()).toEqual(LAWS.map((item) => `${item.no}.gz`).sort());
    for (const item of LAWS) {
      const articles = await loadLaw(item.no);
      expect(articles.length, item.short).toBe(item.count);
      expect(articles.filter((article) => !article.text && !article.gone).map((article) => article.label), item.short).toEqual([]);
      expect(item.name.length, item.short).toBeLessThan(140);
    }
  });

  it('maddelerin tamamı ayrılmıştır, hiçbiri öncekinin içinde kalmamıştır', async () => {
    const last: Record<string, number> = { '6100': 452, '6098': 649, '4721': 1030, '2004': 370, '6102': 1535, '5237': 345, '5271': 335, '4857': 122, '2709': 177 };
    for (const [no, end] of Object.entries(last)) {
      const known = new Set(
        labels(await loadLaw(no)).flatMap((label) => {
          const [, from, to = from] = /^Madde (\d+)(?:-(\d+))?$/.exec(label) ?? [];
          return from ? Array.from({ length: Number(to) - Number(from) + 1 }, (_, index) => Number(from) + index) : [];
        }),
      );
      expect(Math.max(...known), no).toBe(end);
      expect(known.size, no).toBe(end);
    }
    expect(labels(await loadLaw('6098'))).toContain('Geçici Madde 1');
  });

  it('kanunu adıyla, numarasıyla ve madde numarasıyla bulur', () => {
    const find = (query: string) => {
      const { laws, article } = findLaws(query);
      return [laws[0]?.no, article];
    };
    expect(find('HMK 119')).toEqual(['6100', '119']);
    expect(find('hmk m. 119')).toEqual(['6100', '119']);
    expect(find('6098')).toEqual(['6098', '']);
    expect(find('6098 sayılı')).toEqual(['6098', '']);
    expect(find('İİK 150/ı')).toEqual(['2004', '150/ı']);
    expect(find('KAT MÜLKİYETİ')).toEqual(['634', '']);
    expect(find('kira')).toEqual(['6098', '']);
    expect(findLaws('iş kanunu').laws.map((item) => item.short)).not.toContain('KVKK');
    expect(find('olmayan kanun 5')[0]).toBeUndefined();
  });

  it('maddenin yerini bulur', async () => {
    const articles = await loadLaw('6100');
    expect(articles[articleIndex(articles, '119')]!.title).toContain('Dava dilekçesinin içeriği');
    expect(articles[articleIndex(articles, 'geçici 3')]!.label).toBe('Geçici Madde 3');
    const execution = await loadLaw('2004');
    expect(articleIndex(execution, '150/ı')).toBeGreaterThan(0);
    expect(articleIndex(articles, '9999')).toBe(-1);
    expect(articleIndex(articles, 'delil')).toBe(-1);
  });

  it('atıf, kopya ve belge metni aynı maddeyi gösterir', async () => {
    const articles = await loadLaw('6098');
    const article = articles[articleIndex(articles, '49')]!;
    expect(citeArticle(law('6098'), article)).toBe('6098 sayılı TBK m. 49');
    expect(articleText(law('6098'), article)).toMatch(/^6098 sayılı TBK m\. 49 .*\nKusurlu ve hukuka aykırı bir fiille/);
    const blocks = articleBlocks(law('6098'), article);
    expect(blocks).toHaveLength(article.text.split('\n').length + 1);
    expect([blocks[0]!.attrs!.marginTop, blocks.at(-1)!.attrs!.marginBottom]).toEqual(['16px', '16px']);
    expect(JSON.stringify(blocks)).toContain('Kusurlu ve hukuka aykırı bir fiille');
    const rent = articles[articleIndex(articles, '344')]!;
    expect(articleText(law('6098'), rent)).toMatch(/^6098 sayılı TBK m\. 344 \(Belirlenmesi\)\n/);
    const constitution = await loadLaw('2709');
    expect(citeArticle(law('2709'), constitution[articleIndex(constitution, '36')]!)).toBe('Anayasa m. 36');
    expect(constitution[articleIndex(constitution, '35')]!.title).toContain('Mülkiyet hakkı');
  });

  it('her kanun ve madde favoriye eklenebilir, kayıt kanuna ve maddeye geri çözülür', async () => {
    for (const item of LAWS) {
      const keys = [favoriteKey(item), ...(await loadLaw(item.no)).map((article) => favoriteKey(item, article))];
      for (let start = 0; start < keys.length; start += MAX_LAW_FAVORITES)
        expect(personalizationPatch.safeParse({ lawFavorites: keys.slice(start, start + MAX_LAW_FAVORITES) }).success, item.short).toBe(true);
    }
    expect(readFavorites(['6098:Madde 344', '6100', '6098:Geçici Madde 1', '99999', '99999:Madde 1'])).toEqual({
      laws: [law('6100')],
      articles: [{ law: law('6098'), labels: ['Madde 344', 'Geçici Madde 1'] }],
    });
  });

  it('eski veya bozuk favori kaydı diğer tercihleri bozmaz', () => {
    expect(readPersonalization({ about: 'x' }).lawFavorites).toEqual([]);
    expect(readPersonalization({ about: 'x', lawFavorites: ['<b>'] })).toEqual({ ...DEFAULT_PERSONALIZATION, about: 'x' });
  });
});
