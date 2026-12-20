import { describe, expect, it } from "vitest";
import {
  filterDocumentRevisions,
  normalizeDocumentRevisions,
} from "@/apps/web/lib/editor/revisions";

describe("editor revisions", () => {
  it("normalizes revision records and sorts by createdAt desc", () => {
    const revisions = normalizeDocumentRevisions([
      {
        id: "r-1",
        selectedText: "metin",
        proposedText: "yeni metin",
        note: "not",
        createdAt: "2026-03-01T10:00:00.000Z",
        status: "OPEN",
        source: "MANUAL",
        from: 5,
        to: 12,
      },
      {
        id: "r-2",
        selectedText: "eski",
        proposedText: "yeni",
        note: "",
        createdAt: "2026-03-02T10:00:00.000Z",
        status: "ACCEPTED",
        source: "AI",
        resolvedAt: "2026-03-02T11:00:00.000Z",
      },
    ]);

    expect(revisions.map((item) => item.id)).toEqual(["r-2", "r-1"]);
    expect(revisions[1]?.from).toBe(5);
    expect(revisions[1]?.to).toBe(12);
  });

  it("filters revision list by status", () => {
    const revisions = normalizeDocumentRevisions([
      {
        id: "open",
        selectedText: "a",
        proposedText: "b",
        note: "",
        createdAt: "2026-03-01T10:00:00.000Z",
        status: "OPEN",
      },
      {
        id: "accepted",
        selectedText: "x",
        proposedText: "y",
        note: "",
        createdAt: "2026-03-02T10:00:00.000Z",
        status: "ACCEPTED",
        resolvedAt: "2026-03-02T10:30:00.000Z",
      },
      {
        id: "rejected",
        selectedText: "m",
        proposedText: "n",
        note: "",
        createdAt: "2026-03-03T10:00:00.000Z",
        status: "REJECTED",
        resolvedAt: "2026-03-03T10:30:00.000Z",
      },
    ]);

    expect(filterDocumentRevisions(revisions, "ALL").length).toBe(3);
    expect(filterDocumentRevisions(revisions, "OPEN").map((item) => item.id)).toEqual([
      "open",
    ]);
    expect(
      filterDocumentRevisions(revisions, "ACCEPTED").map((item) => item.id),
    ).toEqual(["accepted"]);
    expect(
      filterDocumentRevisions(revisions, "REJECTED").map((item) => item.id),
    ).toEqual(["rejected"]);
  });
});
