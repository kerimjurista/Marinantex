import type { JSONContent } from "@tiptap/react";
import { normalizeFontFamily } from "../udf/font-normalization";
import { docModelToEditorJson } from "../udf/importUdf";
import { defaultListAttrs, listLayout } from "../udf/listFormat";
import { listNumber } from "../udf/mapEditorToDocModel";
import { openZip, type ZipDirectory } from "../udf/readZip";
import type {
  BlockNode,
  DocAlignment,
  DocModel,
  DocPage,
  ImageNode,
  InlineNode,
  InlineStyle,
  ParagraphNode,
  TableCellNode,
  UdfListItem,
  UdfPagePart,
} from "../udf/types";
import { ALL_EDGES } from "../udf/tableLayout";
import { ptToPx } from "../udf/units";
import { childrenByName, firstChild, parseXml, type XmlNode } from "../udf/xmlParser";

const MAX_DOCX_BYTES = 16 * 1024 * 1024;
const TWIPS_PER_PT = 20;
const EMU_PER_PT = 12_700;
/** Word'ün belgede yazı boyutu yoksa kullandığı değer. */
const WORD_DEFAULT_SIZE_PT = 10;

const HIGHLIGHTS: Record<string, string> = {
  yellow: "#ffff00", green: "#00ff00", cyan: "#00ffff", magenta: "#ff00ff", blue: "#0000ff", red: "#ff0000",
  darkBlue: "#00008b", darkCyan: "#008b8b", darkGreen: "#006400", darkMagenta: "#8b008b", darkRed: "#8b0000",
  darkYellow: "#808000", darkGray: "#a9a9a9", lightGray: "#d3d3d3", black: "#000000",
};

const NUMBER_STYLES: Record<string, string> = {
  lowerLetter: "lower-alpha",
  upperLetter: "upper-alpha",
  lowerRoman: "lower-roman",
  upperRoman: "upper-roman",
};

type ListLevel = { format: string; text: string; start: number; paragraph: XmlNode | null };
type Style = { basedOn?: string; paragraph: XmlNode | null; run: XmlNode | null };
type Relations = Map<string, string>;

function value(node: XmlNode | null | undefined, name: string): string | undefined {
  const child = node && firstChild(node, name);
  return child ? child.attrs["w:val"] ?? "" : undefined;
}

/** Word'de <w:b/> açık, <w:b w:val="0"/> kapalı demektir. */
function flag(node: XmlNode, name: string): boolean | undefined {
  const raw = value(node, name);
  return raw === undefined ? undefined : !["0", "false", "off", "none"].includes(raw);
}

function twips(raw: string | undefined): number | undefined {
  const number = Number(raw);
  return raw && Number.isFinite(number) ? ptToPx(number / TWIPS_PER_PT) : undefined;
}

const isVisibleBorder = (side: XmlNode) => !["nil", "none"].includes(side.attrs["w:val"] ?? "none");

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return btoa(binary);
}

function imageMime(bytes: Uint8Array): ImageNode["mime"] | null {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  if (bytes[0] === 0x47 && bytes[1] === 0x49) return "image/gif";
  return null;
}

function findAll(node: XmlNode, name: string): XmlNode[] {
  return node.children.flatMap((child) => (child.name === name ? [child] : findAll(child, name)));
}

/** "word/document.xml" için ilişki dosyası "word/_rels/document.xml.rels" adındadır. */
function relationsPath(part: string): string {
  return part.replace(/([^/]+)$/, "_rels/$1.rels");
}

function emptyParagraph(): ParagraphNode {
  return { kind: "paragraph", alignment: "left", inlines: [], preserveEmpty: true, sourceNodeType: "docx" };
}

class DocxReader {
  readonly warnings = new Set<string>();
  private styles = new Map<string, Style>();
  private defaults: Style = { paragraph: null, run: null };
  private defaultParagraphStyle: string | undefined;
  private levels = new Map<string, Map<number, ListLevel>>();
  private counters = new Map<string, number[]>();
  private notes = new Map<string, string>();
  private images = new Map<string, Uint8Array>();
  /** Alan kodu ve sayfa numarası alanının sonucu metne yazılmaz. */
  private hideField = false;
  private inPageField = false;
  hasPageNumber = false;

  constructor(private readonly zip: ZipDirectory) {}

  async xml(name: string): Promise<XmlNode | null> {
    const bytes = await this.zip.read(name);
    return bytes ? parseXml(new TextDecoder().decode(bytes)).children[0] ?? null : null;
  }

