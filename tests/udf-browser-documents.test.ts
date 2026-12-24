import { describe, expect, it } from "vitest";
import { adoptVisitorDocuments, draftStorageKey, dropOldest, isBlank, keepRecent, readDocuments, recentKey, removeDocument, removeSaved, saveTemplate, templatesKey, uniqueName, unlinkAccount, type BrowserDocument } from "@/lib/udf/browser-documents";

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
    removeItem: (key: string) => void values.delete(key),
  };
}
const ids = (store: ReturnType<typeof memoryStore>) => readDocuments(store, KEY).map(({ id }) => id);

describe("tarayıcıda saklanan belgeler", () => {
  it("son 60 belgeyi tutar, aynı belgeyi iki kez yazmaz", () => {
    const store = memoryStore();
    for (let index = 1; index <= 62; index += 1) keepRecent(store, KEY, item(`b${index}`));
    keepRecent(store, KEY, item("b5", "yeni hâli"));
    expect(ids(store)).toHaveLength(60);
    expect(ids(store).slice(0, 3)).toEqual(["b5", "b62", "b61"]);
    expect(ids(store)).not.toContain("b2");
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

describe("girişsiz yazılan belgeler hesaba geçer", () => {
  const draft = (id: string) => JSON.stringify(item(id));
  const names = (store: ReturnType<typeof memoryStore>, key: string) => readDocuments(store, key).map(({ id }) => id);

  it("hesapta taslak yoksa taslak açık belge olur ve sonraki ziyaretçiye görünmez", () => {
    const store = memoryStore();
    store.setItem(draftStorageKey("visitor"), draft("misafir"));
    saveTemplate(store, templatesKey("visitor"), item("kalıp"));
    expect(adoptVisitorDocuments(store, "uye")).toBe(true);
    expect(store.getItem(draftStorageKey("uye"))).toBe(draft("misafir"));
    expect([store.getItem(draftStorageKey("visitor")), store.getItem(templatesKey("visitor"))]).toEqual([null, null]);
    expect(names(store, templatesKey("uye"))).toEqual(["kalıp"]);
    expect(adoptVisitorDocuments(store, "uye")).toBe(false);
  });

  it("hesabın kendi taslağı ve belgeleri durur, misafirinki önceki belgelere eklenir", () => {
    const store = memoryStore();
    store.setItem(draftStorageKey("uye"), draft("benim"));
    keepRecent(store, recentKey("uye"), item("eskim"));
    store.setItem(draftStorageKey("visitor"), draft("misafir"));
    keepRecent(store, recentKey("visitor"), item("misafir eski"));
    expect(adoptVisitorDocuments(store, "uye")).toBe(true);
    expect(store.getItem(draftStorageKey("uye"))).toBe(draft("benim"));
    expect(names(store, recentKey("uye"))).toEqual(["misafir", "eskim", "misafir eski"]);
  });

  it("yer yoksa belge eski yerinde kalır, girişsiz görünümde bir şey taşınmaz", () => {
    const store = memoryStore(200);
    store.setItem(draftStorageKey("visitor"), draft("m"));
    const full = { ...store, setItem: () => { throw new Error("QuotaExceededError"); } };
    expect(adoptVisitorDocuments(full, "uye")).toBe(false);
    expect(store.getItem(draftStorageKey("visitor"))).toBe(draft("m"));
    expect(adoptVisitorDocuments(store, "visitor")).toBe(false);
  });
});

describe("hesaptaki taslağın tarayıcıdaki kopyası", () => {
  const linked = (id: string, account: string) => ({ ...item(id), account: { id: account, revision: 1 } });

  it("aynı taslak listede bir kez durur, hesaba yazılınca kalkar", () => {
    const store = memoryStore();
    keepRecent(store, KEY, linked("a", "t1"));
    keepRecent(store, KEY, linked("b", "t1"));
    keepRecent(store, KEY, item("c"));
    expect(readDocuments(store, KEY).map(({ id }) => id)).toEqual(["c", "b"]);
    // Başka sekmenin gönderemediği yazı, bu sekmenin kaydıyla silinmez.
    removeSaved(store, KEY, "t1", item("eski"));
    expect(ids(store)).toEqual(["c", "b"]);
    removeSaved(store, KEY, "t1", item("b"));
    expect(ids(store)).toEqual(["c"]);
  });

  it("taslak hesaptan silinince kopya bağımsız kalır", () => {
    const store = memoryStore();
    keepRecent(store, KEY, linked("a", "t1"));
    unlinkAccount(store, KEY, "t1");
    removeSaved(store, KEY, "t1", item("a"));
    expect(readDocuments(store, KEY)).toEqual([item("a")]);
  });
});
