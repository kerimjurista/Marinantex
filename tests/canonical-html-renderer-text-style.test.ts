import { describe, expect, it } from "vitest";
import { renderCanonicalToPrintHtml } from "@/apps/api/src/exports/utils/canonical-html-renderer";

describe("canonical html renderer text styles", () => {
  it("renders textStyle and highlight marks as inline styles", () => {
    const html = renderCanonicalToPrintHtml({
      documentTitle: "Style Test",
      status: "DRAFT",
      generatedAtIso: "2026-03-27T00:00:00.000Z",
      root: {
        content: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "Vurgulu Metin",
                  marks: [
                    {
                      type: "textStyle",
                      attrs: {
                        color: "#336699",
                        fontSize: "14px",
                        fontFamily: "'Times New Roman',serif",
                      },
                    },
                    { type: "highlight", attrs: { color: "#ffff00" } },
                  ],
                },
              ],
            },
          ],
        },
      },
    });

    expect(html).toContain("color:#336699");
    expect(html).toContain("font-size:14px");
    expect(html).toContain("font-family:&#39;Times New Roman&#39;,serif");
    expect(html).toContain("background-color:#ffff00");
  });
});
