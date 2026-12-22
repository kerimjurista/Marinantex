import type { ReadyFile } from './types';

// Sayfa Düzenle'nin durumu: saf fonksiyonlar, React'siz test edilir.
// Her değişiklik yeni bir liste üretir; eski listeler geri alma geçmişinde durur.

export interface OrganizeItem {
  /** Kaynak belgedeki sayfa numarası (1 tabanlı); her sayfa listede en çok bir kez bulunur. */
  page: number;
  /** Mevcut /Rotate değerinin üzerine eklenecek açı: 0, 90, 180 ya da 270. */
  rotate: number;
}

export interface OrganizeOptions {
  /** Durum hangi dosyaya ait? Kullanıcı geri dönüp başka dosya seçerse eski düzen uygulanmaz. */
  fileId: string | null;
  items: readonly OrganizeItem[];
  past: readonly (readonly OrganizeItem[])[];
}

export const UNDO_LIMIT = 50;

export const emptyOrganize: OrganizeOptions = { fileId: null, items: [], past: [] };

/** Seçili dosyanın düzeni; durum başka dosyaya aitse belgenin özgün sırasından başlar. */
export function organizeFor(options: OrganizeOptions, files: readonly ReadyFile[]): OrganizeOptions {
  const file = files[0];
  if (!file) return emptyOrganize;
  if (options.fileId === file.id) return options;
  return {
    fileId: file.id,
    items: Array.from({ length: file.info.pageCount ?? 0 }, (_, index) => ({ page: index + 1, rotate: 0 })),
    past: [],
  };
}

function commit(state: OrganizeOptions, items: readonly OrganizeItem[]): OrganizeOptions {
  return { ...state, items, past: [...state.past, state.items].slice(-UNDO_LIMIT) };
}

export function movePage(state: OrganizeOptions, page: number, to: number): OrganizeOptions {
  const from = state.items.findIndex((item) => item.page === page);
  const target = Math.max(0, Math.min(state.items.length - 1, to));
  if (from < 0 || from === target) return state;
  const items = [...state.items];
  const [moved] = items.splice(from, 1);
  items.splice(target, 0, moved);
  return commit(state, items);
}

const quarterTurn = (item: OrganizeItem): OrganizeItem => ({ ...item, rotate: (item.rotate + 90) % 360 });

export function rotatePage(state: OrganizeOptions, page: number): OrganizeOptions {
  if (!state.items.some((item) => item.page === page)) return state;
  return commit(state, state.items.map((item) => (item.page === page ? quarterTurn(item) : item)));
}

export function rotateAll(state: OrganizeOptions): OrganizeOptions {
  return state.items.length === 0 ? state : commit(state, state.items.map(quarterTurn));
}

export function removePage(state: OrganizeOptions, page: number): OrganizeOptions {
  const items = state.items.filter((item) => item.page !== page);
  return items.length === state.items.length ? state : commit(state, items);
}

export function undo(state: OrganizeOptions): OrganizeOptions {
  const previous = state.past.at(-1);
  return previous ? { ...state, items: previous, past: state.past.slice(0, -1) } : state;
}

export function isUnchanged(state: OrganizeOptions, pageCount: number): boolean {
  return state.items.length === pageCount && state.items.every((item, index) => item.page === index + 1 && item.rotate === 0);
}
