import JSZip from 'jszip';
import type { PDFImage } from 'pdf-lib';
import { sniffWord } from './document-type';
import {
  FlowFonts,
  NO_BORDERS,
  renderFlow,
  type Block,
  type Border,
  type Borders,
  type FlowSection,
  type Inline,
  type Paragraph,
  type TableCell,
  type TableRow,
  type TabStop,
  type TextStyle,
} from './flow';
import { matchFamily } from './font-families';
import { prepareImage, type ImageCrop } from './images';
import { activeLimits, assertInputLimits } from './limits';
import { createPdf, savePdf } from './load';
import type { DocumentOutput } from './plain-text';
import { createCheckpoint, percentOf } from './runtime';
import { PdfEngineError, type EngineContext } from './types';
import { all, child, find, parseXml, type XmlNode } from './xml';

// Word (.docx) → PDF. Belgenin yapısı okunur ve flow.ts ile yeniden dizilir: paragraf, biçem, liste,
// tablo, görsel, üst/alt bilgi, sayfa numarası, bölüm, dipnot. Birebir taklit edilemeyen her öğe
// `notes` koduyla kullanıcıya bildirilir; hiçbir metin sessizce atılmaz.

type Note = 'missingGlyphs' | 'images' | 'floating' | 'textBoxes' | 'notes' | 'columns' | 'objects' | 'equations' | 'fonts' | 'revisions' | 'evenHeaders';

const twips = (value: string | undefined, fallback = 0) => {
  const number = Number.parseFloat(value ?? '');
  if (!Number.isFinite(number)) return fallback;
  if (/pt$/.test(value ?? '')) return number;
  if (/cm$/.test(value ?? '')) return (number * 72) / 2.54;
  if (/in$/.test(value ?? '')) return number * 72;
  return number / 20;
};
const isOn = (node: XmlNode | undefined) => (node ? !['0', 'false', 'off', 'none'].includes(node.attrs.val ?? '1') : undefined);
const hexColor = (value: string | undefined) => (value && /^[0-9a-f]{6}$/i.test(value) ? `#${value.toLowerCase()}` : null);

const HIGHLIGHTS: Record<string, string> = {
  yellow: '#ffff00', green: '#00ff00', cyan: '#00ffff', magenta: '#ff00ff', blue: '#0000ff', red: '#ff0000', darkBlue: '#000080', darkCyan: '#008080',
  darkGreen: '#008000', darkMagenta: '#800080', darkRed: '#800000', darkYellow: '#808000', darkGray: '#808080', lightGray: '#c0c0c0', black: '#000000', white: '#ffffff',
};

interface RunProps {
  font?: string;
  bold?: boolean;
  italic?: boolean;
  size?: number;
  color?: string;
  underline?: boolean;
  strike?: boolean;
  highlight?: string | null;
  raise?: 'super' | 'sub' | null;
  caps?: boolean;
  hidden?: boolean;
}

interface ParaProps {
  align?: Paragraph['align'];
  left?: number;
  right?: number;
  firstLine?: number;
  before?: number;
  after?: number;
  line?: Paragraph['line'];
  tabs?: (TabStop | { position: number; clear: true })[];
  pageBreakBefore?: boolean;
  keepNext?: boolean;
  shade?: string | null;
  borders?: Partial<Borders>;
  contextual?: boolean;
  numId?: string;
  level?: number;
}

interface Style {
  type: string;
  basedOn?: string;
  run: RunProps;
  para: ParaProps;
  table?: XmlNode;
}

interface Level {
  format: string;
  text: string;
  start: number;
  suffix: string;
  para: ParaProps;
  run: RunProps;
}

const defined = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined)) as T;
function mergePara(base: ParaProps, next: ParaProps): ParaProps {
  return { ...base, ...defined(next), tabs: [...(base.tabs ?? []), ...(next.tabs ?? [])], borders: next.borders ? { ...base.borders, ...next.borders } : base.borders };
}

function readBorder(node: XmlNode | undefined): Border | null | undefined {
  if (!node) return undefined;
  const kind = node.attrs.val ?? 'none';
  if (kind === 'none' || kind === 'nil') return null;
  return { width: Math.max(0.25, Math.min(6, (Number(node.attrs.sz) || 4) / 8)), color: hexColor(node.attrs.color) ?? '#000000' };
}

function readShade(node: XmlNode | undefined): string | null | undefined {
  return node ? hexColor(node.attrs.fill) : undefined;
}

function roman(value: number): string {
  const table: readonly [number, string][] = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let rest = value;
  let text = '';
  for (const [size, letter] of table) for (; rest >= size; rest -= size) text += letter;
  return text;
}
function formatNumber(value: number, format: string): string {
  switch (format) {
    case 'lowerLetter':
    case 'upperLetter': {
      const letter = String.fromCharCode(97 + ((value - 1) % 26)).repeat(Math.floor((value - 1) / 26) + 1);
      return format === 'upperLetter' ? letter.toUpperCase() : letter;
    }
    case 'lowerRoman':
      return roman(value).toLowerCase();
    case 'upperRoman':
      return roman(value);
    case 'decimalZero':
      return String(value).padStart(2, '0');
    case 'none':
      return '';
    default:
      return String(value);
  }
}

/** Symbol/Wingdings özel alanındaki işaretlerin Unicode karşılığı. */
const SYMBOLS: Record<number, string> = { 0xb7: '•', 0xa7: '▪', 0xa8: '□', 0x6f: '□', 0x71: '□', 0x76: '♦', 0xd8: '►', 0xe0: '→', 0xfc: '√', 0xfe: '■', 0x6e: '■', 0x6c: '●', 0x2d: '-' };
const readSymbols = (text: string) => text.replace(/[\uf000-\uf0ff]/g, (char) => SYMBOLS[char.charCodeAt(0) - 0xf000] ?? '•');

