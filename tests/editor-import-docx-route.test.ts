import { beforeEach, describe, expect, it, vi } from "vitest";

const { convertToHtmlMock } = vi.hoisted(() => ({
  convertToHtmlMock: vi.fn(),
}));

vi.mock("mammoth", () => ({
  default: {
    convertToHtml: convertToHtmlMock,
  },
}));

import { POST } from "@/apps/web/app/api/editor/import-docx/route";

describe("POST /api/editor/import-docx", () => {
  beforeEach(() => {
    convertToHtmlMock.mockReset();
  });

  it("returns 400 when file is missing", async () => {
    const request = new Request("http://localhost/api/editor/import-docx", {
      method: "POST",
      body: new FormData(),
    });

    const response = await POST(request);
    expect(response.status).toBe(400);
  });

  it("returns 400 for non-docx file", async () => {
    const form = new FormData();
    form.set("file", new File(["x"], "not-docx.txt", { type: "text/plain" }));

    const request = new Request("http://localhost/api/editor/import-docx", {
      method: "POST",
      body: form,
    });

    const response = await POST(request);
    expect(response.status).toBe(400);
  });

  it("returns sanitized html and warnings for valid docx", async () => {
    convertToHtmlMock.mockResolvedValue({
      value: '<p>Metin</p><script>alert(1)</script><p onclick="alert(2)">x</p>',
      messages: [{ message: "style fallback" }],
    });

    const form = new FormData();
    form.set(
      "file",
      new File([new Uint8Array([1, 2, 3])], "ornek.docx", {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
    );

    const request = new Request("http://localhost/api/editor/import-docx", {
      method: "POST",
      body: form,
    });

    const response = await POST(request);
    expect(response.status).toBe(200);

    const payload = (await response.json()) as {
      html: string;
      warnings: string[];
    };

    expect(payload.html).toContain("<p>Metin</p>");
    expect(payload.html).not.toContain("<script>");
    expect(payload.html).not.toContain("onclick=");
    expect(payload.warnings).toEqual(["style fallback"]);
  });
});
