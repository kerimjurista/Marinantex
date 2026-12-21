import { Injectable } from "@nestjs/common";
import {
  AlignmentType,
  Document,
  Footer,
  Header,
  HeadingLevel,
  type ISectionPropertiesOptions,
  Packer,
  PageOrientation,
  PageNumber,
  Paragraph,
  TextRun,
  type IParagraphOptions,
  type ParagraphChild,
} from "docx";

interface MarkNode {
  type?: string;
  attrs?: Record<string, unknown>;
}

interface ContentNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  marks?: MarkNode[];
  content?: ContentNode[];
}

interface PageMeta {
  headerText: string;
  footerText: string;
  showPageNumbers: boolean;
  pageOrientation: "portrait" | "landscape";
  pageMarginPreset: "normal" | "narrow" | "wide";
}

const PAGE_MARGIN_PRESETS_MM: Record<
  PageMeta["pageMarginPreset"],
  { top: number; right: number; bottom: number; left: number }
> = {
  normal: { top: 24, right: 20, bottom: 24, left: 20 },
  narrow: { top: 12, right: 12, bottom: 12, left: 12 },
  wide: { top: 30, right: 25, bottom: 30, left: 25 },
};

const A4_PAGE_SIZE_TWIP = {
  portrait: {
    width: 11906,
    height: 16838,
  },
  landscape: {
    width: 16838,
    height: 11906,
  },
} as const;

