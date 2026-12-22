import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Editor, JSONContent } from "@tiptap/react";
import {
  INTERNAL_UDF_FRAGMENT_MIME,
} from "@/apps/web/lib/editor/clipboard/types";
import { pasteInternalUdfFragment } from "@/apps/web/lib/editor/clipboard/pasteInternalUdfFragment";
import { renderUyapCompatibleHtml } from "@/apps/web/lib/editor/clipboard/renderUyapCompatibleHtml";
import { exportUdfFromEditorJson } from "@/apps/web/lib/editor/udf/exportUdf";
import { mapEditorJsonToDocModel } from "@/apps/web/lib/editor/udf/mapEditorToDocModel";
import { readStoredZipEntryMap } from "@/apps/web/lib/editor/udf/readZip";
import { firstChild, parseXml, type XmlNode } from "@/apps/web/lib/editor/udf/xmlParser";

interface GoldenFixture {
  id: string;
  document: JSONContent;
}

function createMockEditor() {
  const inserted: unknown[] = [];

  const editor = {
    chain() {
      return {
        focus() {
          return {
            insertContent(payload: unknown) {
              inserted.push(payload);
              return {
                run() {
                  return true;
                },
              };
            },
          };
        },
      };
    },
  } as unknown as Editor;

  return { editor, inserted };
}

function createDataTransfer(map: Record<string, string>): DataTransfer {
  return {
    getData(type: string) {
      return map[type] ?? "";
    },
    items: [],
  } as unknown as DataTransfer;
}

function loadFixtures(): GoldenFixture[] {
  const fixturePath = path.resolve(
    process.cwd(),
    "tests/fixtures/udf-golden/documents.json",
  );
  const raw = readFileSync(fixturePath, "utf-8");
  return JSON.parse(raw) as GoldenFixture[];
}

/** Her metin parçası metnin içinde kalmalı, parçalar bitişik olmalı ve paragraflar satır sonuyla bitmeli. */
function assertOffsetIntegrity(contentXml: string) {
  const template = firstChild(parseXml(contentXml), "template")!;
  const text = firstChild(template, "content")!.cdata ?? "";
  let cursor = 0;
  const visit = (node: XmlNode) => {
    if (node.attrs.startOffset !== undefined) {
      expect(Number(node.attrs.startOffset)).toBe(cursor);
      expect(Number(node.attrs.length)).toBeGreaterThan(0);
      cursor += Number(node.attrs.length);
      expect(cursor).toBeLessThanOrEqual(text.length);
    }
    node.children.forEach(visit);
    if (node.name === "paragraph") expect(text[cursor - 1]).toBe("\n");
  };
  visit(firstChild(template, "elements")!);
  expect(text.slice(cursor)).toBe("\n");
}

describe("UDF compatibility harness (golden fixtures)", () => {
  const fixtures = loadFixtures();
  const expectedScenarioIds = [
    "scenario-01-plain-text-only",
    "scenario-02-bold-italic-underline",
    "scenario-03-font-family-size",
    "scenario-04-alignments",
    "scenario-05-empty-lines",
    "scenario-06-tab-characters",
    "scenario-07-simple-table",
    "scenario-08-multiline-cell",
    "scenario-09-large-document",
    "scenario-10-mixed-formatting-and-table",
  ];

  it("covers all 10 planned compatibility scenarios", () => {
    const fixtureIds = fixtures.map((item) => item.id);
    expect(fixtureIds).toEqual(expectedScenarioIds);
  });

  for (const fixture of fixtures) {
    it(`exports valid udf archive for fixture: ${fixture.id}`, () => {
      const exported = exportUdfFromEditorJson(fixture.document);
      const entryMap = readStoredZipEntryMap(exported.archive);
      const contentXml = new TextDecoder().decode(entryMap["content.xml"]);

      expect(Object.keys(entryMap)).toEqual(["content.xml"]);
      expect(contentXml).toBe(exported.contentXml);
      expect(contentXml).toContain('<template format_id="1.8"');
      expect(exported.validation).toEqual({ ok: true, issues: [] });
      assertOffsetIntegrity(contentXml);

      expect(contentXml).toMatchSnapshot(`${fixture.id}.content.xml`);
      expect(exported.warnings.map((warning) => warning.message)).toMatchSnapshot(`${fixture.id}.warnings`);
    });

    it(`validates clipboard compatibility paths for fixture: ${fixture.id}`, () => {
      const model = mapEditorJsonToDocModel(fixture.document);
      const uyapHtml = renderUyapCompatibleHtml(model);
      expect(uyapHtml).toContain("<div");
      expect(uyapHtml).toContain("font-family:");

      const { editor, inserted } = createMockEditor();
      const payload = JSON.stringify({
        schema: "marinantex.udf-fragment",
        version: 1,
        createdAt: "2026-03-06T00:00:00.000Z",
        tiptapNodes: fixture.document.content ?? [],
        docModel: model,
      });

      const dataTransfer = createDataTransfer({
        [INTERNAL_UDF_FRAGMENT_MIME]: payload,
        "text/plain": "fallback",
      });

      const result = pasteInternalUdfFragment(editor, dataTransfer);
      expect(result.handled).toBe(true);
      expect(result.mode).toBe("custom");
      expect(inserted).toHaveLength(1);
    });
  }
});
