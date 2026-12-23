import type { DocModel } from "../udf/types";
import { documentLines } from "./documentText";

export type DiffPart = { type: "same" | "added" | "removed"; text: string };
export type DiffRow = { type: "same" | "added" | "removed" | "changed"; parts: DiffPart[] };

const MAX_CELLS = 9_000_000;
/** Bundan az ortak sözcüğü olan satırlar aynı satırın yeni hâli sayılmaz. */
const MIN_SIMILARITY = 0.4;
/** Değişen satırın yeni hâli yakınında aranır; uzun belgelerde süre böyle sınırlı kalır. */
const MAX_LOOKAHEAD = 12;

type Step = { type: "same" | "added" | "removed"; value: string };

/** En uzun ortak dizi yöntemiyle iki listeyi karşılaştırır. */
function diffLists(before: string[], after: string[]): Step[] {
  let head = 0;
  while (head < before.length && head < after.length && before[head] === after[head]) head += 1;
  let tail = 0;
  while (
    tail < before.length - head &&
    tail < after.length - head &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  ) tail += 1;

  const left = before.slice(head, before.length - tail);
  const right = after.slice(head, after.length - tail);
  const same = (values: string[]): Step[] => values.map((value) => ({ type: "same", value }));
  const middle: Step[] = [];
  const columns = right.length + 1;
  if ((left.length + 1) * columns > MAX_CELLS) {
    middle.push(...left.map((value) => ({ type: "removed" as const, value })), ...right.map((value) => ({ type: "added" as const, value })));
  } else {
    const lengths = new Uint32Array((left.length + 1) * columns);
    for (let i = left.length - 1; i >= 0; i -= 1) {
      for (let j = right.length - 1; j >= 0; j -= 1) {
        lengths[i * columns + j] = left[i] === right[j]
          ? lengths[(i + 1) * columns + j + 1]! + 1
          : Math.max(lengths[(i + 1) * columns + j]!, lengths[i * columns + j + 1]!);
      }
    }
    let i = 0;
    let j = 0;
    while (i < left.length || j < right.length) {
      if (i < left.length && j < right.length && left[i] === right[j]) {
        middle.push({ type: "same", value: left[i]! });
        i += 1;
        j += 1;
      } else if (i < left.length && (j >= right.length || lengths[(i + 1) * columns + j]! >= lengths[i * columns + j + 1]!)) {
        middle.push({ type: "removed", value: left[i]! });
        i += 1;
      } else {
        middle.push({ type: "added", value: right[j]! });
        j += 1;
      }
    }
  }
  return [...same(before.slice(0, head)), ...middle, ...same(before.slice(before.length - tail))];
}

/** \uE000-\uF8FF arası, metinde yazı dışı öğelerin yerini tutar; yanındaki sözcükten ayrı karşılaştırılır. */
export function compareWords(before: string, after: string): { parts: DiffPart[]; similarity: number } {
  const words = (value: string) => value.match(/\s+|[\uE000-\uF8FF]|[^\s\uE000-\uF8FF]+/g) ?? [];
  const parts: DiffPart[] = [];
  let shared = 0;
  for (const step of diffLists(words(before), words(after))) {
    if (step.type === "same") shared += step.value.trim().length;
    const last = parts[parts.length - 1];
    if (last?.type === step.type) last.text += step.value;
    else parts.push({ type: step.type, text: step.value });
  }
  const size = (value: string) => value.replaceAll(/\s/g, "").length;
  return { parts, similarity: shared / Math.max(1, size(before), size(after)) };
}

function normalizedLines(model: DocModel): string[] {
  return documentLines(model).map((line) => line.replaceAll(/[ \t\u00a0]+/g, " ").trim()).filter(Boolean);
}

/** Metin farklarını bulur. Biçim, görsel ve antet farkları karşılaştırılmaz. */
export function compareDocuments(before: DocModel, after: DocModel): DiffRow[] {
  const rows: DiffRow[] = [];
  let removed: string[] = [];
  let added: string[] = [];
  const flush = () => {
    let next = 0;
    for (const line of removed) {
      const match = added
        .slice(next, next + MAX_LOOKAHEAD)
        .findIndex((candidate) => compareWords(line, candidate).similarity >= MIN_SIMILARITY);
      if (match < 0) {
        rows.push({ type: "removed", parts: [{ type: "removed", text: line }] });
        continue;
      }
      for (const extra of added.slice(next, next + match)) rows.push({ type: "added", parts: [{ type: "added", text: extra }] });
      rows.push({ type: "changed", parts: compareWords(line, added[next + match]!).parts });
      next += match + 1;
    }
    for (const line of added.slice(next)) rows.push({ type: "added", parts: [{ type: "added", text: line }] });
    removed = [];
    added = [];
  };
  for (const step of diffLists(normalizedLines(before), normalizedLines(after))) {
    if (step.type === "removed") removed.push(step.value);
    else if (step.type === "added") added.push(step.value);
    else {
      flush();
      rows.push({ type: "same", parts: [{ type: "same", text: step.value }] });
    }
  }
  flush();
  return rows;
}
