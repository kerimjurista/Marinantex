import { Extension, mergeAttributes, Node } from '@tiptap/core';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import Table from '@tiptap/extension-table';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TableRow from '@tiptap/extension-table-row';
import TextAlign from '@tiptap/extension-text-align';
import Underline from '@tiptap/extension-underline';
import StarterKit from '@tiptap/starter-kit';
import { Footnote } from '@/apps/web/lib/editor/footnotes';
import { LIST_STYLES, safeLink } from '@/lib/site/post-body';
import { postImage } from './use-post';

/** Görselin kendisi hesapta durur, metinde yalnız kimliği vardır. Başka siteden yapıştırılan görsel alınmaz. */
const PostImage = Node.create({
  name: 'image',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return { id: { default: null }, alt: { default: '' }, width: { default: 100 }, align: { default: 'center' } };
  },
  parseHTML() {
    return [{
      tag: 'img[data-yazi-gorseli]',
      getAttrs: (element) => ({ id: element.getAttribute('data-yazi-gorseli'), alt: element.getAttribute('alt') ?? '', width: Number(element.getAttribute('data-width')) || 100, align: element.getAttribute('data-align') ?? 'center' }),
    }];
  },
  renderHTML({ node }) {
    const { id, alt, width, align } = node.attrs as { id: string; alt: string; width: number; align: string };
    return ['img', { src: postImage(id), alt, 'data-yazi-gorseli': id, 'data-width': width, 'data-align': align, style: `width:${Number(width)}%` }];
  },
});

/** Belgeden gelen girinti, ilk satır boşluğu ve liste numarası biçimi. */
const Layout = Extension.create({
  name: 'postLayout',
  addGlobalAttributes() {
    return [
      {
        types: ['paragraph'],
        attributes: {
          indent: { default: 0, parseHTML: (element) => Number(element.getAttribute('data-indent')) || 0, renderHTML: ({ indent }) => (indent ? { 'data-indent': indent, style: `margin-left:${Number(indent) * 2}em` } : {}) },
          first: { default: false, parseHTML: (element) => element.hasAttribute('data-first'), renderHTML: ({ first }) => (first ? { 'data-first': '', style: 'text-indent:2em' } : {}) },
        },
      },
      { types: ['orderedList'], attributes: { listStyleType: { default: 'decimal', parseHTML: (element) => (LIST_STYLES.includes(element.style.listStyleType) ? element.style.listStyleType : 'decimal'), renderHTML: ({ listStyleType }) => ({ style: `list-style-type:${LIST_STYLES.includes(listStyleType) ? listStyleType : 'decimal'}` }) } } },
      { types: ['table'], attributes: { plain: { default: false, parseHTML: (element) => element.hasAttribute('data-plain'), renderHTML: ({ plain }) => (plain ? { 'data-plain': '' } : {}) } } },
    ];
  },
});

export const postExtensions = () => [
  StarterKit.configure({ heading: { levels: [1, 2, 3] }, code: false, codeBlock: false, horizontalRule: false }),
  Underline,
  Subscript,
  Superscript,
  Link.extend({
    renderHTML({ HTMLAttributes }) {
      return ['a', mergeAttributes({ href: safeLink(HTMLAttributes.href) ?? '#' }), 0];
    },
  }).configure({ openOnClick: false, autolink: true, defaultProtocol: 'https' }),
  TextAlign.configure({ types: ['paragraph', 'heading'] }),
  Table.configure({ resizable: false }),
  TableRow,
  TableHeader,
  TableCell,
  Footnote,
  PostImage,
  Layout,
  Placeholder.configure({ placeholder: 'Yazınızı buraya yazın veya bir belgeden alın.' }),
];