  async relations(part: string): Promise<Relations> {
    const root = await this.xml(relationsPath(part));
    const relations: Relations = new Map();
    for (const node of root?.children ?? []) {
      if (node.attrs.TargetMode === "External") continue;
      const target = node.attrs.Target ?? "";
      const path = target.startsWith("/") ? target.slice(1) : `word/${target.replace(/^\.\//, "")}`;
      relations.set(node.attrs.Id ?? "", path);
      if (/\/image$/.test(node.attrs.Type ?? "")) {
        const image = await this.zip.read(path);
        if (image) this.images.set(path, image);
      }
    }
    return relations;
  }

  async load() {
    const styles = await this.xml("word/styles.xml");
    if (styles) {
      const defaults = firstChild(styles, "w:docDefaults");
      const paragraphDefaults = defaults && firstChild(defaults, "w:pPrDefault");
      const runDefaults = defaults && firstChild(defaults, "w:rPrDefault");
      this.defaults = {
        paragraph: paragraphDefaults && firstChild(paragraphDefaults, "w:pPr"),
        run: runDefaults && firstChild(runDefaults, "w:rPr"),
      };
      for (const node of childrenByName(styles, "w:style")) {
        const id = node.attrs["w:styleId"] ?? "";
        this.styles.set(id, {
          basedOn: value(node, "w:basedOn"),
          paragraph: firstChild(node, "w:pPr"),
          run: firstChild(node, "w:rPr"),
        });
        if (node.attrs["w:type"] === "paragraph" && node.attrs["w:default"] === "1") this.defaultParagraphStyle = id;
      }
    }

    const numbering = await this.xml("word/numbering.xml");
    if (numbering) {
      const abstract = new Map(
        childrenByName(numbering, "w:abstractNum").map((node) => [node.attrs["w:abstractNumId"] ?? "", node] as const),
      );
      for (const num of childrenByName(numbering, "w:num")) {
        const base = abstract.get(value(num, "w:abstractNumId") ?? "");
        const overrides = childrenByName(num, "w:lvlOverride");
        const levels = new Map<number, ListLevel>();
        for (const node of base ? childrenByName(base, "w:lvl") : []) {
          const level = Number(node.attrs["w:ilvl"]);
          const override = overrides.find((item) => Number(item.attrs["w:ilvl"]) === level);
          levels.set(level, {
            format: value(node, "w:numFmt") ?? "decimal",
            text: value(node, "w:lvlText") ?? "",
            start: Number((override && value(override, "w:startOverride")) ?? value(node, "w:start") ?? 1),
            paragraph: firstChild(node, "w:pPr"),
          });
        }
        this.levels.set(num.attrs["w:numId"] ?? "", levels);
      }
    }

    for (const [file, tag] of [["word/footnotes.xml", "w:footnote"], ["word/endnotes.xml", "w:endnote"]] as const) {
      const root = await this.xml(file);
      for (const note of root ? childrenByName(root, tag) : []) {
        const text = findAll(note, "w:t").map((node) => node.textContent).join("").trim();
        this.notes.set(`${tag}Reference:${note.attrs["w:id"]}`, text);
      }
    }
  }

  /** Temel stilden özele doğru sıralı özellikler; sonraki öncekini ezer. */
  private styleChain(id: string | undefined): Style[] {
    const chain: Style[] = [];
    for (let current = id; current && chain.length < 12; ) {
      const style: Style | undefined = this.styles.get(current);
      if (!style) break;
      chain.unshift(style);
      current = style.basedOn;
    }
    return chain;
  }

  private applyRun(style: InlineStyle, node: XmlNode | null) {
    if (!node) return;
    const flags = [["w:b", "bold"], ["w:i", "italic"], ["w:u", "underline"], ["w:strike", "strike"]] as const;
    for (const [name, key] of flags) {
      const on = flag(node, name);
      if (on !== undefined) style[key] = on;
    }
    const size = Number(value(node, "w:sz"));
    if (size > 0) style.fontSize = ptToPx(size / 2);
    const fonts = firstChild(node, "w:rFonts")?.attrs;
    const family = fonts?.["w:ascii"] ?? fonts?.["w:hAnsi"];
    if (family) {
      const font = normalizeFontFamily(family);
      style.fontFamily = font.normalized;
      if (font.reason === "unsupported-family") {
        this.warnings.add(`"${family}" yazı tipi yerine Times New Roman kullanıldı.`);
      }
    }
    const shift = value(node, "w:vertAlign");
    if (shift !== undefined) {
      style.superscript = shift === "superscript";
      style.subscript = shift === "subscript";
    }
    const color = value(node, "w:color");
    if (color !== undefined) style.color = /^[0-9a-f]{6}$/i.test(color) && color !== "000000" ? `#${color.toLowerCase()}` : undefined;
    const highlight = value(node, "w:highlight");
    if (highlight !== undefined) style.background = HIGHLIGHTS[highlight];
  }

