import { describe, expect, it } from "vitest";
import { dropOldest, isBlank, keepRecent, readDocuments, removeDocument, saveTemplate, uniqueName, type BrowserDocument } from "@/lib/udf/browser-documents";

const KEY = "belgeler";
const item = (id: string, text = id): BrowserDocument => ({
  id,
  name: id,
  content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] },
  savedAt: "2026-12-22T10:00:00.000Z",
});

function memoryStore(limit = Infinity) {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (value.length > limit) throw new Error("QuotaExceededError");
      values.set(key, value);
    },
  };
}
const ids = (store: ReturnType<typeof memoryStore>) => readDocuments(store, KEY).map(({ id }) => id);

describe("tarayıcıda saklanan belgeler", () => {
  it("son 10 belgeyi tutar, aynı belgeyi iki kez yazmaz", () => {
    const store = memoryStore();
    for (let index = 1; index <= 12; index += 1) keepRecent(store, KEY, item(`b${index}`));
    keepRecent(store, KEY, item("b5", "yeni hâli"));
    expect(ids(store)).toEqual(["b5", "b12", "b11", "b10", "b9", "b8", "b7", "b6", "b4", "b3"]);
    expect(JSON.stringify(readDocuments(store, KEY)[0])).toContain("yeni hâli");
  });

  it("yer yetmezse en eskiyi bırakır, hiç sığmayan belgede eskileri silmez", () => {
    const store = memoryStore(400);
    keepRecent(store, KEY, item("a"));
    keepRecent(store, KEY, item("b"));
    expect(keepRecent(store, KEY, item("c"))).toBe(true);
    expect(ids(store)).toEqual(["c", "b"]);
    expect(keepRecent(store, KEY, item("d", "x".repeat(500)))).toBe(false);
    expect(ids(store)).toEqual(["c", "b"]);
    expect(saveTemplate(store, KEY, item("e"))).toBe(false);
    expect([dropOldest(store, KEY), dropOldest(store, KEY), dropOldest(store, KEY)]).toEqual([true, true, false]);
  });

  it("siler, bozuk kaydı yok sayar, boş belgeyi ve aynı adı tanır", () => {
    const store = memoryStore();
    saveTemplate(store, KEY, item("a"));
    saveTemplate(store, KEY, item("b"));
    expect(removeDocument(store, KEY, "a").map(({ id }) => id)).toEqual(["b"]);
    store.setItem(KEY, "bozuk{");
    expect(ids(store)).toEqual([]);
    expect([isBlank({ type: "doc", content: [{ type: "paragraph" }] }), isBlank(item("a").content), isBlank({ type: "doc", content: [{ type: "inlineImage" }] })]).toEqual([true, false, false]);
    expect(uniqueName("Vekâlet", ["Vekâlet", "Vekâlet (2)"])).toBe("Vekâlet (3)");
  });
});