const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

interface Part {
  path: string;
  root: XmlNode;
  rels: Map<string, string>;
}

function resolvePath(base: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = base.split('/').slice(0, -1);
  for (const piece of target.split('/')) {
    if (piece === '..') parts.pop();
    else if (piece !== '.' && piece !== '') parts.push(piece);
  }
  return parts.join('/');
}

export interface WordImage {
  path: string;
  crop: ImageCrop | null;
}

class DocxReader {
  readonly notes = new Set<Note>();
  readonly images: WordImage[] = [];
  private readonly styles = new Map<string, Style>();
  private readonly resolved = new Map<string, Style>();
  private readonly levels = new Map<string, Level[]>();
  private readonly counters = new Map<string, number[]>();
  private readonly theme: Record<string, string> = {};
  private defaults: { run: RunProps; para: ParaProps } = { run: {}, para: {} };
  private defaultStyle: string | undefined;
  private defaultTable: string | undefined;
  private oldLayout = true;
  private noteBodies = new Map<string, XmlNode>();
  private noteParts = new Map<string, Part>();
  /** Metindeki sırayla dipnot ve son notlar. */
  private noteOrder: string[] = [];

  constructor(private readonly zip: JSZip) {}

  private async text(path: string): Promise<string | null> {
    const file = this.zip.file(path);
    return file ? file.async('string') : null;
  }

  private async part(path: string): Promise<Part | null> {
    const text = await this.text(path);
    if (text === null) return null;
    const at = path.lastIndexOf('/') + 1;
    const relText = await this.text(`${path.slice(0, at)}_rels/${path.slice(at)}.rels`);
    const rels = new Map<string, string>();
    for (const rel of all(child(parseXml(relText ?? ''), 'Relationships'), 'Relationship')) {
      if (rel.attrs.TargetMode !== 'External') rels.set(rel.attrs.Id, resolvePath(path, rel.attrs.Target ?? ''));
    }
    return { path, root: parseXml(text), rels };
  }

  // --- Biçemler -------------------------------------------------------------------------------

  private readRun(node: XmlNode | undefined): RunProps {
    if (!node) return {};
    const fonts = child(node, 'rFonts');
    const theme = fonts?.attrs.asciiTheme ?? fonts?.attrs.hAnsiTheme;
    const size = Number(child(node, 'sz')?.attrs.val);
    const align = child(node, 'vertAlign')?.attrs.val;
    const color = child(node, 'color')?.attrs.val;
    const caps = isOn(child(node, 'caps'));
    const mark = child(node, 'highlight')?.attrs.val;
    const strike = isOn(child(node, 'strike')) ?? isOn(child(node, 'dstrike'));
    return defined<RunProps>({
      font: (theme ? this.theme[theme.startsWith('major') ? 'major' : 'minor'] : undefined) ?? fonts?.attrs.ascii ?? fonts?.attrs.hAnsi,
      bold: isOn(child(node, 'b')),
      italic: isOn(child(node, 'i')),
      size: size > 0 ? size / 2 : undefined,
      color: color ? (hexColor(color) ?? '#000000') : undefined,
      underline: isOn(child(node, 'u')),
      strike,
      highlight: mark ? (HIGHLIGHTS[mark] ?? null) : readShade(child(node, 'shd')),
      raise: align ? (align === 'superscript' ? 'super' : align === 'subscript' ? 'sub' : null) : undefined,
      caps: caps ?? isOn(child(node, 'smallCaps')),
      hidden: isOn(child(node, 'vanish')),
    });
  }

  private readPara(node: XmlNode | undefined): ParaProps {
    if (!node) return {};
    const jc = child(node, 'jc')?.attrs.val;
    const ind = child(node, 'ind')?.attrs;
    const spacing = child(node, 'spacing')?.attrs;
    const num = child(node, 'numPr');
    const pBdr = child(node, 'pBdr');
    const line = Number(spacing?.line);
    return defined<ParaProps>({
      align: jc ? ({ center: 'center', right: 'right', end: 'right', both: 'justify', distribute: 'justify' } as const)[jc] ?? 'left' : undefined,
      left: ind?.left ?? ind?.start ? twips(ind?.left ?? ind?.start) : undefined,
      right: ind?.right ?? ind?.end ? twips(ind?.right ?? ind?.end) : undefined,
      firstLine: ind?.hanging !== undefined ? -twips(ind.hanging) : ind?.firstLine !== undefined ? twips(ind.firstLine) : undefined,
      before: ['1', 'true'].includes(spacing?.beforeAutospacing ?? '') ? 14 : spacing?.before !== undefined ? twips(spacing.before) : undefined,
      after: ['1', 'true'].includes(spacing?.afterAutospacing ?? '') ? 14 : spacing?.after !== undefined ? twips(spacing.after) : undefined,
      line:
        line > 0
          ? spacing?.lineRule === 'exact' || spacing?.lineRule === 'atLeast'
            ? { rule: spacing.lineRule, value: line / 20 }
            : { rule: 'auto', value: line / 240 }
          : undefined,
      tabs: child(node, 'tabs')?.children.map((tab) => {
        const position = twips(tab.attrs.pos);
        if (tab.attrs.val === 'clear') return { position, clear: true as const };
        const align = tab.attrs.val === 'center' ? 'center' : tab.attrs.val === 'right' || tab.attrs.val === 'end' || tab.attrs.val === 'decimal' ? 'right' : 'left';
        return { position, align, leader: { dot: '.', middleDot: '·', hyphen: '-', underscore: '_' }[tab.attrs.leader ?? ''] ?? null } satisfies TabStop;
      }),
      pageBreakBefore: isOn(child(node, 'pageBreakBefore')),
      keepNext: isOn(child(node, 'keepNext')),
      shade: readShade(child(node, 'shd')),
      borders: pBdr ? defined({ top: readBorder(child(pBdr, 'top')), right: readBorder(child(pBdr, 'right')), bottom: readBorder(child(pBdr, 'bottom')), left: readBorder(child(pBdr, 'left')) }) : undefined,
      contextual: isOn(child(node, 'contextualSpacing')),
      numId: child(num, 'numId')?.attrs.val,
      level: child(num, 'ilvl') ? Number(child(num, 'ilvl')?.attrs.val) || 0 : undefined,
    });
  }

