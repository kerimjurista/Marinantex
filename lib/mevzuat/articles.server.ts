import type { Source } from '@/lib/hukuk-ai/context';
import { todayKey } from '@/lib/date';
import { articleState, articleTitle, cites, goneArticle, lastArticle, lawNote, lawShort, missingArticle, oldText, onlyArticles, outdated, staleText } from './cite';
import { lawRule } from '@/lib/hukuk-ai/guard';
import { figures } from '@/lib/hukuk-ai/plain';
import { branchSigns, foreignArticles, lawGap, mediation, topicArticles, type Branch } from './topics';

// Kanun metinleri yalnız sunucuda okunur; bu dosya istemci bileşenlerinden çağrılmaz.
/** İleri tarihte yürürlüğe giren iptal kararı; not, resmî kopyadaki dipnotun aynısıdır. */
export type Annulment = { date: string; note: string };
type Row = { id: string; label: string; title: string; status: string; text: string; notes: string[]; copy?: string; old?: string; annulments?: Annulment[] };
type Law = { no: string; short: string; name: string; copy: string; url: string; articles: Row[] };
const files: Record<string, () => Promise<unknown>> = {
  6100: () => import('./data/6100.json'),
  2004: () => import('./data/2004.json'),
  6098: () => import('./data/6098.json'),
  4857: () => import('./data/4857.json'),
  5326: () => import('./data/5326.json'),
  5271: () => import('./data/5271.json'),
  2577: () => import('./data/2577.json'),
  5237: () => import('./data/5237.json'),
  4721: () => import('./data/4721.json'),
  6102: () => import('./data/6102.json'),
  6325: () => import('./data/6325.json'),
  7036: () => import('./data/7036.json'),
  6502: () => import('./data/6502.json'),
  1475: () => import('./data/1475.json'),
};
const loaded = new Map<string, Promise<Law>>();
function load(no: string): Promise<Law> | null {
  if (!Object.hasOwn(files, no)) return null;
  if (!loaded.has(no)) loaded.set(no, files[no]().then((file) => ((file as { default?: Law }).default ?? file) as Law));
  return loaded.get(no)!;
}
export type Article = { law: string; no: string; article: string; label: string; title: string; text: string; state: 'var' | 'mülga'; status: string; copy: string; url: string; notes: string[]; old?: string; annulments?: Annulment[] };
/** Kanun veride yoksa veya madde bulunamazsa null döner. */
export async function readArticle(no: string, article: string): Promise<Article | null> {
  const law = await load(no);
  const row = law?.articles.find((item) => item.id === article);
  if (!law || !row) return null;
  return { law: law.name, no, article, label: articleTitle(no, article), title: row.title, text: row.text, state: row.status === 'yürürlükte' ? 'var' : 'mülga', status: row.status, copy: row.copy ?? law.copy, url: law.url, notes: row.notes, ...(row.old && { old: row.old }), ...(row.annulments && { annulments: row.annulments }) };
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
    if (row.state === 'mülga') return [head, 'Bu madde yürürlükte değil.', ...row.notes.slice(row.notes.findLastIndex((note) => /^\((?:Mülga|İptal)/u.test(note))), ...(row.old ? ['**' + oldText + '**', ...row.old.split('\n')] : [])].join('\n\n');
    const limits = annulled(row.notes);
    return [head, ...(stale(row) ? ['**' + staleText + '**'] : []), ...row.text.split('\n'), ...limits.map((note) => 'Not: ' + note), 'Kopya tarihi: ' + day(row.copy)].join('\n\n');
  });
  const shown = rows.filter((row): row is Article => !!row);
  return { answer: parts.join('\n\n') + (shown.length ? '\n\n' + lawNote : ''), sources: shown.map(brief) };
}

/** Anayasa Mahkemesi kararıyla kapsamı daralan maddelerde not, metnin ayrılmaz parçası gibi verilir. */
const annulled = (notes: string[]) => notes.filter((note) => !note.startsWith('(') && /iptal (?:edilmiştir|edilmiş olup)|iptaline karar/u.test(note));
const stale = (row: Article) => outdated(row.annulments, row.copy, todayKey());
const brief = (row: Article): Source => ({ title: row.label, url: row.url, snippet: row.text.length > 260 ? row.text.slice(0, 260).replace(/\s+\S*$/, '') + ' …' : row.text || goneArticle });

