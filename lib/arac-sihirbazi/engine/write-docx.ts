import type { Block, Border, Borders, FlowSection, Inline, Paragraph, Table, TableCell, TextStyle } from './flow';
import { isEmptyDocument, MAX_IMAGE_SIDE, type FlowDocument, type FlowImage } from './flow-document';
import type { FaceFamily } from './font-families';
import { sniffImage } from './image-type';
import { prepareImage } from './images';
import { buildZip, escapeXml, XML_HEAD } from './office-zip';
import { PdfEngineError } from './types';

// Ortak belge → Word (.docx). Yalnızca kullanılan öğeler yazılır; öğe sırası Word şemasındaki sıradır,
// yanlış sıra dosyanın "bozuk" diye açılmasına yol açar.

export const FAMILY_NAMES: Record<FaceFamily, string> = { serif: 'Times New Roman', sans: 'Arial', calibri: 'Calibri', cambria: 'Cambria', mono: 'Courier New', symbol: 'Times New Roman' };

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const DRAWING = 'http://schemas.openxmlformats.org/drawingml/2006';

const twips = (points: number) => Math.round(points * 20);
const hex = (color: string) => color.slice(1).toUpperCase();

function runProps(style: TextStyle): string {
  const name = FAMILY_NAMES[style.family];
  const size = Math.max(2, Math.round(style.size * 2));
  return [
    `<w:rFonts w:ascii="${name}" w:hAnsi="${name}" w:eastAsia="${name}" w:cs="${name}"/>`,
    style.bold ? '<w:b/><w:bCs/>' : '',
    style.italic ? '<w:i/><w:iCs/>' : '',
    style.strike ? '<w:strike/>' : '',
    style.color !== '#000000' ? `<w:color w:val="${hex(style.color)}"/>` : '',
    `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>`,
    style.underline ? '<w:u w:val="single"/>' : '',
    style.highlight ? `<w:shd w:val="clear" w:color="auto" w:fill="${hex(style.highlight)}"/>` : '',
    style.raise ? `<w:vertAlign w:val="${style.raise === 'super' ? 'superscript' : 'subscript'}"/>` : '',
  ].join('');
}

const borderXml = (name: string, border: Border | null, space = 0) =>
  border ? `<w:${name} w:val="single" w:sz="${Math.max(2, Math.min(48, Math.round(border.width * 8)))}" w:space="${space}" w:color="${hex(border.color)}"/>` : `<w:${name} w:val="nil"/>`;

interface Picture {
  rel: string;
  name: string;
}

class DocxWriter {
  private drawing = 0;
  constructor(private readonly pictures: readonly (Picture | null)[]) {}

  private inline(inline: Inline): string {
    const props = `<w:rPr>${runProps(inline.style)}</w:rPr>`;
    switch (inline.kind) {
      case 'text':
        if (inline.field) return `<w:fldSimple w:instr=" ${inline.field === 'page' ? 'PAGE' : 'NUMPAGES'} "><w:r>${props}<w:t>1</w:t></w:r></w:fldSimple>`;
        return inline.text ? `<w:r>${props}<w:t xml:space="preserve">${escapeXml(inline.text)}</w:t></w:r>` : '';
      case 'tab':
        return `<w:r>${props}<w:tab/></w:r>`;
      case 'break':
        return `<w:r>${props}<w:br/></w:r>`;
      case 'pageBreak':
        return `<w:r>${props}<w:br w:type="page"/></w:r>`;
      case 'image': {
        const picture = this.pictures[inline.image];
        if (!picture) return '';
        const id = ++this.drawing;
        const cx = Math.max(1, Math.round(inline.width * 12700));
        const cy = Math.max(1, Math.round(inline.height * 12700));
        return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Görsel ${id}"/><a:graphic xmlns:a="${DRAWING}/main"><a:graphicData uri="${DRAWING}/picture"><pic:pic xmlns:pic="${DRAWING}/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="${picture.name}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${picture.rel}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
      }
    }
  }