  private listOf(levelNode: { numId: string; level: number }): { marker: string; list?: UdfListItem; paragraph: XmlNode | null } | null {
    const { numId, level } = levelNode;
    const levels = this.levels.get(numId);
    const definition = levels?.get(level);
    if (!levels || !definition || definition.format === "none") return null;
    if (definition.format === "bullet") {
      return {
        marker: "• ",
        paragraph: definition.paragraph,
        list: { kind: "bullet", value: 1, attrs: defaultListAttrs("bullet", false, level + 1), ...(level ? { level: level + 1 } : {}) },
      };
    }
    const counter = this.counters.get(numId) ?? [];
    this.counters.set(numId, counter);
    counter.length = Math.min(counter.length, level + 1);
    counter[level] = (counter[level] ?? definition.start - 1) + 1;
    const marker = definition.text.replace(/%(\d)/g, (_, digit: string) => {
      const index = Number(digit) - 1;
      return listNumber(counter[index] ?? levels.get(index)?.start ?? 1, NUMBER_STYLES[levels.get(index)?.format ?? ""]);
    });
    const style = NUMBER_STYLES[definition.format] ?? "decimal";
    // "1.1." gibi üst numarayı da yazan maddeler düz metin kalır.
    const simple = (level > 0 || style === "decimal") && (definition.format === "decimal" || definition.format in NUMBER_STYLES) && new RegExp(`^%${level + 1}[.)]$`).test(definition.text);
    return {
      marker: `${marker} `,
      paragraph: definition.paragraph,
      ...(simple
        ? { list: { kind: "number", value: counter[level] ?? 1, attrs: defaultListAttrs("number", definition.text.endsWith(")"), level + 1, style), ...(level ? { level: level + 1 } : {}) } }
        : {}),
    };
  }

  private isPageField(code: string): boolean {
    if (/^\s*PAGE\b/i.test(code)) this.hasPageNumber = true;
    return /^\s*(PAGE|NUMPAGES|SECTIONPAGES)\b/i.test(code);
  }

  private picture(node: XmlNode, relations: Relations, alignment: DocAlignment): ImageNode | null {
    const id = findAll(node, "a:blip")[0]?.attrs["r:embed"] ?? findAll(node, "v:imagedata")[0]?.attrs["r:id"];
    if (!id) return null;
    const bytes = this.images.get(relations.get(id) ?? "");
    const mime = bytes && imageMime(bytes);
    if (!bytes || !mime) {
      this.warnings.add("Bir görselin türü desteklenmediği için aktarılamadı.");
      return null;
    }
    const extent = findAll(node, "wp:extent")[0]?.attrs;
    const widthPt = Number(extent?.cx) / EMU_PER_PT;
    const heightPt = Number(extent?.cy) / EMU_PER_PT;
    return {
      kind: "image",
      alignment,
      mime,
      base64: toBase64(bytes),
      ...(widthPt > 0 && heightPt > 0 ? { widthPt, heightPt } : {}),
    };
  }

