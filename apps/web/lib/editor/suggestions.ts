import { Extension, Mark, type Editor, type JSONContent } from "@tiptap/core";
import { Fragment, Slice, type Mark as ProseMirrorMark, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";

const INSERT = "suggestInsert";
const DELETE = "suggestDelete";
const suggestKey = new PluginKey<boolean>("udf-suggesting");
/** Öneri olarak işlenmeyecek değişiklik: kabul, ret ve öneri modunun kendi düzeltmesi. */
const SKIP = "suggest-skip";
/** Yalnız biçim değiştiren adım; yazı eklenmiş veya silinmiş sayılmaz. */
export const untracked = (tr: Transaction) => tr.setMeta(SKIP, true);

const isSuggestion = (mark: ProseMirrorMark) => mark.type.name === INSERT || mark.type.name === DELETE;
const has = (node: ProseMirrorNode, name: string) => node.marks.some((mark) => mark.type.name === name);
export const isDeletedNode = (node: ProseMirrorNode) => has(node, DELETE);

function suggestionMark(name: string, kind: "insert" | "delete") {
  return Mark.create({
    name,
    // Telefon klavyesi harfleri parça parça yazar; sürerken eklenen harf aynı öneride kalır.
    inclusive: kind === "insert",
    addAttributes() {
      return {
        id: { default: null, parseHTML: (element: HTMLElement) => element.dataset.suggestion ?? null, rendered: false },
        at: { default: "", rendered: false },
      };
    },
    parseHTML() {
      return [{ tag: `span[data-suggest="${kind}"]` }];
    },
    renderHTML({ mark }) {
      return ["span", { class: `doc-suggest-${kind}`, "data-suggest": kind, "data-suggestion": String(mark.attrs.id ?? "") }, 0];
    },
  });
}

/** Eklenmesi ve silinmesi önerilen metin. Yalnız taslakta durur, dosyalara öneriler kabul edilmiş hâliyle geçer. */
export const SuggestInsert = suggestionMark(INSERT, "insert");
export const SuggestDelete = suggestionMark(DELETE, "delete");

type Range = { from: number; to: number; newFrom: number; newTo: number };

/** Art arda gelen adımların, ilk ve son belgedeki birleşik aralıkları. */
function changedRanges(transactions: readonly Transaction[]): Range[] {
  const maps = transactions.flatMap((tr) => tr.mapping.maps);
  const ranges: Range[] = [];
  maps.forEach((map, index) => {
    map.forEach((oldFrom, oldTo, start, end) => {
      let [from, to, newFrom, newTo] = [oldFrom, oldTo, start, end];
      for (let step = index - 1; step >= 0; step -= 1) {
        const back = maps[step]!.invert();
        from = back.map(from, -1);
        to = back.map(to, 1);
      }
      for (let step = index + 1; step < maps.length; step += 1) {
        newFrom = maps[step]!.map(newFrom, -1);
        newTo = maps[step]!.map(newTo, 1);
      }
      ranges.push({ from, to, newFrom, newTo });
    });
  });
  ranges.sort((a, b) => a.from - b.from || a.newFrom - b.newFrom);
  return ranges.reduce<Range[]>((merged, range) => {
    const last = merged[merged.length - 1];
    if (last && (range.from <= last.to || range.newFrom <= last.newTo)) {
      last.to = Math.max(last.to, range.to);
      last.newTo = Math.max(last.newTo, range.newTo);
      last.newFrom = Math.min(last.newFrom, range.newFrom);
    } else merged.push({ ...range });
    return merged;
  }, []);
}

function hasInline(fragment: Fragment): boolean {
  let found = false;
  fragment.descendants((node) => {
    if (node.isInline) found = true;
    return !found;
  });
  return found;
}

type SuggestionAttrs = { id: string; at: string };

/** Bitişikteki öneri sürer; böylece harf harf yazılan ve silinen metin tek öneri olur. */
function neighbour(doc: ProseMirrorNode, from: number, to: number): SuggestionAttrs | undefined {
  const found: SuggestionAttrs[] = [];
  const read = (node: ProseMirrorNode | null | undefined) => node?.marks.filter(isSuggestion).forEach((mark) => found.push(mark.attrs as SuggestionAttrs));
  if (to > from) doc.nodesBetween(from, to, (node) => read(node));
  read(doc.resolve(from).nodeBefore);
  read(doc.resolve(to).nodeAfter);
  return found[0];
}

/** Satır, sütun veya tablo silme ve hücre birleştirme: tablonun yapısı öneri olarak tutulamaz. */
function changesTable(transactions: readonly Transaction[]): boolean {
  return transactions.some((tr) =>
    tr.steps.some((step, index) => {
      let found = false;
      step.getMap().forEach((from, to) => {
        const { content, openStart, openEnd } = tr.docs[index]!.slice(from, to);
        if (openStart || openEnd || !content.childCount) return;
        let table = true;
        content.forEach((node) => {
          if (!node.type.spec.tableRole) table = false;
        });
        found ||= table;
      });
      return found;
    }),
  );
}

/** Silinecek diye işaretler; henüz öneri olan metni gerçekten siler. Aralığın yeni sonunu verir. */
function markDeleted(tr: Transaction, from: number, to: number, attrs: SuggestionAttrs): number {
  tr.addMark(from, to, tr.doc.type.schema.marks[DELETE]!.create(attrs));
  const own: Array<[number, number]> = [];
  tr.doc.nodesBetween(from, to, (node, pos) => {
    if (node.isInline && has(node, INSERT)) own.push([Math.max(pos, from), Math.min(pos + node.nodeSize, to)]);
  });
  let end = to;
  for (const [start, stop] of own.reverse()) {
    tr.delete(start, stop);
    end -= stop - start;
  }
  return end;
}

function markInserted(tr: Transaction, from: number, to: number, attrs: SuggestionAttrs) {
  const { marks } = tr.doc.type.schema;
  tr.removeMark(from, to, marks[DELETE]);
  tr.doc.nodesBetween(from, to, (node, pos) => {
    if (node.isInline && !has(node, INSERT)) tr.addMark(Math.max(pos, from), Math.min(pos + node.nodeSize, to), marks[INSERT]!.create(attrs));
  });
}

const newSuggestion = (): SuggestionAttrs => ({ id: crypto.randomUUID(), at: new Date().toISOString() });
const onlyInline = (fragment: Fragment) => fragment.childCount > 0 && Boolean(fragment.firstChild?.isInline);

function trackChanges(transactions: readonly Transaction[], before: EditorState, after: EditorState): Transaction | null {
  if (!after.schema.marks[INSERT] || !after.schema.marks[DELETE] || changesTable(transactions)) return null;
  const { tr } = after;
  let caret: number | null = null;
  const ranges = changedRanges(transactions);
  const withText = ranges.filter(({ from, to, newFrom, newTo }) => hasInline(before.doc.slice(from, to).content) || hasInline(after.doc.slice(newFrom, newTo).content));
  const [only] = withText;
  const typed = only ? after.doc.slice(only.newFrom, only.newTo).content : Fragment.empty;
  if (withText.length === 1 && only && hasInline(before.doc.slice(only.from, only.to).content) && (!hasInline(typed) || onlyInline(typed))) {
    // Tek yerde silme: belge önceki hâline döner, böylece tablo ve listeler bozulmaz; metin yalnızca işaretlenir.
    for (const change of [...transactions].reverse())
      for (let index = change.steps.length - 1; index >= 0; index -= 1) tr.step(change.steps[index]!.invert(change.docs[index]!));
    const attrs = neighbour(tr.doc, only.from, only.to) ?? newSuggestion();
    const end = markDeleted(tr, only.from, only.to, attrs);
    if (onlyInline(typed)) {
      const at = TextSelection.near(tr.doc.resolve(end), -1).from;
      tr.insert(at, typed);
      markInserted(tr, at, at + typed.size, attrs);
      caret = at + typed.size;
    } else {
      // Silme tuşu imleci silinen metnin sonuna, geri tuşu başına bırakır.
      caret = before.selection.empty && before.selection.from <= only.from ? end : only.from;
    }
  } else {
    for (const { from, to, newFrom, newTo } of ranges.reverse()) {
      const removed = before.doc.slice(from, to);
      const deletes = to > from && hasInline(removed.content);
      const inserts = newTo > newFrom && hasInline(tr.doc.slice(newFrom, newTo).content);
      if (!deletes && !inserts) continue;
      const attrs = neighbour(tr.doc, newFrom, newTo) ?? newSuggestion();
      if (inserts) markInserted(tr, newFrom, newTo, attrs);
      if (!deletes) continue;
      // Silinen metin yerine geri konur ve silinecek diye işaretlenir.
      const size = tr.doc.content.size;
      const inline = removed.openStart === 0 && removed.openEnd === 0 && onlyInline(removed.content);
      try {
        if (inline) tr.insert(newFrom, removed.content);
        else tr.replace(newFrom, inserts ? newFrom : newTo, new Slice(removed.content, removed.openStart, removed.openEnd));
      } catch {
        continue;
      }
      markDeleted(tr, newFrom, newFrom + tr.doc.content.size - size + (inline || inserts ? 0 : newTo - newFrom), attrs);
    }
  }
  if (!tr.docChanged) return null;
  if (caret !== null && after.selection.empty) tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(caret, tr.doc.content.size)), 1));
  return tr.setMeta(SKIP, true);
}

