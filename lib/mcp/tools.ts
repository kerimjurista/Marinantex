import { articleText, readArticle, readLaws } from '@/lib/mevzuat/articles.server';
import { articleState, articleTitle, cites, goneArticle, lastArticle, lawNote, lawNumber, lawShort, lawUrl, missingArticle } from '@/lib/mevzuat/cite';
import { topicArticles } from '@/lib/mevzuat/topics';
import { LAWS, searchArticles, type Law, type LawArticle } from '@/lib/udf/laws';

// Araçlar yalnız herkese açık kanun metnini okur. Hesap, dosya, müvekkil ve sohbet bilgisine erişmez, kayıt yazmaz.
export type ToolResult = { content: { type: 'text'; text: string }[]; isError: boolean };
type Args = Record<string, unknown>;
type Tool = { name: string; title: string; description: string; inputSchema: object; run: (args: Args) => Promise<ToolResult> };

const say = (text: string): ToolResult => ({ content: [{ type: 'text', text }], isError: false });
const fail = (text: string): ToolResult => ({ content: [{ type: 'text', text }], isError: true });
const word = (value: unknown, most: number) => (typeof value === 'string' && value.trim() && value.length <= most ? value.trim() : null);

const scope = 'HMK, İİK, TBK, İş Kanunu, Kabahatler Kanunu, CMK, İYUK, TCK, TMK, TTK, HUAK, İş Mahkemeleri Kanunu, TKHK';
const outside = 'Bu kanunun metni burada yok. Metni olan kanunlar: ' + scope + '. Resmî kaynak: https://www.mevzuat.gov.tr';

/** "m. 344", "18/A", "ek 1", "Geçici Madde 2" ve "344/1" yazımlarını madde kimliğine çevirir. */
export function articleId(value: string): string | null {
  const text = value.toLocaleLowerCase('tr-TR').replace(/(?:madde|mad|md|m)\.?\s*(?=\d)/u, '').trim();
  const match = /^(?:(ek|geçici)[\s-]+)?(\d{1,4})(?:\s?\/\s?([a-zçğıöşü]{1,2}|\d{1,2}))?$/u.exec(text);
  if (!match) return null;
  // "344/1" birinci fıkradır; maddenin tamamı verilir.
  return (match[1] ? match[1] + '-' : '') + Number(match[2]) + (match[3] && !/\d/.test(match[3]) ? '/' + match[3] : '');
}

const label = (id: string) => id.replace(/^(?:(ek|geçici)-)?(.+)$/u, (_, kind: string | undefined, no: string) => (kind === 'ek' ? 'Ek ' : kind ? 'Geçici ' : '') + 'Madde ' + no);
type Book = { law: Law; articles: LawArticle[] };
let shelf: Promise<{ books: Book[]; keys: Map<LawArticle, [string, string]> }> | undefined;
const library = () =>
  (shelf ??= readLaws().then((laws) => {
    const keys = new Map<LawArticle, [string, string]>();
    const books = laws.flatMap((file) => {
      const law = LAWS.find((item) => item.no === file.no);
      if (!law) return [];
      return [{ law, articles: file.articles.map((row) => {
        const article = { label: label(row.id), title: row.title, text: row.status === 'yürürlükte' ? row.text : '', gone: row.status };
        keys.set(article, [file.no, row.id]);
        return article;
      }) }];
    });
    return { books, keys };
  }));

