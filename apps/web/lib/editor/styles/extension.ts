import { Extension, type Editor } from "@tiptap/core";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { untracked } from "../suggestions";
import { applyNextStyle, captureProps, changeStylesTr, countStyles, documentStyles, inspect, sheetOf, styleOf, toggleBold, withStyles } from "./apply";
import { refreshToc } from "./toc";
import type { StyleBorder, StyleSheet } from "./model";
import { MultiSelection } from "./multi-selection";

const NEXT = "next-style";
export const OWN_CHANGE = "style-change";
const EDGES: Record<StyleBorder, string> = { box: "border", top: "border-top", bottom: "border-bottom", left: "border-left" };

interface Storage {
  template: StyleSheet;
}
const storageOf = (editor: Editor) => editor.storage.documentStyles as Storage | undefined;

/** Kişinin şablonundaki stiller; belge kendi tanımını taşımıyorsa bunlar geçerlidir. */
export function setTemplate(editor: Editor, template: StyleSheet): void {
  const storage = storageOf(editor);
  if (storage) storage.template = template;
}
export const editorSheet = (editor: Editor): StyleSheet => sheetOf(editor.state.doc, storageOf(editor)?.template);

/** Stil tanımlarını belgede saklar; paragraf kenarlığı, gölgesi, karakter stili ve Enter sonrası stil buradadır. */
export const DocumentStylesExtension = Extension.create<Record<string, never>, Storage>({
  name: "documentStyles",
  // Enter, listelerin ve paragrafın kendi davranışından önce bakılır.
  priority: 900,
  addStorage: () => ({ template: [] }),
  addGlobalAttributes() {
    return [
      { types: ["doc"], attributes: { styles: { default: null, rendered: false } } },
      {
        types: ["paragraph", "heading"],
        attributes: {
          plain: { default: null, parseHTML: (el: HTMLElement) => (el.hasAttribute("data-plain") ? true : null), renderHTML: ({ plain }) => (plain ? { "data-plain": "" } : {}) },
          border: {
            default: null,
            parseHTML: (el: HTMLElement) => (Object.hasOwn(EDGES, el.dataset.border ?? "") ? el.dataset.border : null),
            renderHTML: ({ border }) => (border && Object.hasOwn(EDGES, border) ? { "data-border": border, style: `${EDGES[border as StyleBorder]}:1px solid #0f172a;padding:${border === "left" ? "0 0 0 6px" : border === "box" ? "3px 6px" : "3px 0"}` } : {}),
          },
          shading: {
            default: null,
            parseHTML: (el: HTMLElement) => (/^#[0-9a-f]{6}$/i.test(el.dataset.shading ?? "") ? el.dataset.shading : null),
            renderHTML: ({ shading }) => (shading ? { "data-shading": shading, style: `background-color:${shading}` } : {}),
          },
        },
      },
      {
        types: ["textStyle"],
        attributes: { charStyle: { default: null, parseHTML: (el: HTMLElement) => el.getAttribute("data-char-style"), renderHTML: ({ charStyle }) => (charStyle ? { "data-char-style": charStyle } : {}) } },
      },
      {
        types: ["table", "orderedList", "bulletList"],
        attributes: { styleName: { default: null, parseHTML: (el: HTMLElement) => el.getAttribute("data-style-name"), renderHTML: ({ styleName }) => (styleName ? { "data-style-name": styleName } : {}) } },
      },
    ];
  },
  addKeyboardShortcuts() {
    const bold = ({ editor }: { editor: unknown }) => {
      toggleBold(editor as Editor);
      return true;
    };
    return {
      "Mod-b": bold,
      "Mod-B": bold,
      Enter: ({ editor }) => {
        const { selection } = editor.state;
        const { $from, empty } = selection;
        if (!empty || !(selection instanceof TextSelection) || !$from.parent.isTextblock || !$from.parent.content.size || $from.parentOffset < $from.parent.content.size) return false;
        if (/^(list|task)Item$/.test($from.node(-1)?.type.name ?? "")) return false;
        const style = styleOf($from.parent, editorSheet(editor as Editor));
        if (!style.nextStyleId || style.nextStyleId === style.id) return false;
        return editor.chain().splitBlock().setMeta(NEXT, style.nextStyleId).run();
      },
    };
  },
  addProseMirrorPlugins() {
    const storage = this.storage;
    return [
      new Plugin({
        key: new PluginKey("documentStyles"),
        appendTransaction: (transactions, before, after) => {
          const next = transactions.map((tr) => tr.getMeta(NEXT) as string | undefined).find(Boolean);
          const sheet = sheetOf(after.doc, storage.template);
          if (next) {
            const tr = untracked(after.tr);
            applyNextStyle(tr, after, sheet, next);
            return tr.docChanged || tr.storedMarksSet ? tr : null;
          }
          if (!transactions.some((tr) => tr.docChanged) || transactions.some((tr) => tr.getMeta(OWN_CHANGE) || tr.getMeta("history$") || tr.getMeta("preventUpdate") !== undefined)) return null;
          const contents = untracked(after.tr);
          if (refreshToc(contents, before.doc, after.doc)) return contents.setMeta(OWN_CHANGE, true);
          // "Otomatik güncelle": paragrafın bütününe elle verilen biçim, yazı değişmediyse stilin yeni tanımı olur.
          const { $from } = after.selection;
          const node = $from.parent;
          if (!node.isTextblock || !node.content.size) return null;
          const style = styleOf(node, sheet);
          if (!style.autoUpdate || before.doc.textContent !== after.doc.textContent || before.doc.childCount !== after.doc.childCount) return null;
          // Stilin başka bir paragrafa uygulanması biçim değişikliği değildir.
          if ($from.pos > before.doc.content.size || styleOf(before.doc.resolve($from.pos).parent, sheetOf(before.doc, storage.template)).id !== style.id) return null;
          const found = inspect(after, sheet);
          if (!found || ![...found.block, ...found.run].some((item) => !item.mixed)) return null;
          const props = captureProps(after, sheet, style);
          if (JSON.stringify(props) === JSON.stringify(style.props)) return null;
          const tr = changeStylesTr(after, storage.template, (current) => withStyles(current, { ...style, props }));
          return tr.docChanged ? tr.setMeta(OWN_CHANGE, true) : null;
        },
        props: {
          decorations: ({ selection, doc }) => (selection instanceof MultiSelection ? selection.decorations(doc) : null),
          // Birlikte seçilen yerlerin hepsi yazılan harfle silinmesin; imleç son yere geçer.
          handleTextInput: (view, _from, _to, text) => {
            const { selection } = view.state;
            if (!(selection instanceof MultiSelection)) return false;
            const end = selection.ranges[selection.ranges.length - 1]!.$to.pos;
            view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, end)).insertText(text, end));
            return true;
          },
        },
      }),
    ];
  },
});

export { countStyles, documentStyles };