/** Yedek sağlayıcıya belge ve geçmiş gitmez; yalnız soru ve herkese açık madde metni gider. */
export const backupPrompt = (question: string, law: Source[]) =>
  law.length ? question + '\n\n' + lawRule + '\nMadde metinleri:\n' + law.map((item) => item.title + '\n' + item.snippet).join('\n\n') : question;

const most = 6;
const total = 9000;
const each = 3000;
export const clipped = '… (Metin burada kırpıldı; maddenin tamamı verilmedi.)';
function clip(text: string, size: number) {
  if (text.length <= size) return text;
  const part = text.slice(0, Math.max(0, size - clipped.length - 1));
  const stop = Math.max(part.lastIndexOf('\n'), part.lastIndexOf('. ') + 1);
  return part.slice(0, stop > part.length / 2 ? stop : part.length).trimEnd() + ' ' + clipped;
}
const lower = (text: string) => text.toLocaleLowerCase('tr-TR').replaceAll('i̇', 'i').replaceAll('â', 'a').replaceAll('î', 'i').replaceAll('û', 'u');
// Her soruda geçebilen sözcükler konu göstermez.
const common = new Set(['hangi', 'nasıl', 'neler', 'nedir', 'nered', 'karşı', 'karar', 'mahke', 'madde', 'kanun', 'dava', 'davas', 'davay', 'sonra', 'önce', 'içind', 'kadar', 'gerek', 'yapıl', 'yapma', 'yapar', 'olara', 'olan', 'olur', 'için', 'göre', 'veya', 'ayrıc', 'şekil', 'hakkı', 'hukuk', 'uygul', 'edili', 'veril', 'soru', 'durum', 'açılı', 'açmak', 'süres', 'süre', 'süred', 'kişi', 'taraf']);
/** Sözcüklerin ilk beş harfi; Türkçe ekler karşılaştırmayı bozmaz. */
const stems = (text: string) => new Set((lower(text).match(/\p{L}{4,}/gu) ?? []).map((word) => word.slice(0, 5)).filter((word) => !common.has(word)));
const shared = (a: Set<string>, b: Set<string>) => [...a].filter((word) => b.has(word)).length;

/** Sorunun aradığı bilgiyi maddede başka sözcükle yazan kurallar: "kanun yolu" sorusunun yanıtı "istinaf" fıkrasındadır. */
const hints: [RegExp, RegExp, number][] = [
  [/kanun yol|itiraz|istinaf|temyiz|başvur|merci|nereye/u, /istinaf|temyiz|itiraz|kanun yol/u, 2],
  [/süre|kaç gün|kaç hafta|kaç ay|ne zaman|ne kadar zaman/u, /(?:gün|hafta|ay|yıl)(?:dır|dir|lık|lik)?(?: iç| geç|\P{L}|$)/u, 2],
  [/hükmün açıklan|(?<!\p{L})hagb(?!\p{L})/u, /geri bırakılması karar/u, 0.5],
  [/arabulu/u, /arabulu/u, 1],
  [/kıdem/u, /her geçen tam yıl|atıfları, 4857|mevduata uygulanan en yüksek faiz|son ücret üzerinden/u, 9],
];
/** 4857 sayılı Kanunun geçici 1. maddesinin ikinci fıkrası; not olmadan eski madde numaraları dilekçeye geçerdi. */
const oldNumbers = 'Not: Kıdem tazminatı maddesindeki 16, 17 ve 26. madde atıfları, 4857 sayılı Kanunun 24, 25 ve 32. maddelerine yapılmış sayılır (İş Kanunu geçici m. 1).';
/** Uzun maddede baştan kesmek yerine soruyla ilgili fıkralar numaralarıyla ve kanundaki sırasıyla seçilir. */
function relevant(text: string, size: number, question: string) {
  if (text.length <= size) return text;
  // Fıkralar "(1)" biçimindeyse içteki "1." listesi fıkra değildir.
  // 1475 s. K. m. 14'te fıkralar numarasızdır: hak kazanma bentleri tek parça, kalan her paragraf ayrı fıkradır.
  const first = /^Bu Kanuna tabi işçilerin hizmet akitlerinin:[\s\S]*?ödeme yapılır\.\n/u.exec(text)?.[0];
  const parts = first ? [first.trimEnd(), ...text.slice(first.length).split('\n')] : text.split(/^\(\d+\) /mu.test(text) ? /\n(?=\(\d+\) )/u : /\n(?=\d+\. )/u);
  if (parts.length < 2) return clip(text, size);
  const ask = lower(question);
  const words = stems(question);
  const scored = parts.map((part, at) => {
    const value = lower(part);
    const own = [...words].filter((word) => value.includes(word));
    // Her fıkrada geçen sözcük ayırt edici değildir.
    const rare = own.reduce((sum, word) => sum + 1 / parts.filter((other) => lower(other).includes(word)).length, 0);
    return { part, at, score: hints.reduce((sum, [asked, said, weight]) => (asked.test(ask) && said.test(value) ? sum + weight : sum), rare) };
  });
  if (!scored.some(({ score }) => score > 0)) return clip(text, size);
  const number = (part: string) => /^\(?(\d+)[.)]/u.exec(part)?.[1];
  const room = size - clipped.length - 160;
  const chosen: typeof scored = [];
  let used = 0;
  for (const item of [...scored].sort((a, b) => b.score - a.score || a.at - b.at)) {
    const length = item.part.length + 1;
    if (used + length <= room) chosen.push(item);
    else if (!chosen.length) chosen.push({ ...item, part: clip(item.part, room) });
    else continue;
    used += Math.min(length, room);
  }
  chosen.sort((a, b) => a.at - b.at);
  const left = scored.filter(({ at }) => !chosen.some((item) => item.at === at)).map(({ part }) => number(part)).filter(Boolean);
  return chosen.map(({ part }) => part).join('\n') + (left.length ? '\n(Bu maddenin burada yer almayan fıkraları: ' + left.join(', ') + '.)' : '') + ' ' + clipped;
}

