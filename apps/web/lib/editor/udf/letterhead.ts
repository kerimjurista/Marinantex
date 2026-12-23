import type { JSONContent } from "@tiptap/react";
import { mapEditorJsonToDocModel } from "./mapEditorToDocModel";
import { plainText } from "./readTemplate";
import type { DocAlignment, DocPage, ImageNode, InlineStyle, ParagraphNode, UdfPagePart, UdfSource } from "./types";
import { ptToPx } from "./units";
import { contentWidthPt, placeBesidePageNumber, readPageMargins, resolvePagePart } from "./xmlBuilder";

export type PageNumbering = "none" | "current" | "total";

export interface Letterhead {
  header: UdfPagePart | null;
  footer: UdfPagePart | null;
  numbering: PageNumbering;
}

export interface LetterheadForm {
  officeName: string;
  details: string;
  alignment: Exclude<DocAlignment, "justify">;
  logo: Pick<ImageNode, "mime" | "base64" | "widthPt" | "heightPt"> | null;
  firstPageOnly: boolean;
  footerText: string;
  numbering: PageNumbering;
}

const FONT = '"Times New Roman", Times, serif';

/** Öznitelikler, UYAP Editör'ün yazdığı dosyalardaki gibidir. */
const NUMBER_ATTRS: Record<Exclude<PageNumbering, "none">, Record<string, string>> = {
  current: { "pageNumber-spec": "BSP32_40" },
  total: {
    "pageNumber-spec": "BSP32_2088",
    "pageNumber-seperator": "/",
    "pageNumber-fontBold": "false",
    "pageNumber-fontItalic": "false",
  },
};
const COMMON_NUMBER_ATTRS = {
  "pageNumber-color": "-16777216",
  "pageNumber-fontFace": "Arial",
  "pageNumber-fontSize": "11",
  "pageNumber-foreStr": "",
  "pageNumber-pageStartNumStr": "",
};

function line(text: string, alignment: DocAlignment, sizePt: number, style: InlineStyle = {}): ParagraphNode {
  return {
    kind: "paragraph",
    alignment,
    inlines: text ? [{ kind: "text", text, style: { fontFamily: FONT, fontSize: ptToPx(sizePt), ...style } }] : [],
    preserveEmpty: !text,
    sourceNodeType: "letterhead",
  };
}

function textLines(value: string): string[] {
  return value.split("\n").map((item) => item.trim()).filter(Boolean);
}

export function buildLetterhead(form: LetterheadForm): Letterhead {
  const body = [
    ...(form.logo ? [{ kind: "image" as const, alignment: form.alignment, ...form.logo }] : []),
    ...textLines(form.officeName).map((text) => line(text, form.alignment, 14, { bold: true })),
    ...textLines(form.details).map((text) => line(text, form.alignment, 10)),
  ];
  const footer = textLines(form.footerText).map((text) => line(text, "center", 9));
  return {
    // Antetin altındaki boş satır, metnin antete yapışmasını önler.
    header: body.length
      ? { attrs: form.firstPageOnly ? { stopPage: "1" } : {}, blocks: [...body, line("", form.alignment, 10)] }
      : null,
    footer: footer.length ? { attrs: {}, blocks: footer } : null,
    numbering: form.numbering,
  };
}

/** Belgedeki antet, altbilgi ve sayfa numarası biçimi. */
export function readLetterhead(content: JSONContent): Letterhead {
  // Antet editörün sayfa ayarlarından da değişebilir; geçerli olan oradaki hâlidir.
  const mapped = mapEditorJsonToDocModel({ ...content, content: [] });
  const model = { ...mapped, page: mapped.page ?? mapped.source?.page };
  const header = resolvePagePart(model, "header");
  const footer = resolvePagePart(model, "footer");
  const hasText = footer?.blocks.some((block) => block.kind !== "paragraph" || block.inlines.length);
  return {
    header,
    footer: hasText ? footer : null,
    numbering: model.page?.showPageNumbers ? (footer?.attrs["pageNumber-seperator"] ? "total" : "current") : "none",
  };
}

/** Anteti belgeye uygular; gövde ve kenar boşlukları değişmez. */
export function applyLetterhead(content: JSONContent, { header, footer, numbering }: Letterhead): JSONContent {
  const root = content as { udfSource?: UdfSource; pageMeta?: Record<string, unknown> | null };
  const meta = root.pageMeta ?? {};
  const kept = Object.entries(footer?.attrs ?? {}).filter(([name]) => !name.startsWith("pageNumber-"));
  const numberAttrs = numbering === "none" ? {} : { ...COMMON_NUMBER_ATTRS, ...NUMBER_ATTRS[numbering] };
  const margins = readPageMargins(meta.pageMargins);
  const page: DocPage = {
    ...(margins ? { margins } : {}),
    orientation: meta.pageOrientation === "landscape" ? "landscape" : "portrait",
    marginPreset: meta.pageMarginPreset === "narrow" || meta.pageMarginPreset === "wide" ? meta.pageMarginPreset : "normal",
    headerText: plainText(header ?? undefined),
    footerText: plainText(footer ?? undefined),
    showPageNumbers: numbering !== "none",
  };
  const previous = root.udfSource;
  // Dosyanın tam kenar boşlukları, ancak kullanıcı hazır ayarı değiştirmediyse geçerlidir.
  const samePage =
    previous && previous.page.marginPreset === page.marginPreset && previous.page.orientation === page.orientation;
  const pageFormat = samePage ? previous.pageFormat : {};
  const width = contentWidthPt({ schemaVersion: 1, blocks: [], warnings: [], page, source: { pageFormat, page } });
  const footerBlocks = footer?.blocks ?? [line("", "center", 9)];
  const addsNumber = numbering !== "none" && !footer?.attrs["pageNumber-spec"];
  const footerPart: UdfPagePart | undefined =
    footer || numbering !== "none"
      ? {
          attrs: { ...Object.fromEntries(kept), ...numberAttrs },
          blocks: addsNumber ? placeBesidePageNumber(footerBlocks, width) : footerBlocks,
        }
      : undefined;
  return {
    ...content,
    pageMeta: {
      ...meta,
      headerText: page.headerText,
      footerText: page.footerText,
      showPageNumbers: page.showPageNumbers,
      pageOrientation: page.orientation,
      pageMarginPreset: page.marginPreset,
    },
    udfSource: {
      pageFormat,
      page,
      ...(header ? { header } : {}),
      ...(footerPart ? { footer: footerPart } : {}),
    },
  } as JSONContent;
}
