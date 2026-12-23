import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import Markdown from 'markdown-it';

const reader = new Markdown({ html: false, linkify: false, breaks: true }).disable('image');

/** Başlık, kalın, liste, tablo ve bağlantı; metindeki HTML etiketleri yazı olarak kalır. */
export const markdownToHtml = (text: string): string => reader.render(text.normalize('NFC'));

const escapeText = (text: string) => text.replace(/[\\*_`[\]]/g, '\\$&').replace(/~~/g, '\\~~');
/** Paragraf başındaki "1." veya "#" listeye ve başlığa dönüşmesin. */
const escapeStart = (line: string) => line.replace(/^(\s*\d+)([.)])(?=\s)/, '$1\\$2').replace(/^(\s*)([#>+-])(?=\s)/, '$1\\$2');

const WRAPS: [string, string][] = [
  ['strike', '~~'],
  ['italic', '*'],
  ['bold', '**'],
];

function inline(block: ProseMirrorNode): string {
  const parts: { text: string; key: string; node: ProseMirrorNode }[] = [];
  block.forEach((node) => {
    if (node.type.name === 'hardBreak') parts.push({ text: '\\\n', key: '', node });
    else if (node.isText) {
      const key = node.marks.filter(({ type }) => type.name === 'link' || WRAPS.some(([name]) => name === type.name)).map(({ type, attrs }) => `${type.name}${attrs.href ?? ''}`).join();
      const last = parts[parts.length - 1];
      // Yalnız rengi veya boyutu farklı parçalar ayrı ayrı yıldızlanmaz.
      if (last?.key === key && last.node.isText) last.text += escapeText(node.text ?? '');
      else parts.push({ text: escapeText(node.text ?? ''), key, node });
    }
  });
  return parts
    .map(({ text, node }) => {
      if (!node.isText || !text.trim()) return text;
      const has = (name: string) => node.marks.find(({ type }) => type.name === name);
      let core = text.trim();
      for (const [name, sign] of WRAPS) if (has(name)) core = `${sign}${core}${sign}`;
      const link = has('link');
      if (link) core = `[${core}](<${String(link.attrs.href)}>)`;
      return `${/^\s*/.exec(text)![0]}${core}${/\s*$/.exec(text)![0]}`;
    })
    .join('');
}

const children = (node: ProseMirrorNode) => Array.from({ length: node.childCount }, (_, index) => node.child(index));

function block(node: ProseMirrorNode): string {
  const { name } = node.type;
  if (name === 'heading') return `${'#'.repeat(Number(node.attrs.level) || 1)} ${inline(node)}`;
  if (node.isTextblock) return escapeStart(inline(node));
  if (name === 'horizontalRule') return '---';
  if (name === 'bulletList' || name === 'orderedList') {
    const first = Number(node.attrs.start) || 1;
    return children(node)
      .map((item, index) => {
        const marker = name === 'orderedList' ? `${first + index}. ` : '- ';
        return marker + blocks(children(item)).replace(/\n(?=[^\n])/g, `\n${' '.repeat(marker.length)}`);
      })
      .join('\n');
  }
  if (name === 'table') {
    const rows = children(node).map((row) => children(row).map((cell) => children(cell).map(inline).join(' ').replace(/\\\n|\n/g, ' ').replaceAll('|', '\\|')));
    const width = Math.max(1, ...rows.map((row) => row.length));
    const line = (cells: string[]) => `| ${Array.from({ length: width }, (_, index) => cells[index] ?? '').join(' | ')} |`;
    return [line(rows[0] ?? []), line(Array.from({ length: width }, () => '---')), ...rows.slice(1).map(line)].join('\n');
  }
  return node.childCount ? blocks(children(node)) : '';
}

const blocks = (nodes: ProseMirrorNode[]) => nodes.map(block).filter((text) => text.trim()).join('\n\n');

/** Seçilen bölümün Markdown karşılığı. */
export const toMarkdown = (nodes: ProseMirrorNode[]): string => blocks(nodes).trim();
