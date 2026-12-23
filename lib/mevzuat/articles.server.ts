import type { Source } from '@/lib/hukuk-ai/context';
import { articleState, articleTitle, cites, goneArticle, lastArticle, lawNote, lawShort, missingArticle, type Cite } from './cite';
import { lawRule } from '@/lib/hukuk-ai/guard';
import { topicArticles } from './topics';

// Kanun metinleri yalnız sunucuda okunur; bu dosya istemci bileşenlerinden çağrılmaz.
type Row = { id: string; label: string; title: string; status: string; text: string; notes: string[]; copy?: string };
type Law = { no: string; short: string; name: string; copy: string; url: string; articles: Row[] };
const files: Record<string, () => Promise<unknown>> = {
  6100: () => import('./data/6100.json'),
  2004: () => import('./data/2004.json'),
  6098: () => import('./data/6098.json'),
  4857: () => import('./data/4857.json'),
  5326: () => import('./data/5326.json'),
  5271: () => import('./data/5271.json'),
};
const loaded = new Map<string, Promise<Law>>();
function load(no: string): Promise<Law> | null {
  if (!Object.hasOwn(files, no)) return null;
  if (!loaded.has(no)) loaded.set(no, files[no]().then((file) => ((file as { default?: Law }).default ?? file) as Law));
  return loaded.get(no)!;
}
export type Article = { law: string; no: string; article: string; label: string; title: string; text: string; state: 'var' | 'mülga'; status: string; copy: string; url: string; notes: string[] };
/** Kanun veride yoksa veya madde bulunamazsa null döner. */
export async function readArticle(no: string, article: string): Promise<Article | null> {
  const law = await load(no);
  const row = law?.articles.find((item) => item.id === article);
  if (!law || !row) return null;
  return { law: law.name, no, article, label: articleTitle(no, article), title: row.title, text: row.text, state: row.status === 'yürürlükte' ? 'var' : 'mülga', status: row.status, copy: row.copy ?? law.copy, url: law.url, notes: row.notes };
}

/** Panelin istediği tek madde. Bilgi herkese açık kanun metnidir; oturum kuralları middleware'de aynen kalır. */
export async function articleResponse(request: Request): Promise<Response> {
  const headers = { 'Cache-Control': 'private, no-store' };
  const params = new URL(request.url).searchParams;
  const [no, id] = [params.get('kanun') ?? '', params.get('madde') ?? ''];
  if (!/^\d{4}$/.test(no) || !/^(?:(?:ek|geçici)-)?\d{1,4}(?:\/[a-zçğıöşü]{1,2})?$/u.test(id)) return Response.json({ error: 'Madde numarasını kontrol edin.' }, { status: 400, headers });
  const article = await readArticle(no, id);
  return article ? Response.json({ article }, { headers }) : Response.json({ error: articleState(no, id) === 'dış' ? 'Bu kanunun metni sistemde yok.' : missingArticle }, { status: 404, headers });
}

const day = (value: string) => value.split('-').reverse().join('.');
const filler =
  /^(?:(?:ne|neler|nedir|neyi|der|diyor|diyo|demek|denir|yazar|yazıyor|söyler|söylüyor|düzenler|düzenliyor|içerir|içeriyor|madde|maddesi|maddeyi|maddesini|metni|metnini|metin|tam|içeriği|içeriğini|hükmü|hükmünü|göster|gösterir|misin|mısın|getir|aç|oku|yaz|ver|bana|bul|lütfen|kanun|kanunu|kanununun|sayılı|\d{4}|peki|ya|ve|ile)(?:$|\s+))*$/u;
