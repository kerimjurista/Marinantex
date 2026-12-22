import type { JSONContent } from "@tiptap/react";
import { mapEditorJsonToDocModel } from "./mapEditorToDocModel";
import type { DocModel, DocWarning } from "./types";
import { buildUdfContentXml } from "./xmlBuilder";
import type { UdfValidationResult } from "./validateUdf";
import { validateUdfContentXml } from "./validateUdf";
import { buildZipArchive } from "./zip";

export interface UdfExportResult {
  archive: Uint8Array;
  contentXml: string;
  docModel: DocModel;
  warnings: DocWarning[];
  validation: UdfValidationResult;
}

export function exportUdfFromEditorJson(content: JSONContent): UdfExportResult {
  const docModel = mapEditorJsonToDocModel(content);
  const { contentXml, warnings } = buildUdfContentXml(docModel);

  return {
    archive: buildZipArchive([{ name: "content.xml", data: contentXml }]),
    contentXml,
    docModel,
    warnings: [...docModel.warnings, ...warnings],
    validation: validateUdfContentXml(contentXml),
  };
}

/** Aynı uyarıyı bir kez gösterir. */
export function uniqueWarningMessages(warnings: DocWarning[]): string[] {
  return [...new Set(warnings.map((warning) => warning.message))];
}
