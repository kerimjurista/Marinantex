import { Extension, Node, mergeAttributes, type Editor } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { isDeletedNode } from "./suggestions";
import { FOOTNOTE_HEADING } from "./udf/footnote-blocks";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    footnote: { insertFootnote: (content: string) => ReturnType };
  }
}

export const MAX_FOOTNOTE_LENGTH = 2000;
/** Numaraya veya alttaki nota tıklanınca yayımlanır; `detail.pos` dipnotun belgedeki yeridir. */
export const OPEN_FOOTNOTE_EVENT = "editor:open-footnote";

/** Dipnotun metindeki numarası. Numara saklanmaz, belgedeki sıradan gelir. */
export const Footnote = Node.create({
  name: "footnote",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes() {
    return { content: { default: "" } };
  },
  parseHTML() {
    return [{ tag: "sup[data-footnote]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["sup", mergeAttributes(HTMLAttributes, { "data-footnote": "", title: HTMLAttributes.content, contenteditable: "false" })];
  },
  renderText: () => "",
  addCommands() {
    return { insertFootnote: (content) => ({ commands }) => commands.insertContent({ type: "footnote", attrs: { content } }) };
  },
});

export interface FootnoteEntry {
  pos: number;
  number: number;
  text: string;
}

/** Belgedeki dipnotlar, sırayla. Silinmesi önerilen dipnot sayılmaz. */
export function listFootnotes(doc: ProseMirrorNode): FootnoteEntry[] {
  const notes: FootnoteEntry[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "footnote" && !isDeletedNode(node)) notes.push({ pos, number: notes.length + 1, text: String(node.attrs.content ?? "") });
  });
  return notes;
}

const clean = (text: string) => text.normalize("NFC").replace(/\s+/g, " ").trim().slice(0, MAX_FOOTNOTE_LENGTH);

/** Seçim varsa silinmez, dipnot sonuna konur. Numara, yanındaki yazının biçimini alır. */
export function insertFootnote(editor: Editor, text: string): boolean {
  const { state, view } = editor;
  const content = clean(text);
  const { $to } = state.selection;
  const type = state.schema.nodes.footnote;
  if (!content || !type || !$to.parent.inlineContent) return false;
  const before = $to.nodeBefore;
  const marks = (before?.marks ?? state.storedMarks ?? $to.marks()).filter((mark) => mark.type.name === "textStyle" || mark.type.name === "bold" || mark.type.name === "italic");
  view.dispatch(state.tr.insert($to.pos, type.create({ content }, null, marks)).scrollIntoView());
  editor.commands.setTextSelection($to.pos + 1);
  view.focus();
  return true;
}

/** Boş metin dipnotu siler. */
export function updateFootnote(editor: Editor, pos: number, text: string): boolean {
  const { state, view } = editor;
  const node = state.doc.nodeAt(pos);
  if (node?.type.name !== "footnote") return false;
  const content = clean(text);
  view.dispatch(content ? state.tr.setNodeAttribute(pos, "content", content) : state.tr.delete(pos, pos + node.nodeSize));
  view.focus();
  return true;
}

const listKey = new PluginKey<DecorationSet>("udf-footnotes");

function open(pos: number) {
  window.dispatchEvent(new CustomEvent(OPEN_FOOTNOTE_EVENT, { detail: { pos } }));
}

function listElement(notes: FootnoteEntry[]): HTMLElement {
  const box = document.createElement("div");
  box.dataset.footnoteList = "";
  box.contentEditable = "false";
  const title = box.appendChild(document.createElement("p"));
  title.textContent = FOOTNOTE_HEADING;
  title.dataset.footnoteTitle = "";
  for (const { number, text } of notes) {
    const row = box.appendChild(document.createElement("p"));
    row.dataset.footnoteRow = String(number);
    row.title = "Dipnotu düzenlemek için tıklayın";
    const mark = row.appendChild(document.createElement("span"));
    mark.dataset.footnoteNumber = "";
    mark.textContent = String(number);
    row.append(` ${text}`);
  }
  return box;
}

function decorate(doc: ProseMirrorNode): DecorationSet {
  const notes = listFootnotes(doc);
  if (!notes.length) return DecorationSet.empty;
  return DecorationSet.create(doc, [
    Decoration.widget(doc.content.size, () => listElement(notes), { side: 1, key: JSON.stringify(notes.map((note) => note.text)), ignoreSelection: true, stopEvent: () => false }),
  ]);
}

const hasFootnote = (state: EditorState) => listKey.getState(state) !== DecorationSet.empty;

/** Dipnot metinlerini belgenin altında gösterir. Liste belgeye yazılmaz, numaralardan üretilir. */
export const FootnoteList = Extension.create({
  name: "footnoteList",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: listKey,
        state: {
          init: (_, state) => decorate(state.doc),
          apply: (tr, current) => (tr.docChanged ? decorate(tr.doc) : current),
        },
        props: {
          decorations: (state) => listKey.getState(state),
          handleDOMEvents: {
            click: (view, event) => {
              if (!hasFootnote(view.state) || !(event.target instanceof Element)) return false;
              const row = event.target.closest<HTMLElement>("[data-footnote-row]");
              if (row) {
                const note = listFootnotes(view.state.doc)[Number(row.dataset.footnoteRow) - 1];
                if (note) open(note.pos);
                return true;
              }
              const mark = event.target.closest("sup[data-footnote]");
              if (!mark) return false;
              const pos = view.posAtDOM(mark, 0);
              const at = [pos, pos - 1].find((item) => item >= 0 && view.state.doc.nodeAt(item)?.type.name === "footnote");
              if (at === undefined) return false;
              open(at);
              return true;
            },
          },
        },
      }),
    ];
  },
});
