import { beforeEach, describe, expect, it } from "vitest";
import { readOldDocuments, removeOldDocument } from "@/lib/udf/old-editor-documents";
import { ownWord, readOwnWords, readProofingOn, saveOwnWords, saveProofingOn, skipIssue } from "@/lib/udf/proofing/preferences";

const data = new Map<string, string>();
const store = {
  getItem: (key: string) => data.get(key) ?? null,
  setItem: (key: string, value: string) => void data.set(key, value),
  removeItem: (key: string) => void data.delete(key),
};
const INDEX = "editor-unified:document-index";
const addOld = (id: string, text: string) =>
  data.set(
    `editor-unified:draft:${id}`,
    JSON.stringify({ canonical: { content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] } } }),
  );

beforeEach(() => data.clear());

describe("eski editörün belgeleri", () => {
  it("dolu belgeleri okur, boş ve bozuk olanları atlar", () => {
    data.set(INDEX, JSON.stringify([{ id: "a", title: "İhtarname", updatedAt: "2026-12-20T10:00:00.000Z" }, { id: "b" }, { id: "c" }, { id: "d" }, null]));
    addOld("a", "Sayın muhatap");
    addOld("b", "Belge metnini yazın...");
    data.set("editor-unified:draft:c", "{bozuk");
    expect(readOldDocuments(store)).toMatchObject([{ id: "a", name: "İhtarname", savedAt: "2026-12-20T10:00:00.000Z" }]);
  });

  it("yalnız istenen belgeyi siler", () => {
    data.set(INDEX, JSON.stringify([{ id: "a" }, { id: "b" }]));
    addOld("a", "Bir");
    addOld("b", "İki");
    removeOldDocument(store, "a");
    expect(readOldDocuments(store).map((item) => item.id)).toEqual(["b"]);
    expect(data.has("editor-unified:draft:a")).toBe(false);
  });

  it("bozuk dizinde boş liste verir", () => {
    data.set(INDEX, "{");
    expect(readOldDocuments(store)).toEqual([]);
  });
});

describe("yazım denetimi tercihleri", () => {
  it("baştan açıktır, kapatılınca kapalı kalır", () => {
    expect(readProofingOn(store)).toBe(true);
    saveProofingOn(store, false);
    expect(readProofingOn(store)).toBe(false);
  });

  it("sözlüğü kullanıcıya göre ayırır ve sözcüğü ekleriyle tanır", () => {
    saveOwnWords(store, "a", [ownWord("Aksoylu’nun")]);
    expect(readOwnWords(store, "b")).toEqual([]);
    const own = readOwnWords(store, "a");
    for (const text of ["Aksoylu", "Aksoylu'ya", "Aksoylular"]) expect(skipIssue(text, "spelling", own, new Set())).toBe(true);
    expect(skipIssue("Aksoy", "spelling", own, new Set())).toBe(false);
    expect(skipIssue(" ,", "punctuation", own, new Set())).toBe(false);
  });
});