  private style(id: string | undefined): Style | undefined {
    if (!id) return undefined;
    const done = this.resolved.get(id);
    if (done) return done;
    const own = this.styles.get(id);
    if (!own) return undefined;
    // Kendine dönen zincir (bozuk dosya) sonsuza gitmesin.
    this.resolved.set(id, own);
    const base = this.style(own.basedOn);
    const merged = base ? { ...own, run: { ...base.run, ...own.run }, para: mergePara(base.para, own.para) } : own;
    this.resolved.set(id, merged);
    return merged;
  }

  private async loadShared(main: Part): Promise<void> {
    const related = (name: string) => [...main.rels.values()].find((path) => path.endsWith(name));
    const theme = await this.text(related('theme1.xml') ?? 'word/theme/theme1.xml');
    if (theme) {
      const scheme = find(parseXml(theme), 'fontScheme');
      const latin = (name: string) => child(child(scheme, name), 'latin')?.attrs.typeface;
      const major = latin('majorFont');
      const minor = latin('minorFont');
      if (major) this.theme.major = major;
      if (minor) this.theme.minor = minor;
    }
    const styles = child(parseXml((await this.text(related('styles.xml') ?? 'word/styles.xml')) ?? ''), 'styles');
    const base = child(styles, 'docDefaults');
    this.defaults = { run: this.readRun(child(child(base, 'rPrDefault'), 'rPr')), para: this.readPara(child(child(base, 'pPrDefault'), 'pPr')) };
    for (const node of all(styles, 'style')) {
      const id = node.attrs.styleId;
      if (!id) continue;
      this.styles.set(id, { type: node.attrs.type ?? '', basedOn: child(node, 'basedOn')?.attrs.val, run: this.readRun(child(node, 'rPr')), para: this.readPara(child(node, 'pPr')), table: node });
      if (['1', 'true'].includes(node.attrs.default ?? '')) {
        if (node.attrs.type === 'paragraph') this.defaultStyle = id;
        if (node.attrs.type === 'table') this.defaultTable = id;
      }
    }
    const settings = child(parseXml((await this.text(related('settings.xml') ?? 'word/settings.xml')) ?? ''), 'settings');
    this.oldLayout = Number(all(child(settings, 'compat'), 'compatSetting').find((item) => item.attrs.name === 'compatibilityMode')?.attrs.val ?? 0) < 15;
    if (isOn(child(settings, 'evenAndOddHeaders'))) this.notes.add('evenHeaders');
    await this.loadNumbering(related('numbering.xml') ?? 'word/numbering.xml');
    for (const kind of ['footnote', 'endnote'] as const) {
      const part = await this.part(related(`${kind}s.xml`) ?? `word/${kind}s.xml`);
      if (!part) continue;
      for (const node of all(child(part.root, `${kind}s`), kind)) {
        // Ayırıcı çizgi gibi yardımcı kayıtlar metin değildir.
        if (node.attrs.type && node.attrs.type !== 'normal') continue;
        this.noteBodies.set(`${kind}-${node.attrs.id}`, node);
        this.noteParts.set(`${kind}-${node.attrs.id}`, part);
      }
    }
  }

  private async loadNumbering(path: string): Promise<void> {
    const root = child(parseXml((await this.text(path)) ?? ''), 'numbering');
    const abstracts = new Map(all(root, 'abstractNum').map((node) => [node.attrs.abstractNumId, node]));
    const readLevel = (node: XmlNode): Level => ({
      format: child(node, 'numFmt')?.attrs.val ?? 'decimal',
      text: child(node, 'lvlText')?.attrs.val ?? '',
      start: Number(child(node, 'start')?.attrs.val ?? 1),
      suffix: child(node, 'suff')?.attrs.val ?? 'tab',
      para: this.readPara(child(node, 'pPr')),
      run: this.readRun(child(node, 'rPr')),
    });
    for (const num of all(root, 'num')) {
      const abstract = abstracts.get(child(num, 'abstractNumId')?.attrs.val ?? '');
      const levels: Level[] = [];
      for (const node of all(abstract, 'lvl')) levels[Number(node.attrs.ilvl) || 0] = readLevel(node);
      for (const override of all(num, 'lvlOverride')) {
        const index = Number(override.attrs.ilvl) || 0;
        const own = child(override, 'lvl');
        if (own) levels[index] = readLevel(own);
        const start = child(override, 'startOverride')?.attrs.val;
        if (start !== undefined && levels[index]) levels[index] = { ...levels[index], start: Number(start) };
      }
      this.levels.set(num.attrs.numId, levels);
      // Aynı soyut listeyi kullanan listeler, başlangıcı değiştirilmedikçe numarayı sürdürür.
      const shared = all(num, 'lvlOverride').length === 0 ? `a${child(num, 'abstractNumId')?.attrs.val}` : `n${num.attrs.numId}`;
      this.counterKeys.set(num.attrs.numId, shared);
    }
  }
  private readonly counterKeys = new Map<string, string>();

