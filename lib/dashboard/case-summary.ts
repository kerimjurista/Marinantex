import type { DocumentRow } from './case-document-list';

/** Özet isteğine sığan toplam metin. */
export const SUMMARY_LIMIT = 80000;
export const MAX_SUMMARY_DOCUMENTS = 8;
export type SavedSummary = { text: string; at: string; documentIds: string[] | null };

const lower = (text: string) => text.normalize('NFC').toLocaleLowerCase('tr');

/** Önerilen belgeler: dava dilekçesi, cevap dilekçesi, en son rapor ve en son karar. */
export function suggestDocuments(rows: DocumentRow[]): string[] {
  const byDay = [...rows].sort((a, b) => a.day.localeCompare(b.day));
  const find = (pattern: RegExp) => byDay.find((row) => pattern.test(lower(row.name)));
  const latest = (kind: string) => byDay.filter((row) => row.kind === kind).at(-1);
  const answer = find(/(?<!cevaba )cevap dilek/);
  const claim = find(/dava dilek/) ?? byDay.find((row) => row.kind === 'Dilekçe' && row !== answer);
  return [...new Set([claim, answer, latest('Rapor'), latest('Karar')].flatMap((row) => (row ? [row.id] : [])))];
}

export type SummarySource = { id: string; name: string; kind: string; text: string };

/**
 * Belgeleri tek metinde birleştirir. Belge adı kişi adı taşıyabildiği için gönderilmez, yerine sıra numarası yazılır.
 * Sığmayan belgenin başı ve sonu kalır; kısaltılanların adları `shortened` içinde döner.
 */
export function joinSources(sources: SummarySource[], limit = SUMMARY_LIMIT): { text: string; shortened: string[] } {
  // Kısa belgelerin kullanmadığı yer uzun belgelere kalır.
  let room = limit - sources.length * 200;
  const share = new Map<string, number>();
  [...sources].sort((a, b) => a.text.length - b.text.length).forEach((source, index) => {
    const part = Math.min(source.text.length, Math.floor(room / (sources.length - index)));
    share.set(source.id, part);
    room -= part;
  });
  const shortened: string[] = [];
  const text = sources
    .map((source, index) => {
      const size = share.get(source.id)!;
      let body = source.text.trim();
      if (body.length > size) {
        shortened.push(source.name);
        const start = Math.floor(size * 0.6);
        body = `${body.slice(0, start).trimEnd()}\n[… bu belgenin orta bölümü gönderilmedi …]\n${body.slice(body.length - (size - start)).trimStart()}`;
      }
      return `=== Belge ${index + 1} (${source.kind}) ===\n${body}`;
    })
    .join('\n\n');
  return { text, shortened };
}

/** Yanıttaki "Belge 2" işaretlerinin yerine belgenin adını yazar. */
export function nameSources(answer: string, names: string[]): string {
  return answer
    .replace(/\*\*([^*\n]+)\*\*/g, '$1')
    .replace(/\(((?:Belge \d+(?:\s*(?:,|ve|;)\s*)?)+)\)/g, (whole, inner: string) => {
      const found = [...inner.matchAll(/\d+/g)].map(([number]) => names[Number(number) - 1]);
      return found.every(Boolean) ? `(${found.join(', ')})` : whole;
    })
    .trim();
}

export type SummarySection = { title: string; items: string[] };
export function summarySections(text: string): SummarySection[] {
  const sections: SummarySection[] = [];
  for (const line of text.split('\n').map((item) => item.trim()).filter(Boolean)) {
    const heading = /^#{1,4}\s+(.+)$/.exec(line);
    if (heading) sections.push({ title: heading[1], items: [] });
    else {
      if (!sections.length) sections.push({ title: '', items: [] });
      sections.at(-1)!.items.push(line.replace(/^(?:[-*•]|\d+[.)])\s+/, ''));
    }
  }
  return sections;
}

/** Özetten sonra belge eklendiyse veya özetin dayandığı belge kalktıysa nedenini söyler. */
export function staleReason(saved: SavedSummary, rows: Pick<DocumentRow, 'id' | 'addedAt'>[]): string | null {
  const added = rows.filter((row) => row.addedAt && Date.parse(row.addedAt) > Date.parse(saved.at)).length;
  if (added) return `Özet güncel değil: hazırlandıktan sonra ${added} belge eklendi.`;
  if (saved.documentIds?.some((id) => !rows.some((row) => row.id === id))) return 'Özet güncel değil: dayandığı bir belge dosyadan kaldırıldı.';
  return null;
}