type Past = { question: string; answer: string };
// Yeni soru bunlardan önceki sohbette geçmeyen birini anıyorsa konu değişmiştir.
const subjects = [/(?<!\p{L})kira(?!z)|tahliye/u, /boşan|nafaka|velayet|evlilik/u, /miras|vasiyet|tenkis/u, /tüketici|ayıplı/u, /tapu|kadastro|kamulaştır/u, /marka|patent|telif/u, /(?<!\p{L})(?:çek|bono|poliçe|senet)(?!\p{L})|kambiyo/u, /işçi|işveren|işe iade|kıdem/u, /şirket|ortaklık|genel kurul/u, /(?<!\p{L})(?:icra|haciz|iflas)/u, /sanı[kğ]|suç|hapis|savcı|tutuk|beraat/u, /trafik|araç|kaza/u, /vergi|gümrük/u, /memur|idare|danıştay/u, /sigorta|sgk/u, /vekalet|avukat/u, /kişisel veri|kvkk/u];
const followUp = /^(?:peki|ya|ama|ancak|öyleyse|o zaman|o halde|bu durumda|bunun|bunu|buna|bunda|bu süre|bu karar|bu dava|bu tutar)(?!\p{L})|(?<!\p{L})(?:bu süre|bu karar|bu dava|o süre|aynı durum|yukarıda)\p{L}*|daha (?:uzun|ayrıntılı|kısa|açık)|devam et|örnek ver|ayrıntılandır/u;
function related(question: string, past: Past) {
  const before = lower(past.question + '\n' + past.answer);
  const value = lower(question);
  if (subjects.some((subject) => subject.test(value) && !subject.test(before))) return false;
  const [now, then] = [branchSigns(question), branchSigns(past.question)];
  if (now.length && then.length && !now.some((branch) => then.includes(branch))) return false;
  // İş, ceza, idare ve icra sözcükleri tek başına aynı konuyu gösterir; "hukuk" göstermez.
  if (now.some((branch) => branch !== 'Hukuk' && then.includes(branch))) return true;
  const words = stems(question);
  return followUp.test(value.trim()) || shared(words, stems(past.question)) > 0 || shared(words, stems(past.answer)) > 1;
}
/** Maddesi bulunamayan takip sorusunda, aynı sohbetin maddesi bulunan son sorusu; konu değiştiyse null. */
function carried(question: string, history: Past[], branch: Branch): string | null {
  if (cites(question).length || topicArticles(question, '', branch).length || lawGap(question)) return null;
  let current = question;
  for (const past of history.slice(-4).reverse()) {
    if (!related(current, past)) return null;
    if (cites(past.question).some((item) => item.state === 'var') || topicArticles(past.question, '', branch).length) return past.question;
    current = past.question;
  }
  return null;
}