/** Öneri modu kapalıyken önerinin bitişiğine yazılan metin öneriye katılmaz. */
function leaveSuggestions(transactions: readonly Transaction[], after: EditorState): Transaction | null {
  const type = after.schema.marks[INSERT];
  if (!type || transactions.some((tr) => tr.getMeta("paste") || tr.getMeta("uiEvent"))) return null;
  const { tr } = after;
  for (const { newFrom, newTo } of changedRanges(transactions)) {
    if (newTo > newFrom && after.doc.rangeHasMark(newFrom, newTo, type)) tr.removeMark(newFrom, newTo, type);
  }
  return tr.docChanged ? tr.setMeta(SKIP, true) : null;
}

export function acceptedFragment(fragment: Fragment): Fragment {
  const nodes: ProseMirrorNode[] = [];
  fragment.forEach((node) => {
    if (node.isInline && has(node, DELETE)) return;
    nodes.push(node.isInline ? node.mark(node.marks.filter((mark) => !isSuggestion(mark))) : node.copy(acceptedFragment(node.content)));
  });
  return Fragment.fromArray(nodes);
}

/** Açıkken yazılan metin eklenecek, silinen metin silinecek diye işaretlenir. Biçim, paragraf ve tablo yapısı doğrudan değişir. */
export const Suggesting = Extension.create({
  name: "suggesting",
  addProseMirrorPlugins() {
    return [
      new Plugin<boolean>({
        key: suggestKey,
        state: { init: () => false, apply: (tr, on) => (tr.getMeta(suggestKey) as boolean | undefined) ?? on },
        // Kopyalanan metin kabul edilmiş hâlidir; silinecek sözler başka belgeye taşınmaz.
        props: { transformCopied: (slice) => new Slice(acceptedFragment(slice.content), slice.openStart, slice.openEnd) },
        appendTransaction: (transactions, before, after) => {
          const own = transactions.filter((tr) => tr.docChanged);
          // Belge açma ("preventUpdate") ve geri alma kendi hâliyle uygulanır.
          if (!own.length || own.some((tr) => tr.getMeta(SKIP) || tr.getMeta("history$") || tr.getMeta("preventUpdate") !== undefined)) return null;
          return suggestKey.getState(after) ? trackChanges(own, before, after) : leaveSuggestions(own, after);
        },
      }),
    ];
  },
});

