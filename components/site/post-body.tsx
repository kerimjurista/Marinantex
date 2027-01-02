import type { CSSProperties, ReactNode } from 'react';
import type { JSONContent } from '@tiptap/core';
import { words, type Lang } from '@/lib/site/words';
import type { Body } from '@/lib/site/post-body';

type Props = { body: Body; imageSrc: (id: string) => string; prefix: string; lang?: Lang };

const TAGS: Record<string, 'strong' | 'em' | 'u' | 's' | 'sub' | 'sup'> = { bold: 'strong', italic: 'em', underline: 'u', strike: 's', subscript: 'sub', superscript: 'sup' };

/** Yazının gövdesi. Süzgeçten geçmiş belgeden React öğeleri üretir; metin hiçbir yerde HTML olarak yorumlanmaz. */
export function PostBody({ body, imageSrc, prefix, lang = 'tr' }: Props) {
  const t = words(lang);
  const notes: string[] = [];
  let level = 1;

  const inline = (nodes: JSONContent[] = []): ReactNode[] =>
    nodes.map((node, at) => {
      if (node.type === 'hardBreak') return <br key={at} />;
      if (node.type === 'footnote') {
        const number = notes.push(String(node.attrs?.content));
        return <sup key={at} id={`${prefix}yer-${number}`}><a href={`#${prefix}not-${number}`} aria-label={`${number}. ${t.note}`}>{number}</a></sup>;
      }
      return (node.marks ?? []).reduceRight<ReactNode>((inner, mark, index) => {
        const Tag = TAGS[mark.type];
        const key = `${at}-${index}`;
        return Tag ? <Tag key={key}>{inner}</Tag> : <a key={key} href={String(mark.attrs?.href)} rel="nofollow noopener noreferrer">{inner}</a>;
      }, node.text) as ReactNode;
    });

  const blocks = (nodes: JSONContent[] = []): ReactNode[] =>
    nodes.map((node, at) => {
      const { attrs = {}, content } = node;
      const align = attrs.textAlign as CSSProperties['textAlign'];
      switch (node.type) {
        case 'paragraph':
          return content?.length ? <p key={at} className={attrs.first ? 'first' : undefined} style={align || attrs.indent ? { textAlign: align, marginLeft: attrs.indent ? `min(${attrs.indent * 2}em, ${attrs.indent * 6}%)` : undefined } : undefined}>{inline(content)}</p> : null;
        case 'heading': {
          if (!content?.length) return null;
          // Sayfanın başlığı h1'dir; aradaki düzeyler atlanmaz.
          level = Math.min(4, level + 1, Number(attrs.level) + 1);
          const Heading = `h${level}` as 'h2' | 'h3' | 'h4';
          return <Heading key={at} style={align ? { textAlign: align } : undefined}>{inline(content)}</Heading>;
        }
        case 'bulletList':
          return <ul key={at}>{blocks(content)}</ul>;
        case 'orderedList':
          return <ol key={at} start={attrs.start} style={{ listStyleType: attrs.listStyleType }}>{blocks(content)}</ol>;
        case 'listItem':
          return <li key={at}>{blocks(content)}</li>;
        case 'blockquote':
          return <blockquote key={at}>{blocks(content)}</blockquote>;
        case 'image':
          return (
            // eslint-disable-next-line @next/next/no-img-element -- görsel zaten küçültülmüş olarak kendi alanımızdan gelir
            <img key={at} src={imageSrc(attrs.id)} alt={attrs.alt} loading="lazy" decoding="async" className={`at-${attrs.align}`} style={{ width: `${attrs.width}%` }} />
          );
        case 'table': {
          const widths = (content?.[0]?.content ?? []).flatMap((cell) => (cell.attrs?.colwidth as number[] | null) ?? [0]);
          const total = widths.reduce((sum, width) => sum + width, 0);
          return (
            <div key={at} className="wide" role="region" aria-label={t.table} tabIndex={0}>
              <table className={attrs.plain ? 'plain' : undefined}>
                {widths.every(Boolean) && <colgroup>{widths.map((width, column) => <col key={column} style={{ width: `${Math.round((width / total) * 1000) / 10}%` }} />)}</colgroup>}
                <tbody>
                  {content?.map((row, y) => (
                    <tr key={y}>
                      {row.content?.map((cell, x) => {
                        const Cell = cell.type === 'tableHeader' ? 'th' : 'td';
                        const { colspan, rowspan } = cell.attrs ?? {};
                        return <Cell key={x} colSpan={colspan > 1 ? colspan : undefined} rowSpan={rowspan > 1 ? rowspan : undefined}>{blocks(cell.content)}</Cell>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        default:
          return null;
      }
    });

  const content = blocks(body.content);
  return (
    <div className="ls-body">
      {content}
      {notes.length > 0 && (
        <section className="notes" aria-label={t.notes}>
          <h2>{t.notes}</h2>
          <ol>{notes.map((note, at) => <li key={at} id={`${prefix}not-${at + 1}`}>{note} <a href={`#${prefix}yer-${at + 1}`} aria-label={`${at + 1}. ${t.toText}`}>↑</a></li>)}</ol>
        </section>
      )}
    </div>
  );
}