@Injectable()
export class DocxRendererService {
  async renderCanonicalToDocxBuffer(
    title: string,
    root: Record<string, unknown>,
  ): Promise<Buffer> {
    const contentCandidate = root.content;
    const docNode =
      contentCandidate && typeof contentCandidate === "object"
        ? (contentCandidate as ContentNode)
        : ({ type: "doc", content: [] } as ContentNode);

    const children = Array.isArray(docNode.content) ? docNode.content : [];
    const paragraphs: Paragraph[] = [];
    const footnotes: string[] = [];
    const pageMeta = this.extractPageMeta(docNode);

    paragraphs.push(
      new Paragraph({
        heading: HeadingLevel.TITLE,
        children: [new TextRun({ text: title, bold: true })],
        spacing: { after: 280 },
      }),
    );

    for (const node of children) {
      paragraphs.push(...this.renderBlock(node, footnotes));
    }

    if (footnotes.length > 0) {
      paragraphs.push(
        new Paragraph({
          text: "",
          spacing: { after: 120 },
        }),
      );
      paragraphs.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_3,
          children: [new TextRun({ text: "Dipnotlar", bold: true })],
          spacing: { after: 200 },
        }),
      );
      footnotes.forEach((item, index) => {
        paragraphs.push(
          new Paragraph({
            children: [new TextRun({ text: `[${index + 1}] ${item}` })],
            spacing: { after: 120 },
          }),
        );
      });
    }

    if (paragraphs.length === 1) {
      paragraphs.push(new Paragraph({ text: "" }));
    }

    const sectionPage = this.buildSectionPageSettings(pageMeta);
    const sectionProperties: ISectionPropertiesOptions = sectionPage
      ? { page: sectionPage }
      : {};

    const section: {
      properties: ISectionPropertiesOptions;
      children: Paragraph[];
      headers?: { default: Header };
      footers?: { default: Footer };
    } = {
      properties: sectionProperties,
      children: paragraphs,
    };

    if (pageMeta?.headerText) {
      section.headers = {
        default: new Header({
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: [new TextRun({ text: pageMeta.headerText, size: 20 })],
            }),
          ],
        }),
      };
    }

    if (pageMeta && (pageMeta.footerText || pageMeta.showPageNumbers)) {
      const footerChildren: ParagraphChild[] = [];
      if (pageMeta.footerText) {
        footerChildren.push(new TextRun({ text: pageMeta.footerText, size: 20 }));
      }
      if (pageMeta.showPageNumbers) {
        if (pageMeta.footerText) {
          footerChildren.push(new TextRun({ text: "   " }));
        }
        footerChildren.push(new TextRun({ text: "Sayfa ", size: 20 }));
        footerChildren.push(new TextRun({ children: [PageNumber.CURRENT], size: 20 }));
      }
      section.footers = {
        default: new Footer({
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              children: footerChildren.length ? footerChildren : [new TextRun("")],
            }),
          ],
        }),
      };
    }

    const doc = new Document({ sections: [section] });

    return Packer.toBuffer(doc);
  }

  private renderBlock(node: ContentNode, footnotes: string[]): Paragraph[] {
    const type = node.type ?? "paragraph";

    if (type === "heading") {
      const levelRaw = node.attrs?.level;
      const headingLevel =
        levelRaw === 1
          ? HeadingLevel.HEADING_1
          : levelRaw === 2
            ? HeadingLevel.HEADING_2
            : levelRaw === 3
              ? HeadingLevel.HEADING_3
              : HeadingLevel.HEADING_4;
      return [this.createParagraph(node, { heading: headingLevel }, footnotes)];
    }

    if (type === "paragraph") {
      return [this.createParagraph(node, undefined, footnotes)];
    }

    if (type === "blockquote") {
      return [
        this.createParagraph(node, {
          indent: { left: 720 },
        }, footnotes),
      ];
    }

    if (type === "bulletList") {
      const items = Array.isArray(node.content) ? node.content : [];
      return items.flatMap((item) => {
        const itemBlocks = Array.isArray(item.content) ? item.content : [];
        if (itemBlocks.length === 0) {
          return [new Paragraph({ text: "- " })];
        }
        return itemBlocks.map((inner) =>
          this.createParagraph(inner, {
            bullet: {
              level: 0,
            },
          }, footnotes),
        );
      });
    }

    if (type === "orderedList") {
      return this.renderOrderedList(node, footnotes);
    }

    if (type === "doc") {
      const nested = Array.isArray(node.content) ? node.content : [];
      return nested.flatMap((child) => this.renderBlock(child, footnotes));
    }

    return [this.createParagraph(node, undefined, footnotes)];
  }

  private createParagraph(
    node: ContentNode,
    extra?: Partial<IParagraphOptions>,
    footnotes: string[] = [],
    prefixRuns?: TextRun[],
  ): Paragraph {
    const runs = this.extractRuns(node, footnotes);
    const align = this.mapAlignment(node.attrs?.textAlign);
    const children = [...(prefixRuns || []), ...(runs.length > 0 ? runs : [new TextRun("")])];

    return new Paragraph({
      children,
      alignment: align,
      spacing: { after: 200 },
      ...extra,
    });
  }

  private renderOrderedList(
    node: ContentNode,
    footnotes: string[],
    hierarchyPath: number[] = [],
  ): Paragraph[] {
    const items = Array.isArray(node.content) ? node.content : [];
    const startRaw = node.attrs?.start;
    const start =
      typeof startRaw === "number" && Number.isFinite(startRaw) && startRaw > 0
        ? Math.floor(startRaw)
        : 1;
    const listStyleType = this.normalizeOrderedListStyle(node.attrs?.listStyleType);
    const legalHierarchy = this.normalizeOrderedListLegalHierarchy(
      node.attrs?.legalHierarchy,
    );

    return items.flatMap((item, index) => {
      const itemBlocks = Array.isArray(item.content) ? item.content : [];
      const itemNumber = start + index;
      const itemHierarchyPath = legalHierarchy
        ? [...hierarchyPath, itemNumber]
        : [];
      const prefixText = legalHierarchy
        ? `${itemHierarchyPath.join(".")}. `
        : `${this.formatOrderedListLabel(itemNumber, listStyleType)}. `;

      if (itemBlocks.length === 0) {
        return [
          new Paragraph({
            children: [new TextRun({ text: prefixText })],
          }),
        ];
      }

      const rendered: Paragraph[] = [];
      let hasPrefixParagraph = false;
      for (const inner of itemBlocks) {
        if (inner.type === "orderedList") {
          rendered.push(
            ...this.renderOrderedList(inner, footnotes, itemHierarchyPath),
          );
          continue;
        }
        if (!hasPrefixParagraph) {
          rendered.push(
            this.createParagraph(
              inner,
              undefined,
              footnotes,
              [new TextRun({ text: prefixText })],
            ),
          );
          hasPrefixParagraph = true;
          continue;
        }
        rendered.push(...this.renderBlock(inner, footnotes));
      }

      if (!hasPrefixParagraph) {
        rendered.unshift(
          new Paragraph({
            children: [new TextRun({ text: prefixText })],
          }),
        );
      }

      return rendered;
    });
  }

  private extractRuns(node: ContentNode, footnotes: string[]): TextRun[] {
    const children = Array.isArray(node.content) ? node.content : [];
    const runs: TextRun[] = [];

    for (const child of children) {
      if (child.type === "text") {
        const text = child.text ?? "";
        runs.push(
          new TextRun({
            text,
            bold: this.hasMark(child.marks, "bold"),
            italics: this.hasMark(child.marks, "italic"),
            underline: this.hasMark(child.marks, "underline") ? {} : undefined,
            strike: this.hasMark(child.marks, "strike"),
            color: this.resolveTextColor(child.marks),
            size: this.resolveFontSizeHalfPoint(child.marks),
            font: this.resolveFontFamily(child.marks),
            highlight: this.resolveHighlightColor(child.marks),
          }),
        );
      } else if (child.type === "hardBreak") {
        runs.push(new TextRun({ break: 1 }));
      } else if (child.type === "dynamicField") {
        const labelRaw = child.attrs?.label;
        const keyRaw = child.attrs?.fieldKey;
        const valueRaw = child.attrs?.value;
        const label =
          typeof labelRaw === "string"
            ? labelRaw
            : typeof keyRaw === "string"
              ? keyRaw
              : "Alan";
        const value = typeof valueRaw === "string" && valueRaw.length > 0 ? valueRaw : `{{${label}}}`;
        runs.push(
          new TextRun({
            text: value,
            underline: {},
            italics: true,
          }),
        );
      } else if (child.type === "footnote") {
        const rawContent = child.attrs?.content;
        const content =
          typeof rawContent === "string" && rawContent.trim().length > 0
            ? rawContent.trim()
            : "Dipnot";
        footnotes.push(content);
        const index = footnotes.length;
        runs.push(
          new TextRun({
            text: `[${index}]`,
            superScript: true,
          }),
        );
      } else if (Array.isArray(child.content)) {
        runs.push(...this.extractRuns(child, footnotes));
      }
    }

    return runs;
  }

  private hasMark(marks: MarkNode[] | undefined, type: string): boolean {
    return Boolean(marks?.some((mark) => mark.type === type));
  }

  private findMark(
    marks: MarkNode[] | undefined,
    type: string,
  ): MarkNode | null {
    return marks?.find((mark) => mark.type === type) ?? null;
  }

  private resolveTextColor(marks: MarkNode[] | undefined): string | undefined {
    const textStyle = this.findMark(marks, "textStyle");
    const raw = textStyle?.attrs?.color;
    if (typeof raw !== "string") return undefined;
    const value = raw.trim().replace(/^#/, "");
    if (/^[0-9a-fA-F]{6}$/u.test(value)) return value.toUpperCase();
    if (/^[0-9a-fA-F]{3}$/u.test(value)) {
      return value
        .split("")
        .map((item) => `${item}${item}`)
        .join("")
        .toUpperCase();
    }
    return undefined;
  }

  private resolveFontSizeHalfPoint(
    marks: MarkNode[] | undefined,
  ): number | undefined {
    const textStyle = this.findMark(marks, "textStyle");
    const raw = textStyle?.attrs?.fontSize;
    if (typeof raw !== "string") return undefined;
    const trimmed = raw.trim().toLowerCase();
    const numeric = Number.parseFloat(trimmed.replace(/[^\d.]+/gu, ""));
    if (!Number.isFinite(numeric) || numeric <= 0) return undefined;

    let halfPoint = numeric;
    if (trimmed.endsWith("px")) {
      halfPoint = numeric * 1.5;
    } else if (trimmed.endsWith("pt")) {
      halfPoint = numeric * 2;
    }
    const rounded = Math.round(halfPoint);
    return Math.min(144, Math.max(12, rounded));
  }

  private resolveFontFamily(marks: MarkNode[] | undefined): string | undefined {
    const textStyle = this.findMark(marks, "textStyle");
    const raw = textStyle?.attrs?.fontFamily;
    if (typeof raw !== "string") return undefined;
    const first = raw.split(",")[0]?.trim().replace(/^['"]|['"]$/gu, "");
    if (!first) return undefined;
    return first.slice(0, 64);
  }

  private resolveHighlightColor(
    marks: MarkNode[] | undefined,
  ): "yellow" | "green" | "cyan" | "magenta" | undefined {
    const highlight = this.findMark(marks, "highlight");
    const raw = highlight?.attrs?.color;
    if (typeof raw !== "string") return undefined;
    const value = raw.trim().toLowerCase();
    if (value === "#ffff00" || value === "yellow") return "yellow";
    if (value === "#00ff00" || value === "lime" || value === "green") return "green";
    if (value === "#00ffff" || value === "cyan") return "cyan";
    if (value === "#ff00ff" || value === "magenta") return "magenta";
    return undefined;
  }

  private extractPageMeta(root: ContentNode): PageMeta | null {
    const rootRecord = root as unknown as Record<string, unknown>;
    const raw = rootRecord.pageMeta;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const candidate = raw as Record<string, unknown>;
    const headerText =
      typeof candidate.headerText === "string" ? candidate.headerText.trim() : "";
    const footerText =
      typeof candidate.footerText === "string" ? candidate.footerText.trim() : "";
    const showPageNumbers = candidate.showPageNumbers === true;
    const pageOrientation = this.normalizePageOrientation(
      candidate.pageOrientation,
    );
    const pageMarginPreset = this.normalizePageMarginPreset(
      candidate.pageMarginPreset,
    );
    const hasCustomLayout =
      pageOrientation !== "portrait" || pageMarginPreset !== "normal";
    if (!headerText && !footerText && !showPageNumbers && !hasCustomLayout) {
      return null;
    }
    return {
      headerText,
      footerText,
      showPageNumbers,
      pageOrientation,
      pageMarginPreset,
    };
  }

  private normalizePageOrientation(value: unknown): PageMeta["pageOrientation"] {
    return value === "landscape" ? "landscape" : "portrait";
  }

  private normalizePageMarginPreset(value: unknown): PageMeta["pageMarginPreset"] {
    if (value === "narrow" || value === "wide") {
      return value;
    }
    return "normal";
  }

  private mmToTwip(valueMm: number): number {
    return Math.round(valueMm * 56.6929133858);
  }

  private buildSectionPageSettings(pageMeta: PageMeta | null): NonNullable<
    ISectionPropertiesOptions["page"]
  > | null {
    if (!pageMeta) return null;
    const pageSize = A4_PAGE_SIZE_TWIP[pageMeta.pageOrientation];
    const margin = PAGE_MARGIN_PRESETS_MM[pageMeta.pageMarginPreset];
    const orientation =
      pageMeta.pageOrientation === "landscape"
        ? PageOrientation.LANDSCAPE
        : PageOrientation.PORTRAIT;
    return {
      size: {
        width: pageSize.width,
        height: pageSize.height,
        orientation,
      },
      margin: {
        top: this.mmToTwip(margin.top),
        right: this.mmToTwip(margin.right),
        bottom: this.mmToTwip(margin.bottom),
        left: this.mmToTwip(margin.left),
        header: this.mmToTwip(10),
        footer: this.mmToTwip(10),
      },
    };
  }

  private normalizeOrderedListStyle(
    value: unknown,
  ): "decimal" | "lower-alpha" | "upper-alpha" | "lower-roman" | "upper-roman" {
    if (
      value === "lower-alpha" ||
      value === "upper-alpha" ||
      value === "lower-roman" ||
      value === "upper-roman"
    ) {
      return value;
    }
    return "decimal";
  }

  private normalizeOrderedListLegalHierarchy(value: unknown): boolean {
    if (value === true) return true;
    if (typeof value !== "string") return false;
    const normalized = value.trim().toLowerCase();
    return normalized === "true" || normalized === "1" || normalized === "yes";
  }

  private formatOrderedListLabel(
    value: number,
    style: "decimal" | "lower-alpha" | "upper-alpha" | "lower-roman" | "upper-roman",
  ): string {
    if (style === "lower-alpha" || style === "upper-alpha") {
      const alpha = this.toAlphabeticLabel(value);
      return style === "upper-alpha" ? alpha.toUpperCase() : alpha.toLowerCase();
    }
    if (style === "lower-roman" || style === "upper-roman") {
      const roman = this.toRomanLabel(value);
      return style === "upper-roman" ? roman.toUpperCase() : roman.toLowerCase();
    }
    return String(value);
  }

  private toAlphabeticLabel(value: number): string {
    let index = Math.max(1, Math.floor(value));
    let result = "";
    while (index > 0) {
      const remainder = (index - 1) % 26;
      result = String.fromCharCode(97 + remainder) + result;
      index = Math.floor((index - 1) / 26);
    }
    return result || "a";
  }

  private toRomanLabel(value: number): string {
    let remaining = Math.max(1, Math.floor(value));
    const map: Array<[number, string]> = [
      [1000, "M"],
      [900, "CM"],
      [500, "D"],
      [400, "CD"],
      [100, "C"],
      [90, "XC"],
      [50, "L"],
      [40, "XL"],
      [10, "X"],
      [9, "IX"],
      [5, "V"],
      [4, "IV"],
      [1, "I"],
    ];
    let result = "";
    for (const [base, numeral] of map) {
      while (remaining >= base) {
        result += numeral;
        remaining -= base;
      }
    }
    return result || "I";
  }

  private mapAlignment(
    alignRaw: unknown,
  ): (typeof AlignmentType)[keyof typeof AlignmentType] | undefined {
    if (alignRaw === "left") {
      return AlignmentType.LEFT;
    }
    if (alignRaw === "right") {
      return AlignmentType.RIGHT;
    }
    if (alignRaw === "center") {
      return AlignmentType.CENTER;
    }
    if (alignRaw === "justify") {
      return AlignmentType.JUSTIFIED;
    }
    return undefined;
  }
}