  paragraph(node: XmlNode, relations: Relations): BlockNode[] {
    const own = firstChild(node, "w:pPr");
    const styles = this.styleChain(value(own, "w:pStyle") ?? this.defaultParagraphStyle);
    const layers = [this.defaults.paragraph, ...styles.map((style) => style.paragraph)];

    const numbering = [...layers, own].reduce<{ numId?: string; level: number }>((current, layer) => {
      const properties = layer && firstChild(layer, "w:numPr");
      if (!properties) return current;
      return {
        numId: value(properties, "w:numId") ?? current.numId,
        level: Number(value(properties, "w:ilvl") ?? current.level),
      };
    }, { level: 0 });
    const list = numbering.numId ? this.listOf({ numId: numbering.numId, level: numbering.level }) : null;

    let alignment: DocAlignment = "left";
    let left = 0;
    let right = 0;
    let first = 0;
    const layout: Partial<ParagraphNode> = {};
    let pageBreakBefore = false;
    for (const layer of [...layers, list?.paragraph, own]) {
      if (!layer) continue;
      const align = value(layer, "w:jc");
      if (align) alignment = align === "both" || align === "distribute" ? "justify" : align === "center" ? "center" : align === "right" || align === "end" ? "right" : "left";
      const indent = firstChild(layer, "w:ind")?.attrs;
      if (indent) {
        left = twips(indent["w:left"] ?? indent["w:start"]) ?? left;
        right = twips(indent["w:right"] ?? indent["w:end"]) ?? right;
        if (indent["w:hanging"] !== undefined) first = -(twips(indent["w:hanging"]) ?? 0);
        else if (indent["w:firstLine"] !== undefined) first = twips(indent["w:firstLine"]) ?? 0;
      }
      const spacing = firstChild(layer, "w:spacing")?.attrs;
      if (spacing) {
        layout.spaceBefore = twips(spacing["w:before"]) ?? layout.spaceBefore;
        layout.spaceAfter = twips(spacing["w:after"]) ?? layout.spaceAfter;
        const line = Number(spacing["w:line"]);
        if (line > 0 && (spacing["w:lineRule"] ?? "auto") === "auto") layout.lineHeight = Math.round((line / 240) * 100) / 100;
      }
      const tabs = firstChild(layer, "w:tabs");
      if (tabs) {
        const stops = tabs.children
          .filter((tab) => tab.attrs["w:val"] !== "clear" && Number(tab.attrs["w:pos"]) > 0)
          .map((tab) => `${Math.round((Number(tab.attrs["w:pos"]) / TWIPS_PER_PT) * 10) / 10}:0:0`);
        layout.tabStops = stops.length ? stops.join(",") : undefined;
      }
      pageBreakBefore = flag(layer, "w:pageBreakBefore") ?? pageBreakBefore;
      layout.keepNext = flag(layer, "w:keepNext") ?? layout.keepNext;
      layout.keepLines = flag(layer, "w:keepLines") ?? layout.keepLines;
    }
    layout.indentLeft = left > 0 ? left : undefined;
    layout.indentRight = right > 0 ? right : undefined;
    layout.firstLineIndent = first || undefined;
    if (list?.list) Object.assign(layout, listLayout(list.list.attrs), { tabStops: undefined });

    const base: InlineStyle = {};
    this.applyRun(base, this.defaults.run);
    for (const style of styles) this.applyRun(base, style.run);
    base.fontSize ??= ptToPx(WORD_DEFAULT_SIZE_PT);

    const blocks: BlockNode[] = pageBreakBefore ? [{ kind: "pageBreak" }] : [];
    let inlines: InlineNode[] = [];
    let pendingList = list?.list;
    let hasOther = false;
    const flush = () => {
      if (!inlines.length && hasOther) return;
      const [only] = inlines;
      if (only?.kind === "image" && inlines.length === 1) {
        blocks.push({ ...only, alignment });
        inlines = [];
        return;
      }
      blocks.push({
        kind: "paragraph",
        alignment,
        inlines,
        preserveEmpty: inlines.length === 0,
        sourceNodeType: "docx",
        ...Object.fromEntries(Object.entries({ ...layout, list: pendingList }).filter(([, item]) => item !== undefined)),
      });
      pendingList = undefined;
      inlines = [];
    };
    const clean = (style: InlineStyle) =>
      Object.fromEntries(Object.entries(style).filter(([, item]) => item)) as InlineStyle;

    const walk = (parent: XmlNode, style: InlineStyle) => {
      for (const child of parent.children) {
        switch (child.name) {
          case "w:r": {
            const properties = firstChild(child, "w:rPr");
            const runStyle = { ...style };
            for (const layer of this.styleChain(value(properties, "w:rStyle"))) this.applyRun(runStyle, layer.run);
            this.applyRun(runStyle, properties);
            if (properties && flag(properties, "w:vanish")) break;
            if (properties && flag(properties, "w:caps")) {
              for (const text of childrenByName(child, "w:t")) text.textContent = text.textContent.toLocaleUpperCase("tr");
            }
            walk(child, runStyle);
            break;
          }
          case "w:t":
            if (!this.hideField && child.textContent) inlines.push({ kind: "text", text: child.textContent, style: clean(style) });
            break;
          case "w:tab":
          case "w:ptab":
            inlines.push({ kind: "tab", style: clean(style) });
            break;
          case "w:noBreakHyphen":
            inlines.push({ kind: "text", text: "-", style: clean(style) });
            break;
          case "w:br":
          case "w:cr":
            if (child.attrs["w:type"] === "page") {
              if (inlines.length) flush();
              blocks.push({ kind: "pageBreak" });
              hasOther = true;
            } else inlines.push({ kind: "lineBreak" });
            break;
          case "w:fldChar": {
            const type = child.attrs["w:fldCharType"];
            if (type !== "separate") this.inPageField = false;
            this.hideField = type === "begin" || (type === "separate" && this.inPageField);
            break;
          }
          case "w:instrText":
            this.inPageField = this.inPageField || this.isPageField(child.textContent);
            break;
          case "w:fldSimple":
            if (!this.isPageField(child.attrs["w:instr"] ?? "")) walk(child, style);
            break;
          case "w:footnoteReference":
          case "w:endnoteReference": {
            const note = this.notes.get(`${child.name}:${child.attrs["w:id"]}`);
            if (note) inlines.push({ kind: "text", text: "*", style: clean({ ...style, subscript: undefined, superscript: true }), footnote: note });
            break;
          }
          case "w:drawing":
          case "w:pict":
          case "w:object": {
            const boxes = findAll(child, "w:txbxContent");
            const image = this.picture(child, relations, alignment);
            if (image && !boxes.length && findAll(child, "wp:inline").length) {
              const { alignment: _, ...inline } = image;
              inlines.push(inline);
              break;
            }
            if (image || boxes.length) {
              if (inlines.length) flush();
              hasOther = true;
            }
            if (image) blocks.push(image);
            if (boxes.length) {
              this.warnings.add("Metin kutusunun içeriği normal paragraf olarak eklendi, yerini kontrol edin.");
              blocks.push(...boxes.flatMap((box) => this.blocks(box, relations)));
            } else if (!image) this.warnings.add("Bir çizim veya şekil aktarılamadı.");
            break;
          }
          case "mc:AlternateContent": {
            const choice = firstChild(child, "mc:Choice") ?? firstChild(child, "mc:Fallback");
            if (choice) walk(choice, style);
            break;
          }
          case "w:del":
          case "w:moveFrom":
            this.warnings.add("Değişiklik izlemede silinen metinler alınmadı.");
            break;
          case "w:ins":
          case "w:moveTo":
            this.warnings.add("Değişiklik izlemede eklenen metinler kabul edilmiş sayıldı.");
            walk(child, style);
            break;
          case "w:commentReference":
            this.warnings.add("Word yorumları aktarılmadı.");
            break;
          case "m:oMath":
          case "m:oMathPara":
            this.warnings.add("Matematik formülü düz metin olarak eklendi.");
            inlines.push({ kind: "text", text: findAll(child, "m:t").map((item) => item.textContent).join(""), style: clean(style) });
            break;
          case "w:hyperlink":
          case "w:smartTag":
          case "w:sdt":
          case "w:sdtContent":
          case "w:dir":
          case "w:bdo":
            walk(child, style);
            break;
          case "w:sym":
            inlines.push({ kind: "text", text: "•", style: clean(style) });
            this.warnings.add("Özel simgeler nokta olarak yazıldı, kontrol edin.");
            break;
        }
      }
    };
    if (list) inlines.push({ kind: "text", text: list.marker, style: clean(base) });
    walk(node, base);
    if (inlines.length > (list ? 1 : 0) || !hasOther) flush();
    const section = own && firstChild(own, "w:sectPr");
    if (section && value(section, "w:type") !== "continuous") {
      this.warnings.add("Belgede birden çok bölüm var. Sayfa yönü ve kenar boşluğu son bölümden alındı.");
      blocks.push({ kind: "pageBreak" });
    }
    return blocks;
  }