  paragraph(paragraph: Paragraph, section = ''): string {
    const { borders, tabs, line, firstLine } = paragraph;
    const indent = [
      paragraph.left ? `w:left="${twips(paragraph.left)}"` : '',
      paragraph.right ? `w:right="${twips(paragraph.right)}"` : '',
      firstLine < 0 ? `w:hanging="${twips(-firstLine)}"` : firstLine > 0 ? `w:firstLine="${twips(firstLine)}"` : '',
    ].filter(Boolean);
    const spacing = `<w:spacing w:before="${twips(paragraph.before)}" w:after="${twips(paragraph.after)}" w:line="${line.rule === 'auto' ? Math.max(20, Math.round(line.value * 240)) : Math.max(20, twips(line.value))}" w:lineRule="${line.rule}"/>`;
    const align = { left: '', center: 'center', right: 'right', justify: 'both' }[paragraph.align];
    const props = [
      paragraph.keepNext ? '<w:keepNext/>' : '',
      paragraph.pageBreakBefore ? '<w:pageBreakBefore/>' : '',
      borders ? `<w:pBdr>${(['top', 'left', 'bottom', 'right'] as const).map((side) => (borders[side] ? borderXml(side, borders[side], 1) : '')).join('')}</w:pBdr>` : '',
      paragraph.shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${hex(paragraph.shade)}"/>` : '',
      tabs.length > 0
        ? `<w:tabs>${[...tabs].sort((a, b) => a.position - b.position).map((tab) => `<w:tab w:val="${tab.align}"${tab.leader ? ` w:leader="${({ '.': 'dot', '-': 'hyphen', _: 'underscore' } as Record<string, string>)[tab.leader] ?? 'none'}"` : ''} w:pos="${twips(tab.position)}"/>`).join('')}</w:tabs>`
        : '',
      spacing,
      indent.length > 0 ? `<w:ind ${indent.join(' ')}/>` : '',
      align ? `<w:jc w:val="${align}"/>` : '',
      `<w:rPr>${runProps(paragraph.mark)}</w:rPr>`,
      section,
    ].join('');
    return `<w:p><w:pPr>${props}</w:pPr>${paragraph.inlines.map((inline) => this.inline(inline)).join('')}</w:p>`;
  }

  private cell(cell: TableCell, width: number): string {
    const { borders, padding } = cell;
    const edges = (['top', 'left', 'bottom', 'right'] as (keyof Borders)[]).map((side) => borderXml(side, borders[side])).join('');
    const props = [
      `<w:tcW w:w="${twips(width)}" w:type="dxa"/>`,
      cell.span > 1 ? `<w:gridSpan w:val="${cell.span}"/>` : '',
      cell.merge ? `<w:vMerge${cell.merge === 'start' ? ' w:val="restart"' : ''}/>` : '',
      `<w:tcBorders>${edges}</w:tcBorders>`,
      cell.shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${hex(cell.shade)}"/>` : '',
      `<w:tcMar>${(['top', 'left', 'bottom', 'right'] as const).map((side) => `<w:${side} w:w="${twips(padding[side])}" w:type="dxa"/>`).join('')}</w:tcMar>`,
      cell.vertical !== 'top' ? `<w:vAlign w:val="${cell.vertical}"/>` : '',
    ].join('');
    return `<w:tc><w:tcPr>${props}</w:tcPr>${this.blocks(cell.blocks, true)}</w:tc>`;
  }

  private table(table: Table): string {
    const total = table.widths.reduce((sum, value) => sum + value, 0);
    const rows = table.rows.map((row) => {
      let column = row.skip;
      const cells = row.cells.map((cell) => {
        const width = table.widths.slice(column, column + cell.span).reduce((sum, value) => sum + value, 0);
        column += cell.span;
        return this.cell(cell, width);
      });
      const props = [row.skip > 0 ? `<w:gridBefore w:val="${row.skip}"/>` : '', row.keepTogether ? '<w:cantSplit/>' : '', row.height > 0 ? `<w:trHeight w:val="${twips(row.height)}" w:hRule="atLeast"/>` : '', row.header ? '<w:tblHeader/>' : ''].join('');
      return cells.length > 0 ? `<w:tr>${props ? `<w:trPr>${props}</w:trPr>` : ''}${cells.join('')}</w:tr>` : '';
    });
    const align = table.align === 'left' ? '' : `<w:jc w:val="${table.align}"/>`;
    return `<w:tbl><w:tblPr><w:tblW w:w="${twips(total)}" w:type="dxa"/>${align}<w:tblInd w:w="${twips(table.left)}" w:type="dxa"/><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${table.widths.map((width) => `<w:gridCol w:w="${twips(width)}"/>`).join('')}</w:tblGrid>${rows.join('')}</w:tbl>`;
  }