export function setSuggesting(editor: Editor, on: boolean): void {
  editor.view.dispatch(editor.state.tr.setMeta(suggestKey, on).setMeta("addToHistory", false));
}

type Piece = { kind: "insert" | "delete"; from: number; to: number };
export interface Suggestion {
  id: string;
  at: string;
  inserted: string;
  deleted: string;
  from: number;
  to: number;
  pieces: Piece[];
}

/** Belgedeki sırasıyla öneriler. Aynı yerde silinip yazılan metin tek öneridir. */
export function listSuggestions(doc: ProseMirrorNode): Suggestion[] {
  const found = new Map<string, Suggestion>();
  doc.descendants((node, pos) => {
    if (!node.isInline) return;
    for (const mark of node.marks.filter(isSuggestion)) {
      const kind = mark.type.name === INSERT ? "insert" : "delete";
      const id = String(mark.attrs.id);
      const to = pos + node.nodeSize;
      const item: Suggestion = found.get(id) ?? { id, at: String(mark.attrs.at ?? ""), inserted: "", deleted: "", from: pos, to, pieces: [] };
      found.set(id, item);
      const last = item.pieces[item.pieces.length - 1];
      if (last?.kind === kind && last.to === pos) last.to = to;
      else item.pieces.push({ kind, from: pos, to });
      item.to = to;
    }
  });
  const text = (item: Suggestion, kind: Piece["kind"]) =>
    item.pieces
      .filter((piece) => piece.kind === kind)
      .map(({ from, to }) => doc.textBetween(from, to, " ", (leaf) => (leaf.type.name === "hardBreak" ? " " : "[görsel]")))
      .join(" ");
  return [...found.values()].map((item) => ({ ...item, inserted: text(item, "insert"), deleted: text(item, "delete") }));
}