const text = (description: string, maxLength: number) => ({ type: 'string', description, minLength: 1, maxLength });
export const tools: Tool[] = [
  {
    name: 'kanun_maddesi_getir',
    title: 'Kanun maddesi getir',
    description: 'Türk kanunlarındaki tek bir maddenin tam metnini, iptal notlarını ve resmî kopyanın tarihini verir. Kapsam: ' + scope + '.',
    inputSchema: {
      type: 'object',
      properties: { kanun: text('Kanunun kısaltması, adı veya numarası: "TBK", "İş Kanunu", "6098"', 80), madde: text('Madde numarası: "344", "18/A", "ek 1", "geçici 2"', 30) },
      required: ['kanun', 'madde'],
      additionalProperties: false,
    },
    async run(args) {
      const [name, raw] = [word(args.kanun, 80), word(args.madde, 30)];
      if (!name || !raw) return fail('kanun ve madde alanları dolu birer metin olmalıdır.');
      const no = lawNumber(name);
      if (!no) return fail(outside);
      const id = articleId(raw);
      if (!id) return fail('Madde numarası anlaşılamadı. Örnek: "344", "18/A", "ek 1".');
      const article = await readArticle(no, id);
      if (!article) return fail(articleState(no, id) === 'dış' ? outside : lawShort(no) + ' ' + raw + ': ' + missingArticle + ' Kanunun son maddesi ' + lastArticle(no) + '.');
      return say(article.law + '\n\n' + articleText(article) + '\n\nKaynak: ' + article.url + '\n' + lawNote);
    },
  },
  {
    name: 'kanun_maddelerinde_ara',
    title: 'Kanun maddelerinde ara',
    description: 'Konuya veya sözcüğe göre ilgili kanun maddelerini bulur; her sonuçta madde adı ve metnin başı yer alır. Kapsam: ' + scope + '. Yargı kararlarında arama yapmaz.',
    inputSchema: {
      type: 'object',
      properties: { sorgu: text('Kısa konu veya sözcükler: "kira tespit davası", "ihtiyati tedbir". Kişi adı veya dosya bilgisi gerekmez.', 200), adet: { type: 'integer', minimum: 1, maximum: 20, description: 'En çok kaç sonuç verileceği; verilmezse 8' } },
      required: ['sorgu'],
      additionalProperties: false,
    },
    async run(args) {
      const query = word(args.sorgu, 200);
      const size = args.adet ?? 8;
      if (!query) return fail('sorgu en çok 200 karakterlik dolu bir metin olmalıdır.');
      if (typeof size !== 'number' || !Number.isInteger(size) || size < 1 || size > 20) return fail('adet 1 ile 20 arasında tam sayı olmalıdır.');
      const { books, keys } = await library();
      const ids = [...new Set([...topicArticles(query), ...searchArticles(books, query).map(({ article }) => keys.get(article)!.join(':'))])];
      const rows = (await Promise.all(ids.slice(0, size).map((key) => readArticle(...(key.split(':') as [string, string]))))).filter((row) => row !== null);
      if (!rows.length) return say('Sonuç bulunamadı. Daha az veya başka sözcükle yeniden aranabilir.');
      return say(
        rows.map((row) => row.label + (row.title ? ' · ' + row.title : '') + '\n' + (row.state === 'mülga' ? goneArticle : row.text.length > 300 ? row.text.slice(0, 300).replace(/\s+\S*$/u, '') + ' …' : row.text)).join('\n\n') +
          (ids.length > rows.length ? '\n\nToplam ' + ids.length + ' maddeden ' + rows.length + ' tanesi gösterildi.' : '') + '\n\nMetinler kısaltılmıştır.',
      );
    },
  },
  {
    name: 'kanun_atiflarini_denetle',
    title: 'Kanun atıflarını denetle',
    description: 'Verilen kanun maddesi atıflarının gerçekten var olup olmadığını ve yürürlükte olup olmadığını denetler. Maddenin konuyla ilgili olup olmadığını değerlendirmez; yargı kararı atıflarını denetlemez.',
    inputSchema: {
      type: 'object',
      properties: { atiflar: { type: 'array', minItems: 1, maxItems: 30, items: text('Tek atıf: "TBK m. 347"', 120), description: 'Yalnız atıflar; metnin tamamı gerekmez.' } },
      required: ['atiflar'],
      additionalProperties: false,
    },
    async run(args) {
      const list = args.atiflar;
      if (!Array.isArray(list) || !list.length || list.length > 30 || !list.every((item) => word(item, 120))) return fail('atiflar, her biri en çok 120 karakter olan 1–30 atıflık bir liste olmalıdır.');
      const lines = (list as string[]).flatMap((item) => {
        const found = cites(item);
        if (!found.length) return [item.trim() + ': kanun maddesi atfı olarak okunamadı, denetlenmedi.'];
        return found.map(({ no, article, state }) => articleTitle(no, article) + ': ' + (state === 'var' ? 'var, yürürlükte.' : state === 'mülga' ? goneArticle : state === 'yok' ? missingArticle : 'metni burada yok, denetlenemedi. Resmî kaynak: ' + lawUrl(no)));
      });
      return say(lines.join('\n') + '\n\nBir maddenin var olması, atfın o konuda doğru olduğunu göstermez.');
    },
  },
];
export const toolList = tools.map(({ name, title, description, inputSchema }) => ({
  name, title, description, inputSchema,
  annotations: { title, readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
}));