  private nextNumber(numId: string, level: number): { text: string; level: Level } | null {
    const levels = this.levels.get(numId);
    const current = levels?.[level];
    if (!levels || !current) return null;
    const key = this.counterKeys.get(numId) ?? numId;
    const counts = this.counters.get(key) ?? [];
    this.counters.set(key, counts);
    counts[level] = counts[level] === undefined ? current.start : counts[level] + 1;
    counts.length = level + 1;
    if (current.format === 'bullet') return { text: readSymbols(current.text) || '•', level: current };
    const text = current.text.replace(/%(\d)/g, (_, digit: string) => {
      const index = Number(digit) - 1;
      const value = counts[index] ?? levels[index]?.start ?? 1;
      return formatNumber(value, levels[index]?.format === 'bullet' ? 'decimal' : (levels[index]?.format ?? 'decimal'));
    });
    return { text, level: current };
  }

  // --- Metin ----------------------------------------------------------------------------------

  private toStyle(props: RunProps): TextStyle {
    const name = props.font ?? 'Times New Roman';
    const family = matchFamily(name, 'serif');
    if (!/^(times new roman|arial|calibri|cambria|courier new|liberation|carlito|caladea|symbol|wingdings|times|helvetica)/i.test(name)) this.notes.add('fonts');
    return {
      family,
      bold: props.bold ?? false,
      italic: props.italic ?? false,
      size: Math.max(1, Math.min(400, props.size ?? 10)),
      color: props.color ?? '#000000',
      underline: props.underline ?? false,
      strike: props.strike ?? false,
      highlight: props.highlight ?? null,
      raise: props.raise ?? null,
    };
  }

  private readImage(node: XmlNode, part: Part, style: TextStyle): Inline[] {
    const holder = child(node, 'inline') ?? child(node, 'anchor');
    if (child(node, 'anchor')) this.notes.add('floating');
    const extent = child(holder, 'extent')?.attrs;
    const blip = find(node, 'blip');
    const shape = find(node, 'imagedata');
    const target = part.rels.get(blip?.attrs.embed ?? shape?.attrs.id ?? '');
    if (!target) {
      // Grafik, şema ya da dışarıdan bağlı görsel.
      if (find(node, 'txbxContent')) return [];
      this.notes.add(find(node, 'chart') || find(node, 'relIds') ? 'objects' : blip || shape ? 'images' : 'objects');
      return [];
    }
    let width = Number(extent?.cx) / 12700;
    let height = Number(extent?.cy) / 12700;
    if (!(width > 0 && height > 0)) {
      const css = find(node, 'shape')?.attrs.style ?? '';
      width = twips(/(?:^|;)\s*width:([^;]+)/.exec(css)?.[1]);
      height = twips(/(?:^|;)\s*height:([^;]+)/.exec(css)?.[1]);
    }
    if (!(width > 0 && height > 0)) {
      this.notes.add('images');
      return [];
    }
    const src = find(node, 'srcRect')?.attrs;
    const cut = (value: string | undefined) => Math.max(0, Math.min(0.95, (Number(value) || 0) / 100000));
    const crop = src ? { left: cut(src.l), top: cut(src.t), right: cut(src.r), bottom: cut(src.b) } : null;
    const used = crop && crop.left + crop.right < 0.98 && crop.top + crop.bottom < 0.98 && crop.left + crop.right + crop.top + crop.bottom > 0 ? crop : null;
    this.images.push({ path: target, crop: used });
    return [{ kind: 'image', image: this.images.length - 1, width, height, style }];
  }

  private readRunContent(run: XmlNode, base: RunProps, part: Part, boxes: Block[], state: { field: { instr: string; result: boolean; done: boolean }[] }): Inline[] {
    const own = child(run, 'rPr');
    const character = this.style(child(own, 'rStyle')?.attrs.val);
    const props = { ...base, ...character?.run, ...this.readRun(own) };
    const inlines: Inline[] = [];
    if (props.hidden) return inlines;
    const style = this.toStyle(props);
    const symbolFont = /^(symbol|wingdings)/i.test(props.font ?? '');
    const push = (text: string) => {
      if (!text) return;
      const clean = readSymbols(symbolFont ? text.replace(/[\u0021-\u00ff]/g, (char) => String.fromCharCode(0xf000 + char.charCodeAt(0))) : text);
      inlines.push({ kind: 'text', text: props.caps ? clean.toLocaleUpperCase('tr') : clean, style });
    };
    const visit = (nodes: readonly XmlNode[]) => {
      for (const node of nodes) {
        const field = state.field[state.field.length - 1];
        if (node.name === 'fldChar') {
          const kind = node.attrs.fldCharType;
          if (kind === 'begin') state.field.push({ instr: '', result: false, done: false });
          else if (kind === 'separate' && field) {
            field.result = true;
            const name = pageField(field.instr);
            if (name) {
              field.done = true;
              inlines.push({ kind: 'text', text: '', style, field: name });
            }
          } else if (kind === 'end' && field) {
            const name = pageField(field.instr);
            if (name && !field.done) inlines.push({ kind: 'text', text: '', style, field: name });
            state.field.pop();
          }
          continue;
        }
        if (node.name === 'instrText') {
          if (field && !field.result) field.instr += node.text;
          continue;
        }
        // Alanın kodu metin değildir; sayfa numarasının saklı eski değeri de basılmaz.
        if (field && (!field.result || field.done)) continue;
        switch (node.name) {
          case 't':
            for (const token of node.text.replace(/[\r\n]+/g, ' ').match(/\t|[^\t]+/g) ?? []) {
              if (token === '\t') inlines.push({ kind: 'tab', style });
              else push(token);
            }
            break;
          case 'tab':
          case 'ptab':
            inlines.push({ kind: 'tab', style });
            break;
          case 'br':
            inlines.push({ kind: node.attrs.type === 'page' ? 'pageBreak' : 'break', style });
            break;
          case 'cr':
            inlines.push({ kind: 'break', style });
            break;
          case 'noBreakHyphen':
            push('\u2011');
            break;
          case 'sym': {
            const code = Number.parseInt(node.attrs.char ?? '', 16);
            if (code > 0) push(String.fromCharCode(code));
            break;
          }
          case 'footnoteReference':
          case 'endnoteReference': {
            const key = `${node.name.replace('Reference', '')}-${node.attrs.id}`;
            if (!this.noteBodies.has(key)) break;
            this.noteOrder.push(key);
            this.notes.add('notes');
            inlines.push({ kind: 'text', text: String(this.noteOrder.length), style: { ...style, raise: 'super' } });
            break;
          }
          case 'AlternateContent':
            visit((child(node, 'Choice') ?? child(node, 'Fallback'))?.children ?? []);
            break;
          case 'drawing':
          case 'pict':
          case 'object': {
            inlines.push(...this.readImage(node, part, style));
            const collect = (parent: XmlNode) => {
              for (const item of parent.children) {
                if (item.name === 'txbxContent') {
                  this.notes.add('textBoxes');
                  boxes.push(...this.readBlocks(item.children, part, {}));
                } else if (item.name === 'AlternateContent') collect(child(item, 'Choice') ?? child(item, 'Fallback') ?? item);
                else collect(item);
              }
            };
            collect(node);
            break;
          }
        }
      }
    };
    visit(run.children);
    return inlines;
  }