  table(node: XmlNode, relations: Relations): BlockNode[] {
    const grid = firstChild(node, "w:tblGrid");
    const widths = (grid ? childrenByName(grid, "w:gridCol") : []).map((column) => Number(column.attrs["w:w"]));
    const rows: TableCellNode[][] = [];
    const heights: Array<number | undefined> = [];
    const outline = this.tableEdges(node);
    /** Sütun numarasına göre, aşağı doğru birleşen hücreler. */
    const open = new Map<number, TableCellNode>();
    const rowNodes = node.children.flatMap((child) =>
      child.name === "w:tr" ? [child] : child.name === "w:sdt" ? findAll(child, "w:tr") : [],
    );
    for (const [rowIndex, row] of rowNodes.entries()) {
      const cells: TableCellNode[] = [];
      const rowProperties = firstChild(row, "w:trPr");
      heights.push(twips(rowProperties ? firstChild(rowProperties, "w:trHeight")?.attrs["w:val"] : undefined));
      let column = 0;
      const cellNodes = row.children.flatMap((child) =>
        child.name === "w:tc" ? [child] : child.name === "w:sdt" ? findAll(child, "w:tc") : [],
      );
      for (const cellNode of cellNodes) {
        const properties = firstChild(cellNode, "w:tcPr");
        const colSpan = Math.max(1, Number(value(properties, "w:gridSpan") ?? 1));
        const merge = value(properties, "w:vMerge");
        const above = open.get(column);
        const position = { firstRow: rowIndex === 0, lastRow: rowIndex === rowNodes.length - 1, firstColumn: column === 0, lastColumn: cellNode === cellNodes[cellNodes.length - 1] };
        const edges = this.cellEdges(properties, outline, position);
        if (merge !== undefined && merge !== "restart" && above) {
          above.rowSpan += 1;
          // Birleşen hücrenin alt çizgisi en alttaki parçasında yazılıdır.
          if (above.edges !== undefined || edges !== undefined) above.edges = `${(above.edges ?? ALL_EDGES).replace("b", "")}${(edges ?? ALL_EDGES).includes("b") ? "b" : ""}`;
          column += colSpan;
          continue;
        }
        const paragraphs = this.blocks(cellNode, relations).flatMap((block) => {
          if (block.kind === "paragraph") return [block];
          if (block.kind === "table") {
            this.warnings.add("İç içe tablo düz metne çevrildi.");
            return block.rows.flatMap((inner) => inner.cells.flatMap((item) => item.paragraphs));
          }
          if (block.kind === "image") {
            const { alignment, ...inline } = block;
            return [{ ...emptyParagraph(), alignment, inlines: [inline], preserveEmpty: false }];
          }
          return [];
        });
        const fill = properties && firstChild(properties, "w:shd")?.attrs["w:fill"];
        const vertical = value(properties, "w:vAlign");
        const cell: TableCellNode = {
          kind: "tableCell",
          colSpan,
          rowSpan: 1,
          paragraphs: paragraphs.length ? paragraphs : [emptyParagraph()],
          ...(fill && /^[0-9a-f]{6}$/i.test(fill) && !/^ffffff$/i.test(fill) ? { background: `#${fill.toLowerCase()}` } : {}),
          ...(vertical === "center" ? { verticalAlign: "middle" as const } : vertical === "bottom" ? { verticalAlign: "bottom" as const } : {}),
          ...(edges === undefined ? {} : { edges }),
        };
        cells.push(cell);
        if (merge === undefined) open.delete(column);
        else open.set(column, cell);
        column += colSpan;
      }
      rows.push(cells);
    }
    if (!rows.some((cells) => cells.length)) return [];
    return [{
      kind: "table",
      border: this.tableBorder(node),
      rows: rows.map((cells, index) => ({ kind: "tableRow", cells, ...(heights[index] ? { height: heights[index] } : {}) })),
      ...(widths.length && widths.every((width) => width > 0)
        ? { columnWidths: this.scale(widths) }
        : {}),
    }];
  }

