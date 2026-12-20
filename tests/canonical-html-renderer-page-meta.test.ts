import { describe, expect, it } from "vitest";
import { renderCanonicalToPrintHtml } from "@/apps/api/src/exports/utils/canonical-html-renderer";

describe("canonical html renderer page meta", () => {
  it("renders header, footer and page number when page meta exists", () => {
    const html = renderCanonicalToPrintHtml({
      documentTitle: "Page Meta Test",
      status: "DRAFT",
      generatedAtIso: "2026-03-27T00:00:00.000Z",
      root: {
        content: {
          type: "doc",
          pageMeta: {
            headerText: "UST BILGI SATIRI",
            footerText: "ALT BILGI SATIRI",
            showPageNumbers: true,
          },
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "Belge govdesi" }],
            },
          ],
        },
      },
    });

    expect(html).toContain('class="page-meta-header"');
    expect(html).toContain("UST BILGI SATIRI");
    expect(html).toContain('class="page-meta-footer"');
    expect(html).toContain("ALT BILGI SATIRI");
    expect(html).toContain('class="page-number"');
    expect(html).toContain("Sayfa 1");
  });

  it("does not render page meta wrappers when page meta is absent", () => {
    const html = renderCanonicalToPrintHtml({
      documentTitle: "Page Meta Yok",
      status: "DRAFT",
      generatedAtIso: "2026-03-27T00:00:00.000Z",
      root: {
        content: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "Belge govdesi" }],
            },
          ],
        },
      },
    });

    expect(html).not.toContain('class="page-meta-header"');
    expect(html).not.toContain('class="page-meta-footer"');
    expect(html).not.toContain('class="page-number"');
  });

  it("renders landscape size and narrow margins when page layout meta is set", () => {
    const html = renderCanonicalToPrintHtml({
      documentTitle: "Page Layout Test",
      status: "DRAFT",
      generatedAtIso: "2026-03-27T00:00:00.000Z",
      root: {
        content: {
          type: "doc",
          pageMeta: {
            pageOrientation: "landscape",
            pageMarginPreset: "narrow",
          },
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "Belge govdesi" }],
            },
          ],
        },
      },
    });

    expect(html).toContain("size: A4 landscape;");
    expect(html).toContain("margin: 12mm 12mm 12mm 12mm;");
    expect(html).toContain("width: 1123px;");
    expect(html).toContain("min-height: 794px;");
    expect(html).toContain('class="page page-landscape"');
  });
});