  private readParagraph(node: XmlNode, part: Part, table: { run?: RunProps; para?: ParaProps }): { paragraph: Paragraph; styleId: string | undefined; contextual: boolean; boxes: Block[] } {
    const own = child(node, 'pPr');
    const styleId = child(own, 'pStyle')?.attrs.val ?? this.defaultStyle;
    const style = this.style(styleId);
    const direct = this.readPara(own);
    let para = mergePara(mergePara(this.defaults.para, table.para ?? {}), style?.para ?? {});
    const runBase = { ...this.defaults.run, ...table.run, ...style?.run };
    const markProps = { ...runBase, ...this.readRun(child(own, 'rPr')) };
    const numId = direct.numId ?? para.numId;
    const inlines: Inline[] = [];
    if (numId && numId !== '0') {
      const number = this.nextNumber(numId, direct.level ?? para.level ?? 0);
      if (number) {
        // Liste paragrafa doğrudan verildiyse girintisi biçemi ezer; biçemden geliyorsa biçemin girintisi geçerlidir.
        para = direct.numId ? mergePara(para, number.level.para) : mergePara(number.level.para, para);
        const { font, ...rest } = number.level.run;
        const symbolic = /^(symbol|wingdings|courier new)/i.test(font ?? '');
        const numberStyle = this.toStyle({ ...markProps, ...(font && !symbolic ? { font } : {}), ...rest, underline: rest.underline ?? false });
        if (number.text) inlines.push({ kind: 'text', text: number.text, style: numberStyle });
        if (number.text && number.level.suffix === 'tab') inlines.push({ kind: 'tab', style: numberStyle });
        else if (number.text && number.level.suffix === 'space') inlines.push({ kind: 'text', text: ' ', style: numberStyle });
      }
    }
    para = mergePara(para, direct);
    const boxes: Block[] = [];
    const state = { field: [] as { instr: string; result: boolean; done: boolean }[] };
    const visit = (nodes: readonly XmlNode[]) => {
      for (const item of nodes) {
        switch (item.name) {
          case 'r':
            inlines.push(...this.readRunContent(item, runBase, part, boxes, state));
            break;
          case 'ins':
          case 'moveTo':
            this.notes.add('revisions');
            visit(item.children);
            break;
          case 'del':
          case 'moveFrom':
            this.notes.add('revisions');
            break;
          case 'hyperlink':
          case 'smartTag':
          case 'customXml':
          case 'dir':
          case 'bdo':
            visit(item.children);
            break;
          case 'sdt':
            visit(child(item, 'sdtContent')?.children ?? []);
            break;
          case 'fldSimple': {
            const name = pageField(item.attrs.instr ?? '');
            if (name) inlines.push({ kind: 'text', text: '', style: this.toStyle({ ...runBase, ...this.readRun(child(child(item, 'r'), 'rPr')) }), field: name });
            else visit(item.children);
            break;
          }
          case 'oMath':
          case 'oMathPara': {
            this.notes.add('equations');
            const letters = (parent: XmlNode): string => parent.children.map((inner) => (inner.name === 't' ? inner.text : letters(inner))).join('');
            inlines.push({ kind: 'text', text: letters(item), style: this.toStyle(runBase) });
            break;
          }
        }
      }
    };
    visit(node.children);
    const tabs = new Map<number, TabStop>();
    for (const tab of para.tabs ?? []) {
      const at = Math.round(tab.position);
      if ('clear' in tab) tabs.delete(at);
      else tabs.set(at, tab);
    }
    const mark = this.toStyle(markProps);
    const paragraph: Paragraph = {
      kind: 'paragraph',
      inlines,
      align: para.align ?? 'left',
      left: para.left ?? 0,
      right: para.right ?? 0,
      firstLine: para.firstLine ?? 0,
      before: para.before ?? 0,
      after: para.after ?? 0,
      line: para.line ?? { rule: 'auto', value: 1 },
      tabs: [...tabs.values()],
      pageBreakBefore: para.pageBreakBefore ?? false,
      keepNext: para.keepNext ?? false,
      shade: para.shade ?? null,
      borders: para.borders ? { ...NO_BORDERS, ...para.borders } : null,
      mark,
    };
    return { paragraph, styleId, contextual: para.contextual ?? false, boxes };
  }

  // --- Tablo ----------------------------------------------------------------------------------