  private scale(widths: number[]): number[] {
    const total = widths.reduce((sum, width) => sum + width, 0);
    return widths.map((width) => Math.max(20, Math.round((width / total) * 604)));
  }

  /** Tablonun kendi çizgileri; çizgiler yalnız stilden geliyorsa `null`. */
  private tableEdges(node: XmlNode): Record<string, boolean> | null {
    const properties = firstChild(node, "w:tblPr");
    const own = properties && firstChild(properties, "w:tblBorders");
    if (!own) return null;
    return Object.fromEntries(own.children.map((side) => [side.name.replace("w:", ""), isVisibleBorder(side)]));
  }

  /** Hücrenin görünen kenarları; tablonun bütün çizgileri aynıysa ve hücrenin kendi çizgisi yoksa `undefined`. */
  private cellEdges(
    properties: XmlNode | null | undefined,
    outline: Record<string, boolean> | null,
    at: { firstRow: boolean; lastRow: boolean; firstColumn: boolean; lastColumn: boolean },
  ): string | undefined {
    const own = properties && firstChild(properties, "w:tcBorders");
    const mixed = outline && new Set(["top", "left", "bottom", "right", "insideH", "insideV"].map((name) => outline[name] ?? false)).size > 1;
    if (!own?.children.length && !mixed) return undefined;
    const inherited: Record<string, boolean | undefined> = {
      top: outline?.[at.firstRow ? "top" : "insideH"],
      bottom: outline?.[at.lastRow ? "bottom" : "insideH"],
      left: outline?.[at.firstColumn ? "left" : "insideV"] ?? outline?.start,
      right: outline?.[at.lastColumn ? "right" : "insideV"] ?? outline?.end,
    };
    return (["top", "right", "bottom", "left"] as const)
      .filter((name) => {
        const alias = name === "left" ? "w:start" : name === "right" ? "w:end" : "";
        const side = own?.children.find((child) => child.name === `w:${name}` || child.name === alias);
        return side ? isVisibleBorder(side) : inherited[name] ?? false;
      })
      .map((name) => name[0])
      .join("");
  }

