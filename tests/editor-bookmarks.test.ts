import { describe, expect, it } from "vitest";
import {
  normalizeDocumentBookmarkReferences,
  normalizeDocumentBookmarks,
} from "@/apps/web/lib/editor/bookmarks";

describe("editor bookmarks", () => {
  it("normalizes bookmark records and sorts by createdAt desc", () => {
    const bookmarks = normalizeDocumentBookmarks([
      {
        id: "bm-1",
        name: "Deliller",
        selectedText: "Deliller",
        createdAt: "2026-03-01T10:00:00.000Z",
        from: 5,
        to: 12,
      },
      {
        id: "bm-2",
        name: "Sonuc",
        selectedText: "Sonuc ve Talep",
        createdAt: "2026-03-02T10:00:00.000Z",
      },
      {
        id: "bm-1",
        name: "Tekrar",
        selectedText: "x",
        createdAt: "2026-03-03T10:00:00.000Z",
      },
    ]);

    expect(bookmarks.map((item) => item.id)).toEqual(["bm-2", "bm-1"]);
    expect(bookmarks[1]?.from).toBe(5);
    expect(bookmarks[1]?.to).toBe(12);
  });

  it("drops invalid bookmark records and applies fallbacks", () => {
    const bookmarks = normalizeDocumentBookmarks([
      null,
      {},
      { name: "  ", selectedText: "  " },
      {
        name: "",
        selectedText: "Secim",
        createdAt: "gecersiz",
        from: -1,
        to: 0,
      },
    ]);

    expect(bookmarks).toHaveLength(1);
    expect(bookmarks[0]?.name).toBe("Secim");
    expect(bookmarks[0]?.createdAt).toBe(new Date(0).toISOString());
    expect(bookmarks[0]?.from).toBeUndefined();
    expect(bookmarks[0]?.to).toBeUndefined();
  });

  it("normalizes cross references and removes duplicates", () => {
    const refs = normalizeDocumentBookmarkReferences([
      {
        id: "xref-1",
        bookmarkId: "bm-2",
        label: "Bkz: Sonuc",
        createdAt: "2026-03-02T10:00:00.000Z",
      },
      {
        id: "xref-1",
        bookmarkId: "bm-2",
        label: "Tekrar",
        createdAt: "2026-03-03T10:00:00.000Z",
      },
      {
        bookmarkId: "bm-1",
        label: "Bkz: Deliller",
        createdAt: "2026-03-01T10:00:00.000Z",
      },
    ]);

    expect(refs).toHaveLength(2);
    expect(refs[0]?.id).toBe("xref-1");
    expect(refs[1]?.bookmarkId).toBe("bm-1");
  });
});
