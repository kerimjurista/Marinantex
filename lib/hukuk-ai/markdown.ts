import Markdown from 'markdown-it';
import { unverified } from './guard';
const md = new Markdown({ html: false, linkify: false, breaks: true });
md.disable(['image', 'link', 'autolink']);

// Kanun adı veya kısaltması → mevzuat numarası. Bağlantılar yalnız sabit resmî adreslere gider.
const codes: [RegExp, string][] = [
  [/^(?:tbk|türk borçlar kanunu)/iu, '6098'],
  [/^(?:hmk|hukuk muhakemeleri kanunu)/iu, '6100'],
  [/^(?:tmk|türk medeni kanunu)/iu, '4721'],
  [/^(?:tck|türk ceza kanunu)/iu, '5237'],
  [/^(?:cmk|ceza muhakemesi kanunu)/iu, '5271'],
  [/^(?:iik|i̇ik|İİK|icra ve iflas kanunu)/iu, '2004'],
  [/^(?:ttk|türk ticaret kanunu)/iu, '6102'],
  [/^(?:tkhk|tüketicinin korunması hakkında kanun)/iu, '6502'],
  [/^(?:kvkk|kişisel verilerin korunması kanunu)/iu, '6698'],
  [/^(?:iyuk|i̇yuk|İYUK|idari yargılama usulü kanunu)/iu, '2577'],
  [/^(?:kabahatler kanunu)/iu, '5326'],
  [/^(?:iş kanunu|i̇ş kanunu|İş Kanunu)/iu, '4857'],
  [/^(?:anayasa)/iu, '2709'],
];
const law =
  "(?<!\\p{L})(TBK|HMK|TMK|TCK|CMK|İİK|IİK|TTK|TKHK|KVKK|İYUK|Türk Borçlar Kanunu|Hukuk Muhakemeleri Kanunu|Türk Medeni Kanunu|Türk Ceza Kanunu|Ceza Muhakemesi Kanunu|İcra ve İflas Kanunu|Türk Ticaret Kanunu|Tüketicinin Korunması Hakkında Kanun|Kişisel Verilerin Korunması Kanunu|İdari Yargılama Usulü Kanunu|Kabahatler Kanunu|İş Kanunu|Anayasa)";
const suffix = "(?:['’](?:nun|nın|nin|nün|un|ın|in|ün|ya|ye|na|ne))?";
const article = "\\s*(?:(?:m\\.|md\\.|madde(?:si)?)\\s*(\\d{1,4})(?:\\/\\d+)?|(\\d{1,4})(?:\\/\\d+)?\\.\\s*madde(?:si(?:ne|nde|ni|nin)?)?)";
const statute = () => new RegExp(law + suffix + article, 'giu');
const court =
  /(?<!\p{L})(?:Yargıtay(?:\s+(?:\d+\.\s*(?:Hukuk|Ceza)\s+Dairesi|Hukuk Genel Kurulu|Ceza Genel Kurulu))?|Danıştay(?:\s+\d+\.\s*Daire(?:si)?)?|Anayasa Mahkemesi|\d+\.\s*(?:Hukuk|Ceza)\s+Dairesi)(?!\p{L})/gu;

// Resmî kesiti sistemde bulunan maddeler (laws.ts) doğrulanmış sayılır.
const verified = new Set(['6098:344', '6100:317', '5326:27']);
const htmlPages = new Set(['6098', '6100', '5326']);
function lawNumber(label: string) {
  return codes.find(([rx]) => rx.test(label.trim()))?.[1];
}
export function statuteUrl(no: string, n: string) {
  return htmlPages.has(no)
    ? 'https://www.mevzuat.gov.tr/MevzuatMetin/1.5.' + no + '.htm#:~:text=MADDE%20' + n
    : 'https://www.mevzuat.gov.tr/mevzuat?MevzuatNo=' + no + '&MevzuatTur=1&MevzuatTertip=5';
}
export function courtUrl(label: string) {
  if (/^Danıştay/u.test(label)) return 'https://karararama.danistay.gov.tr/';
  if (/^Anayasa/u.test(label)) return 'https://kararlarbilgibankasi.anayasa.gov.tr/';
  return 'https://karararama.yargitay.gov.tr/';
}
export type Citation = { label: string; url: string; verified: boolean };
export function citations(text: string): Citation[] {
  const found = new Map<string, Citation>();
  for (const m of text.matchAll(statute())) {
    const no = lawNumber(m[1]);
    const n = m[2] || m[3];
    if (!no || !n) continue;
    const key = no + ':' + n;
    if (!found.has(key)) found.set(key, { label: m[0].trim(), url: statuteUrl(no, n), verified: verified.has(key) });
  }
  return [...found.values()];
}

// Karar künyeleri: yalnız mahkeme adı ve numara listelenir, cümle tekrarlanmaz.
export function rulings(text: string): Citation[] {
  const found = new Map<string, Citation>();
  for (const line of text.split('\n')) {
    const name = line.match(court)?.[0];
    const number = line.match(/\d{4}\s*\/\s*\d+\s*(?:[EK]\b\.?|esas|karar)?/giu)?.map((n) => n.trim()).join(', ');
    if (!number && !/dairesi|genel kurulu|\d+\.\s*daire/iu.test(name || '')) continue;
    const label = [name, number].filter(Boolean).join(' · ');
    if (!found.has(label)) found.set(label, { label, url: courtUrl(name || ''), verified: false });
  }
  return [...found.values()];
}

// labels: yalnız "Dayanak" listesinde açık. Diğer yerlerde etiket yerine açıklamalı küçük işaret kullanılır.
type Env = { seen: Set<string>; labels: boolean };
const badge = (env: Env, key: string, ok: boolean, url: string) => {
  const first = !env.seen.has(key);
  env.seen.add(key);
  if (ok && !env.labels) return '';
  if (ok) return ' <span class="hai-cite hai-cite-ok">✓ doğrulandı</span>';
  return (
    ' <a class="hai-cite ' + (env.labels ? 'hai-cite-warn' : 'hai-cite-mark') + '" aria-label="Doğrulanmadı — resmî kaynaktan teyit edin" rel="noopener noreferrer" target="_blank" href="' +
    url.replaceAll('&', '&amp;') +
    '" title="Doğrulanmadı — resmî kaynaktan teyit edin">' +
    (env.labels && first ? '⚠ Doğrulanmadı — resmî kaynaktan teyit edin' : '⚠') +
    '</a>'
  );
};
const link = (url: string, label: string) =>
  '<a class="underline" rel="noopener noreferrer" target="_blank" href="' + url.replaceAll('&', '&amp;') + '">' + label + '</a>';

// Yalnız metin parçaları bağlantıya dönüşür; ham HTML kapalıdır.
md.renderer.rules.text = (tokens, index, _options, env: Env) => {
  let courtSeen = '';
  return md.utils
    .escapeHtml(tokens[index].content)
    .replace(statute(), (label, name: string, a?: string, b?: string) => {
      const no = lawNumber(name);
      const n = a || b;
      if (!no || !n) return label;
      const url = statuteUrl(no, n);
      return link(url, label) + badge(env, no + ':' + n, verified.has(no + ':' + n), url);
    })
    .replace(court, (label) => {
      courtSeen = courtUrl(label);
      return link(courtSeen, label);
    })
    .replaceAll(unverified, () => badge(env, 'karar', false, courtSeen || 'https://karararama.yargitay.gov.tr/'));
};
export const renderAnswer = (text: string, labels = false) => md.render(text, { seen: new Set<string>(), labels } satisfies Env);