  private tableBorder(node: XmlNode): "single" | "none" {
    const properties = firstChild(node, "w:tblPr");
    const own = properties && firstChild(properties, "w:tblBorders");
    const styled = this.styleBorders(value(properties, "w:tblStyle"));
    // Çizgisi yalnız hücrelerinde yazılı tabloda, çizgisi olmayan hücre çizgisiz kalır.
    return (own ? own.children.some(isVisibleBorder) : styled) ? "single" : "none";
  }

  private tableStyles = new Map<string, boolean>();
  private styleBorders(id: string | undefined): boolean {
    return id ? this.tableStyles.get(id) ?? false : false;
  }

  async loadTableStyles() {
    const styles = await this.xml("word/styles.xml");
    for (const node of styles ? childrenByName(styles, "w:style") : []) {
      if (node.attrs["w:type"] !== "table") continue;
      const borders = findAll(node, "w:tblBorders")[0];
      this.tableStyles.set(
        node.attrs["w:styleId"] ?? "",
        Boolean(borders?.children.some(isVisibleBorder)),
      );
    }
  }

  blocks(parent: XmlNode, relations: Relations): BlockNode[] {
    return parent.children.flatMap((node): BlockNode[] => {
      if (node.name === "w:p") return this.paragraph(node, relations);
      if (node.name === "w:tbl") return this.table(node, relations);
      if (["w:sdt", "w:sdtContent", "w:ins", "w:moveTo", "w:customXml"].includes(node.name)) return this.blocks(node, relations);
      if (node.name === "w:altChunk") this.warnings.add("Belgeye gömülü başka bir dosya aktarılamadı.");
      return [];
    });
  }

  /** Bölümler belgedeki sırayla verilir; antetini yazmayan bölüm onu önceki bölümden devralır. */
  async pagePart(kind: "header" | "footer", sections: XmlNode[], relations: Relations): Promise<UdfPagePart | undefined> {
    this.hasPageNumber = false;
    const byType = new Map<string, XmlNode>();
    for (const node of sections.flatMap((section) => childrenByName(section, `w:${kind}Reference`))) {
      byType.set(node.attrs["w:type"] ?? "default", node);
    }
    const references = [...byType.values()];
    const reference = byType.get("default") ?? references[0];
    if (references.length > 1) {
      this.warnings.add("İlk sayfaya veya çift sayfalara özel antet ve altbilgi alınmadı, genel olan kullanıldı.");
    }
    const path = relations.get(reference?.attrs["r:id"] ?? "");
    const root = path ? await this.xml(path) : null;
    if (!path || !root) return undefined;
    const blocks = this.blocks(root, await this.relations(path));
    const filled = blocks.some((block) => block.kind !== "paragraph" || block.inlines.some((inline) => inline.kind === "text" && inline.text.trim()));
    return filled ? { attrs: {}, blocks } : undefined;
  }
}

function partText(part: UdfPagePart | undefined): string {
  return (part?.blocks ?? [])
    .flatMap((block) => (block.kind === "paragraph" ? [block] : []))
    .map((block) => block.inlines.map((inline) => (inline.kind === "text" ? inline.text : " ")).join("").trim())
    .filter(Boolean)
    .join(" ");
}

/** Numarası çıkarılmış "Sayfa /" gibi satırları atar; geriye içerik kalmazsa bölümü de atar. */
function withoutNumberLabel(part: UdfPagePart | undefined): UdfPagePart | undefined {
  if (!part) return undefined;
  const text = (block: BlockNode) => partText({ attrs: {}, blocks: [block] });
  const blocks = part.blocks.filter((block) => block.kind !== "paragraph" || !/^(sayfa|page|of|[\s/.\-–])+$/i.test(text(block)));
  return blocks.some((block) => block.kind !== "paragraph" || text(block)) ? { ...part, blocks } : undefined;
}

