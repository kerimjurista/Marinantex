import { legalSources } from '@/lib/legal-sources';
import { articleLabel, cites, goneArticle, lawUrl, missingArticle, noLaw, type Cite } from '@/lib/mevzuat/cite';
import Markdown from 'markdown-it';
import { unverified } from './guard';
const md = new Markdown({ html: false, linkify: false, breaks: true });
md.disable(['image', 'link', 'autolink']);

const court =
  /(?<!\p{L})(?:Yargıtay(?:\s+(?:\d+\.\s*(?:Hukuk|Ceza)\s+Dairesi|Hukuk Genel Kurulu|Ceza Genel Kurulu))?|Danıştay(?:\s+\d+\.\s*Daire(?:si)?)?|Anayasa Mahkemesi|\d+\.\s*(?:Hukuk|Ceza)\s+Dairesi)(?!\p{L})/gu;

export function courtUrl(label: string) {
  if (/^Danıştay/u.test(label)) return legalSources.danistay.url;
  if (/^Anayasa/u.test(label)) return legalSources.anayasa.url;
  return legalSources.yargitay.url;
}
/** state yalnız kanun maddelerinde bulunur; yargı kararı hiçbir zaman doğrulanmış görünmez. */
export type Citation = { label: string; url: string; law?: Cite };
export function citations(text: string): Citation[] {
  const found = new Map<string, Citation>();
  for (const law of cites(text)) {
    const key = law.no + ':' + law.article;
    if (!found.has(key)) found.set(key, { label: law.listed ?? law.label, url: lawUrl(law.no), law });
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
    if (!found.has(label)) found.set(label, { label, url: courtUrl(name || '') });
  }
  return [...found.values()];
}

// labels: yalnız "Dayanak" listesinde açık. Diğer yerlerde uyarının yerine açıklamalı küçük işaret kullanılır.
type Env = { seen: Set<string>; labels: boolean };
const warn = 'Doğrulanmadı — resmî kaynaktan teyit edin';
const badge = (env: Env, key: string, url: string) => {
  const first = !env.seen.has(key);
  env.seen.add(key);
  return (
    ' <a class="hai-cite ' + (env.labels ? 'hai-cite-warn' : 'hai-cite-mark') + '" aria-label="' + warn + '" rel="noopener noreferrer" target="_blank" href="' +
    url.replaceAll('&', '&amp;') +
    '" title="' + warn + '">' +
    (env.labels && first ? '⚠ ' + warn : '⚠') +
    '</a>'
  );
};
/** Metni sistemde olan madde: düğme paneli açar. Etiket yalnız metnin varlığını söyler, yanıtı doğrulamaz. */
const statute = (env: Env, item: Cite) => {
  const key = item.no + ':' + item.article;
  const first = !env.seen.has(key);
  if (item.state === 'dış') return link(lawUrl(item.no), item.label) + badge(env, key, lawUrl(item.no));
  env.seen.add(key);
  if (item.state === 'yok') return item.label + ' <span class="hai-cite hai-cite-warn hai-cite-long">⚠ ' + missingArticle + '</span>';
  const note = item.state === 'mülga' ? ' <span class="hai-cite hai-cite-warn">⚠ ' + goneArticle + '</span>' : '';
  return (
    '<button type="button" class="hai-law" aria-haspopup="dialog" data-law="' + key + (item.paragraph ? ':' + item.paragraph : '') + '" title="' + articleLabel + '">' +
    item.label + (first ? ' <span class="hai-cite hai-cite-text">' + articleLabel + '</span>' : '') + '</button>' + note
  );
};
const link = (url: string, label: string) =>
  '<a class="underline" rel="noopener noreferrer" target="_blank" href="' + url.replaceAll('&', '&amp;') + '">' + label + '</a>';

// Yalnız metin parçaları bağlantıya dönüşür; ham HTML kapalıdır.
md.renderer.rules.text = (tokens, index, _options, env: Env) => {
  let courtSeen = '';
  const text = md.utils.escapeHtml(tokens[index].content);
  let html = '';
  let at = 0;
  for (const item of cites(text)) {
    html += decisions(text.slice(at, item.at)) + statute(env, item);
    at = item.at + item.label.length;
  }
  return html + decisions(text.slice(at));
  function decisions(part: string) {
    return part
      .replace(court, (label) => {
        courtSeen = courtUrl(label);
        return link(courtSeen, label);
      })
      .replaceAll(noLaw, () => noLaw + ' ' + link(legalSources.mevzuat.url, legalSources.mevzuat.name + ' ↗'))
      .replaceAll(unverified, () => badge(env, 'karar', courtSeen || legalSources.yargitay.url));
  }
};
export const renderAnswer = (text: string, labels = false) => md.render(text, { seen: new Set<string>(), labels } satisfies Env);