  private readTable(node: XmlNode, part: Part): Block {
    const own = child(node, 'tblPr');
    const styleId = child(own, 'tblStyle')?.attrs.val ?? this.defaultTable;
    const chain: XmlNode[] = [];
    for (let id = styleId, guard = 0; id && guard < 20; id = this.styles.get(id)?.basedOn, guard++) {
      const item = this.styles.get(id)?.table;
      if (item) chain.unshift(item);
    }
    const props = [...chain.map((item) => child(item, 'tblPr')), own];
    const last = <T,>(read: (item: XmlNode | undefined) => T | undefined): T | undefined => props.reduce<T | undefined>((found, item) => read(item) ?? found, undefined);
    const edge = (name: string, other?: string) => {
      let value: Border | null = null;
      for (const item of props) {
        const read = readBorder(child(child(item, 'tblBorders'), name) ?? (other ? child(child(item, 'tblBorders'), other) : undefined));
        if (read !== undefined) value = read;
      }
      return value;
    };
    const outer = { top: edge('top'), bottom: edge('bottom'), left: edge('left', 'start'), right: edge('right', 'end') };
    const insideH = edge('insideH');
    const insideV = edge('insideV');
    const side = (source: XmlNode | undefined, name: string, other?: string) => {
      const found = child(source, name) ?? (other ? child(source, other) : undefined);
      return found ? twips(found.attrs.w) : undefined;
    };
    const margins = (name: string, other?: string) => last((item) => side(child(item, 'tblCellMar'), name, other));
    const padding = { top: margins('top') ?? 0, right: margins('right', 'end') ?? 5.4, bottom: margins('bottom') ?? 0, left: margins('left', 'start') ?? 5.4 };
    const style = this.style(styleId);
    const firstRow = chain.flatMap((item) => all(item, 'tblStylePr')).filter((item) => item.attrs.type === 'firstRow');
    const look = child(own, 'tblLook')?.attrs;
    const useFirstRow = look ? (look.firstRow !== undefined ? look.firstRow === '1' : (Number.parseInt(look.val ?? '0', 16) & 0x20) !== 0) : false;

    const rowNodes: XmlNode[] = [];
    const collect = (nodes: readonly XmlNode[]) => {
      for (const item of nodes) {
        if (item.name === 'tr') rowNodes.push(item);
        else if (item.name === 'sdt') collect(child(item, 'sdtContent')?.children ?? []);
        else if (item.name === 'ins' || item.name === 'customXml') collect(item.children);
      }
    };
    collect(node.children);
    const rows = rowNodes.map((row, rowIndex): TableRow => {
      const rowProps = child(row, 'trPr');
      const cellNodes = row.children.flatMap((item) => (item.name === 'tc' ? [item] : item.name === 'sdt' ? all(child(item, 'sdtContent'), 'tc') : []));
      const headed = useFirstRow && rowIndex === 0 ? firstRow : [];
      const headRun = Object.assign({}, ...headed.map((item) => this.readRun(child(item, 'rPr')))) as RunProps;
      const cells = cellNodes.map((cell, cellIndex): TableCell => {
        const cellProps = child(cell, 'tcPr');
        const borders = child(cellProps, 'tcBorders');
        const headBorders = headed.map((item) => child(child(item, 'tcPr'), 'tcBorders'));
        const pick = (name: string, other: string | undefined, base: Border | null) => {
          let value = base;
          for (const source of [...headBorders, borders]) {
            const read = readBorder(child(source, name) ?? (other ? child(source, other) : undefined));
            if (read !== undefined) value = read;
          }
          return value;
        };
        const merge = child(cellProps, 'vMerge');
        const mar = child(cellProps, 'tcMar');
        const shade = [...headed.map((item) => readShade(child(child(item, 'tcPr'), 'shd'))), readShade(child(cellProps, 'shd'))].reduce<string | null>((found, item) => item ?? found, null);
        return {
          blocks: this.readBlocks(cell.children, part, { run: { ...style?.run, ...headRun }, para: style?.para }),
          span: Math.max(1, Number(child(cellProps, 'gridSpan')?.attrs.val) || 1),
          merge: merge ? (merge.attrs.val === 'restart' ? 'start' : 'continue') : null,
          borders: {
            top: pick('top', undefined, rowIndex === 0 ? outer.top : insideH),
            bottom: pick('bottom', undefined, rowIndex === rowNodes.length - 1 ? outer.bottom : insideH),
            left: pick('left', 'start', cellIndex === 0 ? outer.left : insideV),
            right: pick('right', 'end', cellIndex === cellNodes.length - 1 ? outer.right : insideV),
          },
          shade,
          vertical: ({ center: 'center', bottom: 'bottom' } as const)[child(cellProps, 'vAlign')?.attrs.val ?? ''] ?? 'top',
          padding: {
            top: side(mar, 'top') ?? padding.top,
            right: side(mar, 'right', 'end') ?? padding.right,
            bottom: side(mar, 'bottom') ?? padding.bottom,
            left: side(mar, 'left', 'start') ?? padding.left,
          },
        };
      });
      return {
        cells,
        skip: Number(child(rowProps, 'gridBefore')?.attrs.val) || 0,
        height: twips(child(rowProps, 'trHeight')?.attrs.val),
        header: isOn(child(rowProps, 'tblHeader')) ?? false,
        keepTogether: isOn(child(rowProps, 'cantSplit')) ?? false,
      };
    });
    const columns = Math.max(1, ...rows.map((row) => row.skip + row.cells.reduce((sum, cell) => sum + cell.span, 0)));
    let widths = all(child(node, 'tblGrid'), 'gridCol').map((item) => twips(item.attrs.w));
    if (widths.length < columns || widths.some((value) => value <= 0)) {
      widths = Array.from({ length: columns }, (_, index) => (widths[index] > 0 ? widths[index] : 0));
      rowNodes.forEach((row) => {
        let column = Number(child(child(row, 'trPr'), 'gridBefore')?.attrs.val) || 0;
        for (const cell of all(row, 'tc')) {
          const cellProps = child(cell, 'tcPr');
          const span = Math.max(1, Number(child(cellProps, 'gridSpan')?.attrs.val) || 1);
          const width = child(cellProps, 'tcW');
          if (span === 1 && width && width.attrs.type !== 'pct' && column < columns) widths[column] = Math.max(widths[column], twips(width.attrs.w));
          column += span;
        }
      });
      const known = widths.filter((value) => value > 0);
      const spare = known.length > 0 ? known.reduce((sum, value) => sum + value, 0) / known.length : 450 / columns;
      widths = widths.map((value) => (value > 0 ? value : spare));
    }
    const jc = last((item) => child(item, 'jc')?.attrs.val);
    const indent = last((item) => (child(item, 'tblInd') ? twips(child(item, 'tblInd')?.attrs.w) : undefined)) ?? 0;
    return {
      kind: 'table',
      widths,
      fixed: last((item) => child(item, 'tblLayout')?.attrs.type) === 'fixed',
      rows,
      align: jc === 'center' ? 'center' : jc === 'right' || jc === 'end' ? 'right' : 'left',
      // Eski Word düzeninde tablonun METNİ kenar boşluğuna hizalanır, çizgisi dışarı taşar.
      left: indent - (this.oldLayout ? padding.left : 0),
    };
  }

