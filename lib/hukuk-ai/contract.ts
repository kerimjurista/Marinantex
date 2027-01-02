import { cites } from '@/lib/mevzuat/cite';
import { sanitizeCitations, unverified } from './guard';

/** Sözleşme inceleme tablosunun sütunları. */
export const columns = ['Madde', 'Risk', 'Neden', 'Önerilen metin'] as const;
export type Row = [clause: string, risk: string, reason: string, proposal: string];
const fields = ['madde', 'risk', 'neden', 'onerilenMetin'] as const;
export const contractSchema = {
  type: 'OBJECT',
  required: ['yanit', 'maddeler'],
  properties: {
    yanit: { type: 'STRING' },
    maddeler: { type: 'ARRAY', items: { type: 'OBJECT', required: [...fields], properties: Object.fromEntries(fields.map((name) => [name, { type: 'STRING' }])) } },
  },
};
export const contractInstructions =
  'Sözleşmeyi maddelerine göre incele ve yalnız şu JSON nesnesini döndür: {"yanit": "...", "maddeler": [{"madde": "...", "risk": "...", "neden": "...", "onerilenMetin": "..."}]}. ' +
  'maddeler: riskli veya eksik her hüküm için bir satır, önem sırasıyla. madde alanına sözleşmedeki madde numarasını sözleşmede yazdığı gibi yaz (örnek: Madde 5, 5.2); numarası olmayan hükümde hükmün başlığını, sözleşmede hiç bulunmayan hükümde “Eksik hüküm” yaz, numara uydurma. ' +
  'risk: düzey ve kısa ad (örnek: Yüksek – tek taraflı fesih). neden: riskin dayanağı ve olası etkisi, en çok üç cümle. onerilenMetin: sözleşmeye doğrudan konulabilecek hüküm metni; bilinmeyen değer için [TUTAR], [TARİH], [SÜRE] gibi boşluk bırak. Kanunda sınır varsa boşluk bırakma, kanundaki süreyi veya tutarı yaz (örnek: üç aylık kira bedeli). Hükmün kanuna uygun hâli yoksa “Bu hüküm sözleşmeden çıkarılmalıdır.” yaz. ' +
  'yanit: en çok üç cümlelik genel değerlendirme; yalnız maddeler listesinde yer verdiğin sorunları an. Dayandığın hüküm yalnız belli bir sözleşme türünde geçerliyse (örnek: konut ve çatılı işyeri kirası) ve tür metinden anlaşılmıyorsa bunu koşul olarak yaz. Kullanıcı yalnız belirli bir şey soruyorsa cevabı yanit alanına yaz ve maddeler listesini boş bırak. Kullanıcı hangi tarafı temsil ettiğini yazmışsa riskleri o tarafın yararına değerlendir ve öneriyi ona göre kur; yazmamışsa neden alanında hükmün hangi taraf için riskli olduğunu belirt. ' +
  'Sırayla şunlara bak: kanunun emredici hükmüne aykırılık ve geçerlilik şekli; bedel, artış ve ödeme günü; süre, yenileme ve fesih; ceza koşulu ve sorumluluk sınırı; teslim, ayıp ve garanti; gizlilik, kişisel veri ve rekabet yasağı; devir yasağı; tebligat; yetkili mahkeme veya tahkim. Sözleşmenin türü için gerekmeyen konuyu eksik hüküm diye yazma. ' +
  'Hüküm kanuna aykırıysa neden alanında kanunun adını ve maddesini yaz; yalnız ticari olarak elverişsizse kanuna aykırı deme. Sorunsuz hükmü listeye alma. Sözleşme metni verilmemişse maddeler boş kalsın ve yanit alanında metnin eklenmesini iste.';

export const missingClause = '[madde numarası belgede yok]';
const noClause = 'Numarası belirlenemedi';
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const nth = "['’]?\\s?(?:[iıuü]nc[iıuü]|nc[iıuü])";

/** Belgedeki madde numaraları; kanun atıflarındaki numaralar sözleşme maddesi sayılmaz. */
export function clauseCheck(doc: string) {
  let text = doc;
  for (const item of cites(doc)) text = text.slice(0, item.at) + ' '.repeat(item.label.length) + text.slice(item.at + item.label.length);
  const found = new Map<string, boolean>();
  return (number: string) => {
    const known = found.get(number);
    if (known !== undefined) return known;
    const n = escape(number);
    const result =
      new RegExp('(?<!\\p{L})(?:madde|md\\.?|m\\.)\\s*[-–:]?\\s*' + n + '(?![\\d]|[./]\\d)', 'iu').test(text) ||
      new RegExp('(?<![\\d.,/])' + n + '\\s*(?:\\.|' + nth + ')\\s*madde', 'iu').test(text) ||
      // "5. KİRA BEDELİ", "5.2 Kiracı …", "5) Teslim", "5- Süre": satır başı veya cümle sonrası bent numarası.
      new RegExp('(?:^|[\\n.;:\\]”"]\\s*|\\s{2,}|\\p{Lu}\\s+)' + n + '\\s*(?:[.)]\\s*[-–—]?|[-–—])\\s*(?=[\\p{Lu}“"])', 'u').test(text) ||
      (number.includes('.') && new RegExp('(?<![\\d.,/])' + n + '\\.?\\s+(?=\\p{Lu})', 'u').test(text));
    found.set(number, result);
    return result;
  };
}
const mention = () =>
  new RegExp('(?<!\\p{L})(?:madde|md\\.|m\\.)\\s*(\\d+(?:\\.\\d+)*(?:/(?:\\d+|[a-zçğıöşü](?!\\p{L})))?)(?![\\d]|[.,]\\d)|(?<![\\d.,/])(\\d+(?:\\.\\d+)*)\\s*(?:\\.|' + nth + ')\\s*madde\\p{L}*', 'giu');