/** "TBK 347 ne diyor?" gibi yalnız madde soran soru; yorum istenen soru değildir. */
export function onlyArticles(question: string): Cite[] {
  const found = cites(question);
  if (!found.length || found.length > 3 || found.some((item) => item.state === 'dış')) return [];
  let rest = question;
  for (const item of found) rest = rest.replace(item.label, ' ');
  // "347. maddesinin birinci fıkrası ne diyor" yine yalnız maddeyi sorar.
  rest = rest.toLocaleLowerCase('tr-TR').replace(/(?:birinci|ikinci|üçüncü|dördüncü|beşinci|son|\d+\.)\s+fıkra\p{L}*/gu, ' ').replace(/['’](?:de|da|te|ta|nin|nın|nun|nün|yi|yı|yu|yü|in|ın|un|ün|i|ı|u|ü)(?!\p{L})/gu, ' ').replace(/[^\p{L}\d]+/gu, ' ').trim();
  return filler.test(rest) ? found : [];
}
/** Yapay zekâya gitmeden verilen madde yanıtı; soru başka bir şey de istiyorsa null. */
export async function articleAnswer(question: string): Promise<{ answer: string; sources: Source[] } | null> {
  const found = onlyArticles(question);
  if (!found.length) return null;
  const unique = [...new Map(found.map((item) => [item.no + ':' + item.article, item])).values()];
  const rows = await Promise.all(unique.map((item) => readArticle(item.no, item.article)));
  const parts = rows.map((row, i) => {
    const name = articleTitle(unique[i].no, unique[i].article);
    // Madde adı atıf biçiminde yazılmaz; yoksa aynı uyarı bir kez de etiket olarak çıkardı.
    if (!row) return lawShort(unique[i].no) + ' için sorulan numara ' + unique[i].article + ': ' + missingArticle + ' Kanunun son maddesi ' + lastArticle(unique[i].no) + '.';
    const head = '**' + name + '**' + (row.title ? ' · ' + row.title : '');
    if (row.state === 'mülga') return [head, 'Bu madde yürürlükte değil.', ...row.notes.slice(row.notes.findLastIndex((note) => /^\((?:Mülga|İptal)/u.test(note)))].join('\n\n');
    const limits = annulled(row.notes);
    return [head, ...row.text.split('\n'), ...limits.map((note) => 'Not: ' + note), 'Kopya tarihi: ' + day(row.copy)].join('\n\n');
  });
  const shown = rows.filter((row): row is Article => !!row);
  return { answer: parts.join('\n\n') + (shown.length ? '\n\n' + lawNote : ''), sources: shown.map(brief) };
}

/** Anayasa Mahkemesi kararıyla kapsamı daralan maddelerde not, metnin ayrılmaz parçası gibi verilir. */
const annulled = (notes: string[]) => notes.filter((note) => !note.startsWith('(') && /iptal (?:edilmiştir|edilmiş olup)|iptaline karar/u.test(note));
const brief = (row: Article): Source => ({ title: row.label, url: row.url, snippet: row.text.length > 260 ? row.text.slice(0, 260).replace(/\s+\S*$/, '') + ' …' : row.text || goneArticle });

/** Yedek sağlayıcıya belge ve geçmiş gitmez; yalnız soru ve herkese açık madde metni gider. */
export const backupPrompt = (question: string, law: Source[]) =>
  law.length ? question + '\n\n' + lawRule + '\nMadde metinleri:\n' + law.map((item) => item.title + '\n' + item.snippet).join('\n\n') : question;

const most = 5;
const total = 9000;
const each = 3000;
export const clipped = '… (Metin burada kırpıldı; maddenin tamamı verilmedi.)';
function clip(text: string, size: number) {
  if (text.length <= size) return text;
  const part = text.slice(0, Math.max(0, size - clipped.length - 1));
  const stop = Math.max(part.lastIndexOf('\n'), part.lastIndexOf('. ') + 1);
  return part.slice(0, stop > part.length / 2 ? stop : part.length).trimEnd() + ' ' + clipped;
}
/**
 * Soruda veya belgede açıkça geçen maddeler ile elle eşlenmiş konuların maddeleri.
 * law: modele giden metin; sources: yanıtla birlikte gösterilen kısa kesit.
 */
export async function lawContext(question: string, doc = ''): Promise<{ law: Source[]; sources: Source[] }> {
  const named = (text: string) => cites(text).filter((item) => item.state === 'var').map((item) => item.no + ':' + item.article);
  const wanted = [...new Set([...named(question), ...named(doc), ...topicArticles(question), ...topicArticles(doc.slice(0, 6000))])].slice(0, most);
  const rows = (await Promise.all(wanted.map((key) => readArticle(...(key.split(':') as [string, string]))))).filter((row): row is Article => row?.state === 'var');
  let left = total;
  const law: Source[] = [];
  for (const row of rows) {
    if (left < 300) break;
    const text = clip([row.text, ...annulled(row.notes).map((note) => 'Not: ' + note)].join('\n'), Math.min(each, left));
    left -= text.length;
    law.push({ title: row.label + (row.title ? ' — ' + row.title : '') + ' (kopya tarihi ' + day(row.copy) + ')', url: row.url, snippet: text });
  }
  return { law, sources: rows.slice(0, law.length).map(brief) };
}
