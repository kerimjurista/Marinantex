import { formatDateTR } from '@/lib/date';
import type { Turn } from './context';
import { columns, readTable, rowText } from './contract';
import { documentTask, documentTasks } from './document-tasks';
import { answerText } from './export';
import { caution, sanitizeCitations, stripNotices, unverified } from './guard';
import { citations } from './markdown';
import { askAuthority, askTarget } from './petition-guard';
import { isPlain } from './plain';
import { structuredReview } from './review';
import { maskText, type Vault } from './pseudonyms';
import { restoreBlocks } from './restore';
import { tagsIn } from './tags';

export type Run = { text: string; bold?: boolean };
/** rows yalnız tabloda bulunur; ilk satır başlıktır. runs tabloda boştur. */
export type Block = { kind: 'heading' | 'paragraph' | 'table'; center?: boolean; note?: boolean; runs: Run[]; rows?: Run[][][] };
export type Draft = { turn: string; name: string; imprint: string; blocks: Block[] };

const mark = '(doğrulanmadı — resmî kaynaktan teyit edin)';
/** Sohbetteki uyarılar belgede de yazıyla kalır. Metni sistemde olan maddeye "doğrulandı" yazılmaz; genel uyarı belgenin sonundadır. */
const marks = { var: '', mülga: '(yürürlükte değil)', yok: '(bu madde bulunamadı, numara yanlış olabilir)', dış: mark };
function labelled(text: string) {
  let result = text;
  // Sondan başa işlenir; eklenen yazı önceki atıfların yerini kaydırmaz.
  for (const { law } of citations(text).reverse()) {
    if (!law) continue;
    const { label, at } = law;
    const own = marks[law.state];
    if (!own) continue;
    const end = at + label.length + (/^(?:\/\d+)?(?:['’]\p{L}+)?/u.exec(result.slice(at + label.length))?.[0].length || 0);
    if (!/^\s*[([](?:doğrulanmadı|teyit|yürürlükte değil|bu madde bulunamadı)/iu.test(result.slice(end))) result = result.slice(0, end) + ' ' + own + result.slice(end);
  }
  return result.replaceAll(unverified, mark);
}
function runs(line: string): Run[] {
  return line
    .split(/(\*\*[^*]+\*\*)/g)
    .filter(Boolean)
    .map((part) => (/^\*\*[^*]+\*\*$/.test(part) ? { text: part.slice(2, -2), bold: true } : { text: part.replace(/\*\*/g, '') }));
}
export function answerBlocks(answer: string): Block[] {
  const table = readTable(answer);
  if (table) {
    const text = [table.before, ...table.rows.map((row) => row.join(' ')), table.after].join('\n');
    const plain = (part: string) => (part ? answerBlocks(part).filter((block) => !block.note) : []);
    const rows = [columns.map((name): Run[] => [{ text: name, bold: true }]), ...table.rows.map((row) => row.map((cell) => runs(labelled(cell))))];
    return [...plain(table.before), { kind: 'table', runs: [], rows }, ...plain(table.after), ...(citations(text).length || text.includes(unverified) ? [cautionBlock()] : [])];
  }
  const body = stripNotices(sanitizeCitations(answer)).body;
  const text = labelled(structuredReview(body) ? answerText(body) : body).replace(askTarget, '').replace(askAuthority, '');
  let titled = false;
  const blocks = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !/^(?:-{3,}|_{3,}|\*{3,})$/.test(line))
    .map((line): Block => {
      const heading = /^#{1,6}\s+/.test(line) || /^\*\*[^*]+\*\*:?$/.test(line);
      const content = runs(line.replace(/^#{1,6}\s+/, '').replace(/^[-*•]\s+/, '• '));
      const plain = content.map((run) => run.text).join('');
      // Dilekçede ilk büyük harfli satır muhatap mercidir; ortalanır.
      const center = !titled && plain.length > 6 && plain === plain.toLocaleUpperCase('tr-TR') && /\p{L}/u.test(plain) && !plain.includes(':');
      if (center) titled = true;
      return { kind: heading || center ? 'heading' : 'paragraph', center: center || undefined, runs: content };
    });
  return citations(body).length || text.includes(mark) ? [...blocks, cautionBlock()] : blocks;
}
const cautionBlock = (): Block => ({ kind: 'paragraph', note: true, runs: [{ text: caution }] });

export function draftName(turn: Pick<Turn, 'question' | 'mode'>, now: Date | string = new Date()) {
  const task = documentTask(turn.question);
  const title =
    documentTasks.find((item) => item.id === task)?.title ||
    (isPlain(turn.question) ? 'Müvekkile açıklama' : turn.mode === 'Sözleşme incele' ? 'Sözleşme incelemesi' : turn.mode === 'Dilekçe hazırla' ? 'Dilekçe taslağı' : turn.mode === 'Belge özetle' ? 'Belge özeti' : 'Noblerai yanıtı');
  return title + ' · ' + formatDateTR(now);
}
/** Maskeli aktarımda künyedeki dosya adı da maskelenir. */
function maskedSource(name: string, vault: Vault) {
  const { text } = maskText(name.replace(/_/g, ' '), vault);
  const tags = [...tagsIn(text)];
  if (!tags.length) return name;
  return tags.every((tag) => vault.entities.some((entity) => entity.tag === tag)) ? text : 'yüklenen belge';
}
/** real verilirse etiketler gerçek bilgilerle değişir; verilmezse belge maskeli kalır. */
export type Values = { vault: Vault; real: boolean };
export function createDraft(turn: Pick<Turn, 'id' | 'question' | 'mode' | 'answer'>, name: string | undefined, now: Date | string = new Date(), values?: Values): Draft {
  const blocks = answerBlocks(turn.answer);
  const source = name && values && !values.real ? maskedSource(name, values.vault) : name;
  return {
    turn: turn.id + (values ? (values.real ? ':gerçek' : ':maskeli') : ''),
    name: draftName(turn, now) + (values && !values.real ? ' · maskeli' : ''),
    imprint: ['Noblerai taslağı', formatDateTR(now), source && 'Kaynak: ' + source].filter(Boolean).join(' · '),
    blocks: values?.real ? restoreBlocks(blocks, values.vault) : blocks,
  };
}
/** Künye her zaman ilk ve ayrı paragraftır; silinmesi metni etkilemez. */
export const withImprint = (draft: Pick<Draft, 'imprint' | 'blocks'>): Block[] => [
  { kind: 'paragraph', note: true, runs: [{ text: draft.imprint }] },
  ...draft.blocks,
];
const cellText = (cell: Run[]) => cell.map((run) => run.text).join('');
/** Tablo düz metinde kaybolmaz: her satır, başlık adlarıyla alt alta yazılır. */
export const blockText = (block: Block) =>
  block.rows
    ? block.rows.slice(1).map((row) => (block.rows![0].map(cellText).join() === columns.join() ? rowText(row.map(cellText)) : row.map(cellText).join(' | '))).join('\n\n')
    : block.runs.map((run) => run.text).join('');
export const plainDraft = (blocks: Block[]) => blocks.map(blockText).join('\n\n');
export const isImprint = (line: string) => /^Noblerai taslağı · \d{2}\.\d{2}\.\d{4}/.test(line.trim());
/** Aynı sonucu tanımak için künye ve boşluklar dışındaki metin. */
export const contentKey = (text: string) =>
  text.split('\n').filter((line) => !isImprint(line)).join(' ').replace(/\s+/g, ' ').trim();
export async function contentHash(text: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(contentKey(text)));
  return Array.from(new Uint8Array(bytes), (value) => value.toString(16).padStart(2, '0')).join('');
}

/** Belge editörünün kendi içerik biçimi. */
export function editorContent(blocks: Block[]) {
  const paragraph = (runs: Run[], block?: Block) => ({
    type: 'paragraph',
    ...(block?.center && { attrs: { textAlign: 'center' } }),
    // Editör boş metin düğümünü kabul etmez.
    content: runs.filter((run) => run.text).map((run) => ({
      type: 'text',
      text: run.text,
      ...((run.bold || block?.kind === 'heading') && { marks: [{ type: 'bold' }] }),
      ...(block?.note && { marks: [{ type: 'italic' }] }),
    })),
  });
  return {
    type: 'doc',
    content: blocks.map((block) =>
      block.rows
        ? {
            type: 'table',
            content: block.rows.map((row, i) => ({
              type: 'tableRow',
              content: row.map((cell) => ({ type: i ? 'tableCell' : 'tableHeader', content: [paragraph(cell)] })),
            })),
          }
        : paragraph(block.runs, block),
    ),
  };
}
type Docx = typeof import('docx');
/** Word tablosu: başlık satırı her sayfada yinelenir, satırlar sayfa sonunda bölünebilir. */
export function docxTable({ BorderStyle, Paragraph, Table, TableCell, TableLayoutType, TableRow, TextRun, WidthType }: Docx, rows: Run[][][]) {
  const count = Math.max(...rows.map((row) => row.length));
  const widths = count === columns.length ? [1300, 1900, 2700, 3160] : Array.from({ length: count }, () => Math.floor(9060 / count));
  const line = { style: BorderStyle.SINGLE, size: 4, color: '808080' };
  return new Table({
    width: { size: widths.reduce((sum, width) => sum + width, 0), type: WidthType.DXA },
    columnWidths: widths,
    layout: TableLayoutType.FIXED,
    borders: { top: line, bottom: line, left: line, right: line, insideHorizontal: line, insideVertical: line },
    rows: rows.map(
      (row, i) =>
        new TableRow({
          tableHeader: !i || undefined,
          children: Array.from({ length: count }, (_, at) => new TableCell({
            width: { size: widths[at], type: WidthType.DXA },
            margins: { top: 60, bottom: 60, left: 90, right: 90 },
            children: [new Paragraph({ children: (row[at] ?? []).map((run) => new TextRun({ text: run.text, bold: run.bold || !i || undefined, size: 20 })) })],
          })),
        }),
    ),
  });
}
export async function draftDocx(blocks: Block[]): Promise<Blob> {
  const docx = await import('docx');
  const { AlignmentType, Document, Packer, Paragraph, TextRun } = docx;
  return Packer.toBlob(
    new Document({
      styles: { default: { document: { run: { font: 'Times New Roman', size: 24 } } } },
      sections: [
        {
          children: blocks.flatMap((block) =>
            block.rows
              // Tablodan sonraki boş paragraf olmadan Word iki tabloyu birleştirir.
              ? [docxTable(docx, block.rows), new Paragraph('')]
              : [new Paragraph({
                alignment: block.center ? AlignmentType.CENTER : undefined,
                spacing: { after: 160 },
                keepNext: block.kind === 'heading' || undefined,
                children: block.runs.map(
                  (run) =>
                    new TextRun({
                      text: run.text,
                      bold: run.bold || block.kind === 'heading' || undefined,
                      italics: block.note || undefined,
                      size: block.note ? 20 : undefined,
                    }),
                ),
              })],
          ),
        },
      ],
    }),
  );
}