  blocks(blocks: readonly Block[], closed = false): string {
    const parts = blocks.map((block, index) => {
      if (block.kind === 'paragraph') return this.paragraph(block);
      // Yan yana iki tablo Word'de tek tabloya yapışır; hücre de tabloyla bitemez.
      const separate = blocks[index + 1]?.kind === 'table' || (closed && index === blocks.length - 1);
      return this.table(block) + (separate ? SEPARATOR : '');
    });
    return parts.join('') || (closed ? '<w:p/>' : '');
  }
}

const SEPARATOR = '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:rPr><w:sz w:val="2"/></w:rPr></w:pPr></w:p>';

const rels = (items: readonly { id: string; type: string; target: string }[]) =>
  `${XML_HEAD}<Relationships xmlns="${PACKAGE}/relationships">${items.map((item) => `<Relationship Id="${item.id}" Type="${item.type}" Target="${item.target}"/>`).join('')}</Relationships>`;

export interface PortableImage {
  bytes: Uint8Array;
  format: 'png' | 'jpg';
}

/** Görselleri Word ve UDF'in açabildiği biçime getirir. Aynı görsel aynı nesneyle döner; açılamayan `null` olur ve bildirilir. */
export async function portableImages(images: readonly FlowImage[], notes: Set<string>, checkpoint: () => Promise<void>): Promise<(PortableImage | null)[]> {
  const ready = new Map<string, PortableImage | null>();
  const result: (PortableImage | null)[] = [];
  for (const { key, load, crop } of images) {
    const id = `${key}|${crop ? Object.values(crop).join() : ''}`;
    let image = ready.get(id);
    if (image === undefined) {
      try {
        const bytes = await load();
        if (!bytes) throw new PdfEngineError('UNSUPPORTED_IMAGE');
        const type = sniffImage(bytes);
        image = !crop && (type === 'png' || type === 'jpg') ? { bytes, format: type } : await prepareImage(bytes, { format: 'auto', maxSide: MAX_IMAGE_SIDE, crop: crop ?? undefined });
      } catch (error) {
        // EMF/WMF gibi tarayıcının açamadığı biçimler yüzünden belgenin tamamı kaybedilmez.
        if (error instanceof PdfEngineError && error.code !== 'UNSUPPORTED_IMAGE' && error.code !== 'TOO_LARGE') throw error;
        notes.add('images');
        image = null;
      }
      ready.set(id, image);
    }
    result.push(image);
    await checkpoint();
  }
  return result;
}