/** Atıfın geçtiği cümle ile madde metni aynı konudan ve aynı süreden söz ediyor mu? */
function agrees(sentence: string, row: Article) {
  const said = figures(sentence.replace(/\([^)]*\)/gu, ' '));
  const written = new Set(figures(row.text).map(({ key }) => key));
  if (said.length && !said.some(({ key }) => written.has(key))) return false;
  return shared(stems(sentence), stems(row.title + ' ' + row.text)) >= 2;
}
const doubt = /\s*\((?:[^()\n]{0,30}\s)?teyit edilmeli\p{L}*[^()\n]{0,40}\)/giu;
/**
 * "(teyit edilmeli)" notu, metni sistemde olan ve cümleyle uyuşan maddeden kalkar.
 * Uyuşmayan veya metni olmayan maddede bir kez kalır; maddeye bağlı olmayan nota dokunulmaz.
 */
export async function settleNotes(answer: string): Promise<string> {
  const notes = [...answer.matchAll(doubt)];
  if (!notes.length) return answer;
  const found = cites(answer);
  const seen = new Set<string>();
  const cut: [number, number][] = [];
  for (const note of notes) {
    const item = found.filter(({ at, label }) => at + label.length <= note.index && !/\n/.test(answer.slice(at, note.index)) && note.index - at - label.length <= 80).at(-1);
    if (!item) continue;
    const key = item.no + ':' + item.article;
    const start = Math.max(answer.lastIndexOf('\n', item.at), answer.slice(0, item.at).search(/[.!?]\s+(?=\p{Lu}[^.!?]*$)/u)) + 1;
    const row = item.state === 'var' ? await readArticle(item.no, item.article) : null;
    const rest = answer.slice(note.index + note[0].length);
    const end = /[.!?](?:\s|$)|\n/u.exec(rest)?.index ?? rest.length;
    if ((row && agrees(answer.slice(start, note.index) + rest.slice(0, end), row)) || seen.has(key)) cut.push([note.index, note.index + note[0].length]);
    seen.add(key);
  }
  return cut.reverse().reduce((text, [from, to]) => text.slice(0, from) + text.slice(to), answer);
}
/**
 * Soruda veya belgede açıkça geçen maddeler ile elle eşlenmiş konuların maddeleri.
 * Maddesi bulunamayan takip sorusu, konu değişmediyse önceki sorunun maddelerini kullanır.
 * law: modele giden metin; sources: yanıtla birlikte gösterilen kısa kesit.
 */
export async function lawContext(asked: string, doc = '', branch: Branch = 'Otomatik', history: Past[] = []): Promise<{ law: Source[]; sources: Source[] }> {
  const before = doc ? null : carried(asked, history, branch);
  const question = before ?? asked;
  const named = (text: string) => cites(text).filter((item) => item.state === 'var').map((item) => item.no + ':' + item.article);
  const foreign = foreignArticles(question, doc);
  const topics = topicArticles(question, doc, branch);
  // Ödeme emrinde takip türünün maddeleri sınıra takılmasın diye önce gelir; belgenin andığı başka usul alınmaz.
  const orders = topics.filter((key) => key.startsWith('2004:'));
  const found = [...new Set([...named(question).slice(0, most - Math.min(orders.length, 3)), ...orders, ...named(question), ...named(doc).filter((key) => !foreign.includes(key)), ...topics])];
  // Dava şartı arabuluculuk maddesi, konu maddeleri çoğalınca sınırın dışında kalmasın.
  const first = mediation(question, doc).map(({ law }) => law).filter((key) => !found.slice(0, most).includes(key));
  const wanted = [...found.slice(0, most - first.length), ...first];
  const rows = (await Promise.all(wanted.map((key) => readArticle(...(key.split(':') as [string, string]))))).filter((row): row is Article => row?.state === 'var');
  let left = total;
  const law: Source[] = [];
  for (const row of rows) {
    if (left < 300) break;
    const text = relevant([row.text, ...annulled(row.notes).map((note) => 'Not: ' + note), ...(stale(row) ? ['Not: ' + staleText] : []), ...(row.no === '1475' ? [oldNumbers] : [])].join('\n'), Math.min(each, left), before ? asked + '\n' + before : question + '\n' + doc.slice(0, 1500));
    left -= text.length;
    law.push({ title: row.label + (row.title ? ' — ' + row.title : '') + ' (kopya tarihi ' + day(row.copy) + ')', url: row.url, snippet: text });
  }
  return { law, sources: rows.slice(0, law.length).map(brief) };
}
