import { z } from 'zod';
import { addressWords } from './slug';
import { LANGS } from './words';

/** Avukatın kendi eklediği parçalar: ayrı sayfa, ana sayfada bölüm veya menüde bağlantı. */
export const EXTRA_KINDS = ['sayfa', 'bolum', 'baglanti'] as const;
export type ExtraKind = (typeof EXTRA_KINDS)[number];
export const MAX_EXTRAS = 12;
export const MAX_EXTRA_TEXT = 4000;
export const MAX_JOBS = 8;
export const JOB_TYPES = ['Tam zamanlı', 'Yarı zamanlı', 'Yasal staj', 'Yaz stajı', 'Uzaktan'] as const;
const JOB_TYPES_EN: Record<string, string> = { 'Tam zamanlı': 'Full time', 'Yarı zamanlı': 'Part time', 'Yasal staj': 'Legal traineeship', 'Yaz stajı': 'Summer internship', Uzaktan: 'Remote' };
export const jobType = (type: string, lang: string) => (lang === 'en' ? (JOB_TYPES_EN[type] ?? type) : type);

/** Menüde ve ana sayfada yeri değişebilen hazır bölümler. */
export const MENU_KEYS = ['about', 'areas', 'posts', 'team', 'career', 'contact'] as const;
export type MenuKey = (typeof MENU_KEYS)[number];
export const EXTRA_ID = /^[a-z0-9]{8}$/;
/** Hazır bölümün adı ya da `x-` ile başlayan, eklenen parçanın kimliği. */
export const MENU_ITEM = /^(about|areas|posts|team|career|contact|x-[a-z0-9]{8})$/;
export const extraKey = (id: string) => `x-${id}`;
export const newExtraId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 8);

/** Yalnız http ve https. `www.ornek.com` gibi yazılan adresin başı tamamlanır. */
export function webHref(value: string): string | null {
  const text = value.trim();
  if (!text || /\s/.test(text)) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`);
    return /^https?:$/.test(url.protocol) && /^[^.]+(\.[^.]+)+$/.test(url.hostname) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

/** Sayfanın adresi başlığından gelir; aynı dilde iki sayfa aynı adresi alamaz. */
export function extraSlug(title: string, taken: readonly string[]): string {
  const base = addressWords(title).join('-').slice(0, 70).replace(/-+$/, '') || 'sayfa';
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    if (!taken.includes(slug)) return slug;
  }
}

/** Sıra hiç değiştirilmemişse verilen sıra korunur. Sonradan eklenen parça, sıradaki önceki komşusunun arkasına girer. */
export function arrange<T>(items: readonly T[], keyOf: (item: T) => string, order: readonly string[]): T[] {
  const known = items.filter((item) => order.includes(keyOf(item))).sort((a, b) => order.indexOf(keyOf(a)) - order.indexOf(keyOf(b)));
  if (!known.length) return [...items];
  const list = [...known];
  items.forEach((item, at) => {
    if (list.includes(item)) return;
    const before = items.slice(0, at).reverse().find((other) => list.includes(other));
    list.splice(before ? list.indexOf(before) + 1 : 0, 0, item);
  });
  return list;
}

export type Block = { kind: 'h' | 'p'; text: string } | { kind: 'ul'; items: string[] };
/** Düz metni bloklara ayırır: `## ` ara başlık, `- ` madde, diğer satırlar paragraf. */
export function blocks(text: string): Block[] {
  const list: Block[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const item = /^[-•*]\s+(.+)$/.exec(line)?.[1];
    const last = list[list.length - 1];
    if (item) {
      if (last?.kind === 'ul') last.items.push(item);
      else list.push({ kind: 'ul', items: [item] });
    } else if (/^#{1,3}\s+\S/.test(line)) list.push({ kind: 'h', text: line.replace(/^#+\s+/, '') });
    else if (line) list.push({ kind: 'p', text: line });
  }
  return list;
}

/** Ziyaretçi sayfasının okuduğu hâl. */
export const extraContent = z.object({
  id: z.string().regex(EXTRA_ID), kind: z.enum(EXTRA_KINDS), slug: z.string().max(90).default(''), title: z.string().trim().min(1).max(60), text: z.string().max(MAX_EXTRA_TEXT).default(''),
  image: z.string().max(300).nullable().default(null), href: z.string().max(400).default(''),
});
export const jobContent = z.object({ title: z.string().trim().min(1).max(90), type: z.string().max(30).default(''), place: z.string().max(60).default(''), text: z.string().max(1500).default(''), until: z.string().default('') });
export const LANG = z.enum(LANGS);
