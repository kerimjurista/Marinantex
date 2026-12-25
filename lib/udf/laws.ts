import type { JSONContent } from '@tiptap/react';
import index from './laws.json';

/** Kanunların küçük dizini; metinler `public/mevzuat` içindedir ve ancak kanun açılınca indirilir. */
export type Law = { no: string; short: string; name: string; group: string; also?: string; day: string; url: string; count: number };
export const LAWS: readonly Law[] = index;
export const LAW_GROUPS: readonly string[] = [...new Set(LAWS.map((law) => law.group))];

/** `text` boşsa madde yürürlükte değildir, nedeni `gone` alanındadır. */
export type LawArticle = { label: string; title: string; text: string; gone: string };

export const foldLaw = (text: string) =>
  text.toLocaleLowerCase('tr-TR').replace(/[âîû]/g, (letter) => ({ â: 'a', î: 'i', û: 'u' })[letter] ?? letter).replace(/[’']/g, '').replace(/\s+/g, ' ').trim();

const loaded = new Map<string, Promise<LawArticle[]>>();
async function download(no: string): Promise<LawArticle[]> {
  const response = await fetch(`/mevzuat/${no}.gz`);
  if (!response.ok) throw new Error(`Kanun açılamadı: ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  // Sunucu dosyayı kendisi açıp gönderdiyse yeniden açılmaz.
  const packed = bytes[0] === 0x1f && bytes[1] === 0x8b;
  const text = packed ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text() : new TextDecoder().decode(bytes);
  return (JSON.parse(text) as string[][]).map(([label = '', title = '', body = '', gone = '']) => ({ label, title, text: body, gone }));
}
/** Bir kez açılan kanun sekme kapanana dek yeniden indirilmez. */
export function loadLaw(no: string): Promise<LawArticle[]> {
  const known = loaded.get(no);
  if (known) return known;
  const next = download(no);
  loaded.set(no, next);
  next.catch(() => loaded.delete(no));
  return next;
}

/** "HMK 119", "6098 m. 344" ve "TBK md 12/1" gibi aramalarda kanun sözünü madde numarasından ayırır. */
export function splitLawQuery(query: string): { words: string; article: string } {
  const text = foldLaw(query);
  const match = /^(.*?)(?:^|\s)(?:(?:m|md|madde)\.?\s*)?((?:(?:ek|geçici)\s+){0,2}(?:(?:m|md|madde)\.?\s*)?\d{1,4}(?:\/[a-zçğıöşü]{1,2}(?![a-zçğıöşü]))?)(?:\/\d+)?$/u.exec(text);
  const before = match?.[1]?.trim() ?? '';
  if (!match || !before || /\bsayılı$/.test(before)) return { words: text, article: '' };
  return { words: before, article: match[2]!.replace(/(?:m|md|madde)\.?\s*(?=\d)/, '') };
}

export function findLaws(query: string): { laws: Law[]; article: string } {
  const search = (words: string) => {
    const parts = words.split(' ').filter((part) => part && part !== 'sayılı');
    const exact = LAWS.filter((law) => foldLaw(law.short) === words || law.no === words);
    return exact.length ? exact : LAWS.filter((law) => parts.every((part) => ` ${foldLaw(`${law.no} ${law.short} ${law.name} ${law.also ?? ''}`)}`.includes(` ${part}`)));
  };
  const whole = search(foldLaw(query));
  if (whole.length) return { laws: whole, article: '' };
  const { words, article } = splitLawQuery(query);
  return { laws: article ? search(words) : [], article };
}

/** Yıldızlı kayıt: bütün kanun için "6098", tek madde için "6098:Madde 344". */
export const favoriteKey = (law: Law, article?: LawArticle) => (article ? `${law.no}:${article.label}` : law.no);

export type FavoriteArticles = { law: Law; labels: string[] };
/** Kayıtları kanunlara ve maddelere ayırır; listeden kalkmış kanunlar atlanır. */
export function readFavorites(keys: readonly string[]): { laws: Law[]; articles: FavoriteArticles[] } {
  const laws = keys.flatMap((key) => LAWS.find((law) => law.no === key) ?? []);
  const articles: FavoriteArticles[] = [];
  for (const key of keys) {
    const at = key.indexOf(':');
    const law = at > 0 && LAWS.find((item) => item.no === key.slice(0, at));
    if (!law) continue;
    const group = articles.find((item) => item.law === law);
    if (group) group.labels.push(key.slice(at + 1));
    else articles.push({ law, labels: [key.slice(at + 1)] });
  }
  return { laws, articles };
}

/** "119", "18/b", "ek 2" ve "geçici 1" yazımlarının listedeki yeri; bulunmazsa -1. */
export function articleIndex(articles: readonly LawArticle[], query: string): number {
  const match = /^(?:(ek geçici|ek|geçici) )?(?:(?:m|md|madde)\.? ?)?(\d+(?:\/[a-zçğıöşü]{1,2})?)$/u.exec(foldLaw(query));
  if (!match) return -1;
  const wanted = `${match[1] ? `${match[1]} ` : ''}madde ${match[2]}`;
  return articles.findIndex((article) => foldLaw(article.label) === wanted);
}

const number = (article: LawArticle) => article.label.replace(/^((?:Ek )?(?:Geçici )?)Madde /, (_, kind: string) => (kind ? `${kind.toLocaleLowerCase('tr-TR')}m. ` : 'm. '));
/** "6100 sayılı HMK m. 119" */
export const citeArticle = (law: Law, article: LawArticle) => (law.no === '2709' ? `Anayasa ${number(article)}` : `${law.no} sayılı ${law.short} ${number(article)}`);
/** "IV. Özel hayat / A. Özel hayatın gizliliği" → "Özel hayatın gizliliği" */
const heading = (title: string) => (title.split(' / ').at(-1) ?? '').replace(/^(?:[IVXL]+|[A-ZÇĞİÖŞÜ]|[a-zçğıöşü]|\d+)[.)] ?/u, '');
const headline = (law: Law, article: LawArticle) => citeArticle(law, article) + (heading(article.title) ? ` (${heading(article.title)})` : '');

export const articleText = (law: Law, article: LawArticle) => `${headline(law, article)}\n${article.text}`;
/** Belgeye eklenen hâli: kalın başlık ve içeriden başlayan fıkralar; üstteki ve alttaki yazıdan 12 punto ayrılır. */
export function articleBlocks(law: Law, article: LawArticle): JSONContent[] {
  const lines = article.text.split('\n');
  return [
    { type: 'paragraph', attrs: { textAlign: 'justify', marginTop: '16px', marginBottom: '8px' }, content: [{ type: 'text', text: headline(law, article), marks: [{ type: 'bold' }] }] },
    ...lines.map((text, index) => ({
      type: 'paragraph',
      attrs: { textAlign: 'justify', marginLeft: '38px', marginBottom: index === lines.length - 1 ? '16px' : '8px' },
      content: [{ type: 'text', text }],
    })),
  ];
}

export type ArticleHit = { law: Law; article: LawArticle };
/** Açılmış kanunların bütün maddelerinde arar. "HMK 119" gibi yazımda o maddeyi, diğerinde bütün sözcükleri geçen maddeleri verir. */
export function searchArticles(books: readonly { law: Law; articles: readonly LawArticle[] }[], query: string): ArticleHit[] {
  const named = findLaws(query);
  if (named.article) {
    const exact = books.filter(({ law }) => named.laws.includes(law)).flatMap(({ law, articles }) => {
      const article = articles[articleIndex(articles, named.article)];
      return article ? [{ law, article }] : [];
    });
    if (exact.length) return exact;
  }
  const words = foldLaw(query).split(' ').filter((word) => word.length > 1);
  if (!words.length) return [];
  const bare = (text: string) => ` ${foldLaw(text).replace(/[^\p{L}\d]+/gu, ' ')}`;
  const hits = books.flatMap(({ law, articles }) =>
    articles.filter((article) => article.text).flatMap((article) => {
      const title = bare(article.title);
      const text = title + bare(article.text);
      if (!words.every((word) => text.includes(` ${word}`))) return [];
      // Başlığında geçen madde ve sözcüklerin yan yana geçtiği madde önce gelir.
      return [{ law, article, rank: words.filter((word) => title.includes(` ${word}`)).length * 2 + (text.includes(` ${words.join(' ')}`) ? 1 : 0) }];
    }),
  );
  return hits.sort((a, b) => b.rank - a.rank).map(({ law, article }) => ({ law, article }));
}