/** Metinde anılan sözleşme maddesi belgede yoksa numara yazılmaz; kanun maddesi olduğu gibi kalır. */
function groundMentions(text: string, exists: (number: string) => boolean) {
  const laws = cites(text).map((item) => [item.at, item.at + item.label.length]);
  return text.replace(mention(), (all: string, first: string | undefined, second: string | undefined, at: number) => {
    if (laws.some(([start, end]) => at < end && at + all.length > start)) return all;
    if (/(?:kanun|yasa|yönetmeli|tebliğ|tüzü|khk|kararname)[^.;\n]{0,30}$/iu.test(text.slice(0, at))) return all;
    const number = (first ?? second)!;
    return exists(number) || exists(number.split('/')[0]) ? all : missingClause;
  });
}
function clauseName(value: string, exists: (number: string) => boolean) {
  const text = value.replace(/[*_#]/g, '').trim();
  const number = /\d+(?:\.\d+)*(?:\/(?:\d+|[a-zçğıöşü](?!\p{L})))?/iu.exec(text)?.[0];
  if (!number) return text || noClause;
  if (exists(number)) return text;
  // "5.9" yoksa ama 5. madde varsa yalnız var olan numara yazılır.
  const root = number.split(/[./]/)[0];
  return root !== number && exists(root) ? 'Madde ' + root : noClause;
}
const cell = (value: string) => value.replace(/\s*\n+\s*/g, ' ').replace(/\|/g, '/').replace(/\s{2,}/g, ' ').trim();
/** Karar künyesi taşıyan hücre işaretlenir; tırnaklı sözleşme metni kanun alıntısı sayılmaz. */
const marked = (text: string) => (sanitizeCitations(text.replace(/["“”]/g, '')).endsWith(unverified) && !text.includes(unverified) ? text + ' ' + unverified : text);

export function contractTable(rows: Row[]) {
  return ['| ' + columns.join(' | ') + ' |', '| ' + columns.map(() => '---').join(' | ') + ' |', ...rows.map((row) => '| ' + row.map((item) => cell(item) || '—').join(' | ') + ' |')].join('\n');
}
/** Modelin JSON yanıtını tabloya çevirir. source: madde numaralarının arandığı sözleşme metni. JSON değilse null döner. */
export function formatContract(raw: string, source: string): string | null {
  const clean = raw.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '');
  if (!clean.startsWith('{')) return null;
  try {
    const data = JSON.parse(clean) as Record<string, unknown>;
    const exists = clauseCheck(source);
    const list = Array.isArray(data.maddeler) ? data.maddeler.slice(0, 40) : [];
    const rows = list.flatMap((item): Row[] => {
      if (!item || typeof item !== 'object') return [];
      const [clause, risk, reason, proposal] = fields.map((name) => (typeof (item as Record<string, unknown>)[name] === 'string' ? cell((item as Record<string, string>)[name]) : ''));
      if (!risk && !reason) return [];
      return [[clauseName(clause, exists), marked(groundMentions(risk, exists)), marked(groundMentions(reason, exists)), marked(groundMentions(proposal, exists))]];
    });
    const answer = typeof data.yanit === 'string' ? sanitizeCitations(groundMentions(data.yanit.trim(), exists)) : '';
    if (!rows.length) return answer || null;
    return [answer, contractTable(rows)].filter(Boolean).join('\n\n');
  } catch {
    return null;
  }
}

const cells = (line: string) => line.trim().replace(/^\|/, '').replace(/\|[^|]*$/, '').split('|').map((item) => item.trim());
const headLine = cells('| ' + columns.join(' | ') + ' |').join('|');
/** Yanıttaki inceleme tablosu. Kayıtlı yanıtlarda da aynı metinden okunur. */
export function readTable(text: string): { before: string; rows: Row[]; after: string } | null {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => line.startsWith('|') && cells(line).join('|') === headLine);
  if (start < 0 || !/^\|(?:\s*:?-{3,}:?\s*\|)+/.test(lines[start + 1] ?? '')) return null;
  let end = start + 2;
  const rows: Row[] = [];
  for (; end < lines.length && lines[end].startsWith('|'); end++) {
    const row = cells(lines[end]);
    if (row.length === columns.length) rows.push(row as Row);
  }
  return rows.length ? { before: lines.slice(0, start).join('\n').trim(), rows, after: lines.slice(end).join('\n').trim() } : null;
}
/** Tablo gösterilemeyen düz metinde her satır, sütun adlarıyla alt alta yazılır. */
export const rowText = (row: readonly string[]) => row.map((item, i) => columns[i] + ': ' + item).join('\n');
export const hasProposal = (row: Row) => row[3] !== '—' && !!row[3].trim();
const listed = new RegExp('^' + columns.map((name) => name + ': (.*)').join('\\n') + '$', 'u');
/** rowText ile yazılmış satırlar Word'e aktarılırken yeniden tabloya döner; aradaki metin olduğu gibi kalır. */
export function textParts(text: string): (string | Row[])[] {
  const parts: (string | Row[])[] = [];
  for (const part of text.split(/\n[ \t]*\n/)) {
    const row = listed.exec(part.trim())?.slice(1) as Row | undefined;
    const last = parts.at(-1);
    if (row && Array.isArray(last)) last.push(row);
    else if (row) parts.push([row]);
    else if (typeof last === 'string') parts[parts.length - 1] = last + '\n\n' + part;
    else parts.push(part);
  }
  return parts;
}