  private readBlocks(nodes: readonly XmlNode[], part: Part, table: { run?: RunProps; para?: ParaProps }, onSection?: (props: XmlNode, blocks: Block[]) => void): Block[] {
    let blocks: Block[] = [];
    let previous: { paragraph: Paragraph; styleId: string | undefined; contextual: boolean } | null = null;
    const visit = (items: readonly XmlNode[]) => {
      for (const node of items) {
        if (node.name === 'p') {
          const { boxes, ...entry } = this.readParagraph(node, part, table);
          // "Aynı biçemdeki paragraflar arasına boşluk ekleme"
          if (previous && previous.styleId === entry.styleId) {
            if (previous.contextual) previous.paragraph.after = 0;
            if (entry.contextual) entry.paragraph.before = 0;
          }
          blocks.push(entry.paragraph, ...boxes);
          previous = entry;
          const section = child(child(node, 'pPr'), 'sectPr');
          if (section && onSection) {
            onSection(section, blocks);
            blocks = [];
            previous = null;
          }
        } else if (node.name === 'tbl') {
          blocks.push(this.readTable(node, part));
          previous = null;
        } else if (node.name === 'sdt') visit(child(node, 'sdtContent')?.children ?? []);
        else if (node.name === 'ins' || node.name === 'customXml' || node.name === 'moveTo') visit(node.children);
        else if (node.name === 'AlternateContent') visit((child(node, 'Choice') ?? child(node, 'Fallback'))?.children ?? []);
        else if (node.name === 'altChunk') this.notes.add('objects');
      }
    };
    visit(nodes);
    return blocks;
  }

  // --- Belge ----------------------------------------------------------------------------------

  async read(): Promise<FlowSection[]> {
    const rootRels = child(parseXml((await this.text('_rels/.rels')) ?? ''), 'Relationships');
    const target = all(rootRels, 'Relationship').find((rel) => rel.attrs.Type === `${REL}/officeDocument` || rel.attrs.Type?.endsWith('/officeDocument'))?.attrs.Target;
    const main = await this.part(target ? resolvePath('', target) : 'word/document.xml');
    const body = child(child(main?.root, 'document'), 'body');
    if (!main || !body) throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'notWord' });
    await this.loadShared(main);

    const drafts: { props: XmlNode | undefined; blocks: Block[] }[] = [];
    const rest = this.readBlocks(body.children, main, {}, (props, blocks) => drafts.push({ props, blocks }));
    drafts.push({ props: child(body, 'sectPr'), blocks: rest });

    // Dipnotlar sayfa altına bölünmez; belgenin sonunda numarasıyla listelenir.
    if (this.noteOrder.length > 0) {
      const seen = this.noteOrder.slice();
      seen.forEach((key, index) => {
        const node = this.noteBodies.get(key);
        const part = this.noteParts.get(key);
        if (!node || !part) return;
        const blocks = this.readBlocks(node.children, part, {});
        const first = blocks.find((block): block is Paragraph => block.kind === 'paragraph');
        if (first) {
          first.inlines.unshift({ kind: 'text', text: `${index + 1} `, style: { ...first.mark, raise: 'super' } });
          if (index === 0) {
            first.before = 18;
            first.borders = { ...NO_BORDERS, top: { width: 0.5, color: '#000000' } };
          }
        }
        drafts[drafts.length - 1].blocks.push(...blocks);
      });
    }

    const sections: FlowSection[] = [];
    let headers: Record<string, Block[]> = {};
    for (const { props, blocks } of drafts) {
      const size = child(props, 'pgSz')?.attrs;
      const margin = child(props, 'pgMar')?.attrs;
      const clampSide = (value: number, fallback: number) => (value >= 72 && value <= 14400 ? value : fallback);
      const page = { width: clampSide(twips(size?.w), 595.28), height: clampSide(twips(size?.h), 841.89) };
      if ((Number(child(props, 'cols')?.attrs.num) || 1) > 1) this.notes.add('columns');
      headers = { ...headers };
      for (const ref of props?.children ?? []) {
        if (ref.name !== 'headerReference' && ref.name !== 'footerReference') continue;
        const path = main.rels.get(ref.attrs.id ?? '');
        const part = path ? await this.part(path) : null;
        const kind = ref.name === 'headerReference' ? 'header' : 'footer';
        const content = part ? this.readBlocks(child(part.root, kind === 'header' ? 'hdr' : 'ftr')?.children ?? [], part, {}) : [];
        headers[`${kind}-${ref.attrs.type ?? 'default'}`] = content;
      }
      // Çift taraflı cilt payı sola eklenir.
      const gutter = twips(margin?.gutter);
      const section: FlowSection = {
        page,
        margins: {
          top: Math.abs(twips(margin?.top, 72)),
          right: Math.max(0, twips(margin?.right, 72)),
          bottom: Math.abs(twips(margin?.bottom, 72)),
          left: Math.max(0, twips(margin?.left, 72)) + gutter,
          header: twips(margin?.header, 36),
          footer: twips(margin?.footer, 36),
        },
        header: headers['header-default'] ?? [],
        footer: headers['footer-default'] ?? [],
        first: isOn(child(props, 'titlePg')) ? { header: headers['header-first'] ?? [], footer: headers['footer-first'] ?? [] } : null,
        blocks,
      };
      if (section.page.width - section.margins.left - section.margins.right < 60) section.margins = { ...section.margins, left: 36, right: 36 };
      const previous = sections[sections.length - 1];
      const same = previous && previous.page.width === page.width && previous.page.height === page.height && previous.margins.left === section.margins.left && previous.margins.right === section.margins.right;
      if (same && child(props, 'type')?.attrs.val === 'continuous') previous.blocks.push(...blocks);
      else sections.push(section);
    }
    return sections;
  }

  imageBytes(path: string): Promise<Uint8Array> | null {
    return this.zip.file(path)?.async('uint8array') ?? null;
  }
}

