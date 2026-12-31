import { FOOTNOTE_HEADING, isFootnoteBlock } from '@/apps/web/lib/editor/udf/footnote-blocks';
import path from 'node:path';
import type { JSONContent } from '@tiptap/core';
import { mapEditorJsonToDocModel } from '@/apps/web/lib/editor/udf/mapEditorToDocModel';
import { longDate } from './content';
import { typeLabel, words } from './words';
import type { LivePost } from './posts.server';
import type { Body } from './post-body';

const GAP = '10px';
/** Yazının gövdesini UDF Editörü'nün PDF üreticisinin okuduğu belgeye çevirir. */
function toDocument(body: Body, images: ReadonlyMap<string, string>): JSONContent[] {
  const convert = (nodes: JSONContent[], quoted = false, top = true): JSONContent[] =>
    nodes.flatMap((node): JSONContent[] => {
      const { attrs = {}, content } = node;
      switch (node.type) {
        case 'paragraph':
          if (!content?.length && top) return [];
          return [{ ...node, attrs: { textAlign: attrs.textAlign, marginBottom: top ? GAP : undefined, marginLeft: attrs.indent || quoted ? `${(attrs.indent ?? 0) * 33 + (quoted ? 26 : 0)}px` : undefined, textIndent: attrs.first ? '32px' : undefined, border: quoted ? 'left' : undefined } }];
        case 'heading':
          return content?.length ? [{ ...node, attrs: { level: Math.min(3, attrs.level + 1), textAlign: attrs.textAlign, marginTop: '14px', marginBottom: '6px', keepNext: true } }] : [];
        case 'blockquote':
          return convert(content ?? [], true);
        case 'image': {
          const image = images.get(attrs.id);
          return image ? [{ type: 'image', attrs: { src: `data:image/jpeg;base64,${image}`, align: attrs.align, widthPercent: attrs.width } }] : [];
        }
        case 'table':
          return [{ ...node, attrs: { tableStyle: attrs.plain ? 'borderless' : 'grid' }, content: convert(content ?? [], false, false) }, { type: 'paragraph', content: [{ type: 'text', text: ' ' }] }];
        default:
          return [content ? { ...node, content: convert(content, false, false) } : node];
      }
    });
  return convert(body.content);
}

export async function postPdf({ post, body }: LivePost, images: ReadonlyMap<string, string>, source: string): Promise<Uint8Array> {
  const [{ renderToBuffer }, { createUdfPdfDocument, loadPdfFonts }] = await Promise.all([import('@react-pdf/renderer'), import('@/apps/web/lib/editor/udf/renderPdf')]);
  const line = (text: string, attrs: Record<string, unknown> = {}): JSONContent => ({ type: 'paragraph', attrs: { marginBottom: GAP, ...attrs }, content: [{ type: 'text', text }] });
  const model = mapEditorJsonToDocModel({
    type: 'doc',
    pageMeta: { headerText: '', footerText: '', showPageNumbers: true, pageOrientation: 'portrait', pageMarginPreset: 'normal' },
    content: [
      { type: 'heading', attrs: { level: 1, marginBottom: '6px' }, content: [{ type: 'text', text: post.title.trim() }] },
      line([typeLabel(post.type, post.lang), longDate(post.date, post.lang), post.area, post.author].filter(Boolean).join(', '), { marginBottom: '16px' }),
      ...(post.event ? [line(post.event)] : []),
      ...(post.video ? [line(`Video: ${post.video}`)] : []),
      ...toDocument(body, images),
      line(words(post.lang).noAdvice, { marginTop: '18px' }),
      line(`${words(post.lang).source}: ${source}`),
    ],
  } as JSONContent);
  if (post.lang === 'en')
    for (const block of model.blocks) {
      const first = block.kind === 'paragraph' && isFootnoteBlock(block) ? block.inlines[0] : null;
      if (first?.kind === 'text' && first.text === FOOTNOTE_HEADING) first.text = 'NOTES';
    }
  const fonts = path.join(process.cwd(), 'public/fonts');
  await loadPdfFonts(model, fonts);
  return new Uint8Array(await renderToBuffer(createUdfPdfDocument(model, post.title.trim(), fonts)));
}