const cellOf = (doc: ProseMirrorNode, pos: number) => {
  const $pos = doc.resolve(pos);
  for (let depth = $pos.depth; depth > 0; depth -= 1) if (/^table(Cell|Header)$/.test($pos.node(depth).type.name)) return $pos.before(depth);
  return null;
};

/** Paragraflar arasında süren silme tek aralıktır ve paragrafları birleştirir; tablonun hücreleri birbirine karışmaz. */
function joinPieces(doc: ProseMirrorNode, pieces: Piece[]): Piece[] {
  const groups: Piece[][] = [];
  for (const piece of pieces) {
    const group = groups[groups.length - 1];
    const last = group?.[group.length - 1];
    if (group && last?.kind === piece.kind && !hasInline(doc.slice(last.to, piece.from).content)) group.push(piece);
    else groups.push([piece]);
  }
  return groups.flatMap((group) => {
    const [first, last] = [group[0]!, group[group.length - 1]!];
    return cellOf(doc, first.from) === cellOf(doc, last.to) ? [{ kind: first.kind, from: first.from, to: last.to }] : group;
  });
}

/**
 * Birkaç paragrafa yayılan ekleme reddedilince, yalnız o metni taşıyan paragraf, liste ve tablolar da kalkar.
 * Tek paragrafa yazılan metnin paragrafı yerinde kalır.
 */
function emptiedBlocks(doc: ProseMirrorNode, items: Suggestion[]): Array<{ from: number; to: number }> {
  const ids = new Set<string>();
  for (const { id, pieces } of items) {
    const blocks = new Set(pieces.filter((piece) => piece.kind === "insert").map((piece) => doc.resolve(piece.from).before()));
    if (blocks.size > 1) ids.add(id);
  }
  const blocks: Array<{ from: number; to: number }> = [];
  if (!ids.size) return blocks;
  doc.descendants((node, pos, parent) => {
    if (node.isInline) return false;
    let own = false;
    let other = false;
    node.descendants((child) => {
      if (!child.isInline) return;
      if (child.marks.some((mark) => mark.type.name === INSERT && ids.has(String(mark.attrs.id)))) own = true;
      else other = true;
    });
    if (!own) return false;
    if (other || /^table(Row|Cell|Header)$/.test(node.type.name) || parent?.childCount === 1) return true;
    blocks.push({ from: pos, to: pos + node.nodeSize });
    return false;
  });
  return blocks;
}

/** Öneriyi uygular veya geri çevirir; kimlik verilmezse hepsini. */
export function resolveSuggestions(editor: Editor, accept: boolean, id?: string): void {
  const { state, view } = editor;
  const { tr } = state;
  const items = listSuggestions(state.doc).filter((item) => id === undefined || item.id === id);
  const blocks = accept ? [] : emptiedBlocks(state.doc, items);
  const pieces = [
    ...items.flatMap((item) => joinPieces(state.doc, item.pieces.filter((piece) => !blocks.some((block) => block.from <= piece.from && piece.to <= block.to)))),
    ...blocks.map((block): Piece => ({ kind: "insert", ...block })),
  ].sort((a, b) => b.from - a.from);
  for (const { kind, from, to } of pieces) {
    if ((kind === "delete") === accept) tr.delete(from, to);
    else {
      tr.removeMark(from, to, state.schema.marks[INSERT]);
      tr.removeMark(from, to, state.schema.marks[DELETE]);
    }
  }
  if (tr.docChanged) view.dispatch(tr.setMeta(SKIP, true));
}

/** Kabul edilmiş hâli: eklenenler kalır, silinecekler düşer. Dosyalar ve şablonlar böyle yazılır. */
export function withoutSuggestions(content: JSONContent): JSONContent {
  const { marks, ...rest } = content;
  const kept = marks?.filter((mark) => mark.type !== INSERT);
  return {
    ...rest,
    ...(kept?.length ? { marks: kept } : {}),
    ...(content.content ? { content: content.content.filter((node) => !isDeleted(node)).map(withoutSuggestions) } : {}),
  };
}

export function isDeleted(node: JSONContent): boolean {
  return node.marks?.some((mark) => mark.type === DELETE) ?? false;
}

export function hasSuggestions(content: JSONContent): boolean {
  return (content.marks?.some((mark) => mark.type === INSERT || mark.type === DELETE) ?? false) || (content.content?.some(hasSuggestions) ?? false);
}