function pageField(instruction: string): 'page' | 'pages' | null {
  const name = instruction.trim().split(/\s+/)[0]?.toUpperCase();
  return name === 'PAGE' ? 'page' : name === 'NUMPAGES' || name === 'SECTIONPAGES' ? 'pages' : null;
}

const utf16 = (text: string) => [...text].flatMap((char) => [char.charCodeAt(0), 0]);
function includes(bytes: Uint8Array, needle: readonly number[]): boolean {
  outer: for (let i = 0; i + needle.length <= bytes.length; i++) {
    for (let j = 0; j < needle.length; j++) if (bytes[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

async function openDocx(bytes: Uint8Array): Promise<JSZip> {
  const kind = sniffWord(bytes);
  if (kind === 'ole') throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: includes(bytes, utf16('EncryptedPackage')) ? 'locked' : 'doc' });
  if (kind === 'rtf') throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'rtf' });
  if (kind !== 'zip') throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'notWord' });
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'broken' });
  }
  if (!Object.keys(zip.files).some((name) => /(^|\/)document\d*\.xml$/.test(name))) throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'notWord' });
  // Küçük görünüp açılınca belleği dolduran dosya (zip bombası) baştan reddedilir.
  const { maxTotalBytes } = activeLimits();
  let total = 0;
  for (const file of Object.values(zip.files)) total += (file as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0;
  if (total > maxTotalBytes) throw new PdfEngineError('TOO_LARGE', { limit: 'totalSize', max: maxTotalBytes, actual: total });
  return zip;
}

/** Seçim adımındaki kontrol: gerçekten açılabilen bir Word belgesi mi? */
export async function inspectWord(bytes: Uint8Array): Promise<{ ok: true }> {
  assertInputLimits([bytes]);
  await openDocx(bytes);
  return { ok: true };
}

/** Görselin PDF'e gömülecek en uzun kenarı; baskı için yeterli, dosyayı şişirmez. */
const MAX_IMAGE_SIDE = 3000;

export async function docxToPdf(input: Uint8Array, options: Record<string, never>, ctx: EngineContext): Promise<DocumentOutput> {
  void options;
  assertInputLimits([input]);
  const checkpoint = createCheckpoint(ctx);
  await checkpoint(0);
  const reader = new DocxReader(await openDocx(input));
  const sections = await reader.read();
  await checkpoint(10);
  const hasContent = (blocks: readonly Block[]): boolean => blocks.some((block) => (block.kind === 'table' ? block.rows.length > 0 : block.inlines.some((inline) => inline.kind === 'image' || (inline.kind === 'text' && inline.text.trim().length > 0))));
  if (!sections.some((section) => hasContent(section.blocks) || hasContent(section.header) || hasContent(section.footer))) throw new PdfEngineError('UNSUPPORTED_DOCUMENT', { reason: 'empty' });

  const doc = await createPdf();
  const embedded = new Map<string, PDFImage | null>();
  const images: (PDFImage | null)[] = [];
  for (let i = 0; i < reader.images.length; i++) {
    const { path, crop } = reader.images[i];
    const key = `${path}|${crop ? Object.values(crop).join() : ''}`;
    let image = embedded.get(key);
    if (image === undefined) {
      try {
        const bytes = await reader.imageBytes(path);
        if (!bytes) throw new PdfEngineError('UNSUPPORTED_IMAGE');
        const prepared = await prepareImage(bytes, { format: 'auto', maxSide: MAX_IMAGE_SIDE, crop: crop ?? undefined });
        image = prepared.format === 'png' ? await doc.embedPng(prepared.bytes) : await doc.embedJpg(prepared.bytes);
        await image.embed();
      } catch (error) {
        // EMF/WMF gibi tarayıcının açamadığı biçimler: yeri boş kalır ve bildirilir.
        if (error instanceof PdfEngineError && error.code !== 'UNSUPPORTED_IMAGE' && error.code !== 'TOO_LARGE') throw error;
        reader.notes.add('images');
        image = null;
      }
      embedded.set(key, image);
    }
    images.push(image);
    await checkpoint(percentOf(i + 1, reader.images.length, 10, 30));
  }
  const fonts = new FlowFonts(doc);
  await renderFlow(sections, { doc, fonts, images, checkpoint, from: 30, to: 90 });
  if (fonts.missing) reader.notes.add('missingGlyphs');
  const bytes = await savePdf(doc);
  await checkpoint(100);
  return { bytes, pageCount: doc.getPageCount(), notes: [...reader.notes] };
}