export interface ImportedDocx {
  docModel: DocModel;
  editorJson: JSONContent;
  warnings: string[];
}

function readableError(error: unknown): Error {
  const message = error instanceof Error ? error.message : "";
  if (/parolalı|çok büyük|çok fazla|çok karmaşık/.test(message)) return new Error(message.replaceAll("UDF", "Word"));
  return new Error("Bu dosya geçerli bir Word (.docx) belgesi değil veya bozuk.");
}

/** Word belgesini tarayıcıda okur; dosya hiçbir sunucuya gönderilmez. */
export async function importDocxArchive(archive: Uint8Array): Promise<ImportedDocx> {
  // Parolalı Word dosyaları ve eski .doc dosyaları ZIP değil, bu imzayla başlayan OLE dosyasıdır.
  if (archive[0] === 0xd0 && archive[1] === 0xcf) {
    throw new Error("Dosya parolalı veya eski .doc biçiminde. Word'de parolasız .docx olarak kaydedip tekrar deneyin.");
  }
  let reader: DocxReader;
  let body: XmlNode | null;
  let relations: Relations;
  try {
    reader = new DocxReader(openZip(archive));
    const document = await reader.xml("word/document.xml");
    body = document && firstChild(document, "w:body");
    if (!body) throw new Error("body");
    await reader.load();
    await reader.loadTableStyles();
    relations = await reader.relations("word/document.xml");
  } catch (error) {
    throw readableError(error);
  }

  const blocks = reader.blocks(body, relations);
  const section = firstChild(body, "w:sectPr");
  const sections = childrenByName(body, "w:p").flatMap((paragraph) => {
    const own = firstChild(paragraph, "w:pPr");
    return (own && firstChild(own, "w:sectPr")) ?? [];
  });
  if (section) sections.push(section);
  const header = await reader.pagePart("header", sections, relations);
  const numberInHeader = reader.hasPageNumber;
  const footer = await reader.pagePart("footer", sections, relations);
  const numberInFooter = reader.hasPageNumber;
  const showPageNumbers = numberInHeader || numberInFooter;
  if (numberInHeader && !numberInFooter) {
    reader.warnings.add("Üstbilgideki sayfa numarası altbilgiye taşındı.");
  }

  const size = section && firstChild(section, "w:pgSz")?.attrs;
  const margins = section && firstChild(section, "w:pgMar")?.attrs;
  const marginPt = (name: string) => {
    const points = Number(margins?.[name]) / TWIPS_PER_PT;
    return points >= 10 && points <= 250 ? points : 70.875;
  };
  const left = marginPt("w:left");
  const landscape = size?.["w:orient"] === "landscape";
  // Sayfa numarasını UYAP kendisi yazar; ondan geriye kalan "Sayfa /" gibi metin tekrar edilmez.
  const headerPart = numberInHeader ? withoutNumberLabel(header) : header;
  const footerPart = numberInFooter ? withoutNumberLabel(footer) : footer;
  const page: DocPage = {
    orientation: landscape ? "landscape" : "portrait",
    marginPreset: left < 53 ? "narrow" : left > 85 ? "wide" : "normal",
    headerText: partText(headerPart),
    footerText: partText(footerPart),
    showPageNumbers,
  };
  const docModel: DocModel = {
    schemaVersion: 1,
    blocks: blocks.length ? blocks : [emptyParagraph()],
    warnings: [],
    page,
    source: {
      pageFormat: {
        mediaSizeName: "1",
        leftMargin: String(left),
        rightMargin: String(marginPt("w:right")),
        topMargin: String(marginPt("w:top")),
        bottomMargin: String(marginPt("w:bottom")),
        paperOrientation: landscape ? "0" : "1",
        headerFOffset: "20.0",
        footerFOffset: "20.0",
      },
      page,
      ...(headerPart ? { header: headerPart } : {}),
      ...(footerPart ? { footer: footerPart } : {}),
    },
  };
  return { docModel, editorJson: docModelToEditorJson(docModel), warnings: [...reader.warnings] };
}

export async function importDocxFile(file: File): Promise<ImportedDocx> {
  if (file.size <= 0) throw new Error("Word dosyası boş.");
  if (file.size > MAX_DOCX_BYTES) throw new Error("Word dosyası çok büyük. En fazla 16 MB açılabilir.");
  return importDocxArchive(new Uint8Array(await file.arrayBuffer()));
}

export function isWordFileName(name: string): boolean {
  return /\.docx?$/i.test(name);
}