export async function writeDocx({ sections, images }: FlowDocument, notes: Set<string>, checkpoint: () => Promise<void>): Promise<Uint8Array> {
  if (isEmptyDocument(sections)) throw new PdfEngineError('NO_TEXT_LAYER');
  const media: [string, Uint8Array][] = [];
  const pictures: (Picture | null)[] = [];
  const links: { id: string; type: string; target: string }[] = [
    { id: 'rId1', type: `${R}/styles`, target: 'styles.xml' },
    { id: 'rId2', type: `${R}/settings`, target: 'settings.xml' },
  ];
  const mediaLinks: typeof links = [];
  const written = new Map<PortableImage, Picture>();
  for (const [index, ready] of (await portableImages(images, notes, checkpoint)).entries()) {
    const same = ready && written.get(ready);
    if (!ready || same) {
      pictures.push(same ?? null);
      continue;
    }
    const name = `gorsel${index + 1}.${ready.format}`;
    media.push([`word/media/${name}`, ready.bytes]);
    mediaLinks.push({ id: `rIdG${index + 1}`, type: `${R}/image`, target: `media/${name}` });
    const picture = { rel: `rIdG${index + 1}`, name };
    written.set(ready, picture);
    pictures.push(picture);
  }
  const writer = new DocxWriter(pictures);
  const parts: [string, string][] = [];
  const spaces = `xmlns:w="${W}" xmlns:r="${R}" xmlns:wp="${DRAWING}/wordprocessingDrawing"`;
  let count = 0;
  const part = (kind: 'header' | 'footer', type: 'default' | 'first', blocks: readonly Block[]): string => {
    const id = `rIdS${++count}`;
    const name = `${kind}${count}.xml`;
    const tag = kind === 'header' ? 'hdr' : 'ftr';
    parts.push([name, `${XML_HEAD}<w:${tag} ${spaces}>${writer.blocks(blocks, true)}</w:${tag}>`]);
    links.push({ id, type: `${R}/${kind}`, target: name });
    return `<w:${kind}Reference w:type="${type}" r:id="${id}"/>`;
  };
  // Boş üst/alt bilgi yalnızca önceki bölümünkini kaldırmak için yazılır.
  const uses = (kind: 'header' | 'footer') => sections.some((section) => section[kind].length > 0);
  const sectionProps = (section: FlowSection): string => {
    const { page, margins, first } = section;
    const landscape = page.width > page.height ? ' w:orient="landscape"' : '';
    return `<w:sectPr>${uses('header') ? part('header', 'default', section.header) : ''}${uses('footer') ? part('footer', 'default', section.footer) : ''}${first ? part('header', 'first', first.header) + part('footer', 'first', first.footer) : ''}<w:pgSz w:w="${twips(page.width)}" w:h="${twips(page.height)}"${landscape}/><w:pgMar w:top="${twips(margins.top)}" w:right="${twips(margins.right)}" w:bottom="${twips(margins.bottom)}" w:left="${twips(margins.left)}" w:header="${twips(margins.header)}" w:footer="${twips(margins.footer)}" w:gutter="0"/>${first ? '<w:titlePg/>' : ''}</w:sectPr>`;
  };
  let body = '';
  for (const [index, section] of sections.entries()) {
    const props = sectionProps(section);
    const last = index === sections.length - 1;
    const tail = section.blocks[section.blocks.length - 1];
    if (last) body += writer.blocks(section.blocks) + (tail?.kind === 'table' ? SEPARATOR : '') + props;
    else if (tail?.kind === 'paragraph') body += writer.blocks(section.blocks.slice(0, -1)) + writer.paragraph(tail, props);
    else body += `${writer.blocks(section.blocks)}<w:p><w:pPr>${props}</w:pPr></w:p>`;
    await checkpoint();
  }
  const overrides = parts.map(([name]) => `<Override PartName="/word/${name}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${name.startsWith('header') ? 'header' : 'footer'}+xml"/>`).join('');
  const files: [string, string | Uint8Array][] = [
    [
      '[Content_Types].xml',
      `${XML_HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>${overrides}</Types>`,
    ],
    ['_rels/.rels', rels([{ id: 'rId1', type: `${R}/officeDocument`, target: 'word/document.xml' }])],
    ['word/document.xml', `${XML_HEAD}<w:document ${spaces}><w:body>${body}</w:body></w:document>`],
    ['word/styles.xml', `${XML_HEAD}<w:styles xmlns:w="${W}"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="tr-TR"/></w:rPr></w:rPrDefault><w:pPrDefault/></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style></w:styles>`],
    ['word/settings.xml', `${XML_HEAD}<w:settings xmlns:w="${W}"><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`],
    ['word/_rels/document.xml.rels', rels([...links, ...mediaLinks])],
    ...parts.map(([name, xml]): [string, string] => [`word/${name}`, xml]),
    ...(mediaLinks.length > 0 ? parts.map(([name]): [string, string] => [`word/_rels/${name}.rels`, rels(mediaLinks)]) : []),
    ...media,
  ];
  return buildZip(files);
}
