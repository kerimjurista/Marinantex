import type { BrowserStore } from '../browser-documents';
import type { Reader } from '../writing/report';
import type { IssueKind } from './types';

const ON_KEY = 'lexlieu:udf-yazim-denetimi';
const STYLE_KEY = 'lexlieu:udf-uslup-onerileri';
const READER_KEY = 'lexlieu:udf-okuyan';
const wordsKey = (owner: string) => `lexlieu:udf-sozluk:${owner}`;
const WORD_LIMIT = 2000;
const fold = (text: string) => text.toLocaleLowerCase('tr-TR').replace(/’/g, "'").trim();

export function readProofingOn(store: BrowserStore): boolean {
  try {
    return store.getItem(ON_KEY) !== 'kapali';
  } catch {
    return true;
  }
}

export function saveProofingOn(store: BrowserStore, on: boolean): void {
  try {
    store.setItem(ON_KEY, on ? 'acik' : 'kapali');
  } catch {
    // Tercih yalnız bu açılışta geçerli olur.
  }
}

export function readStyleOn(store: BrowserStore): boolean {
  try {
    return store.getItem(STYLE_KEY) !== 'kapali';
  } catch {
    return true;
  }
}

export function saveStyleOn(store: BrowserStore, on: boolean): void {
  try {
    store.setItem(STYLE_KEY, on ? 'acik' : 'kapali');
  } catch {
    // Tercih yalnız bu açılışta geçerli olur.
  }
}

/** "Yazı özeti"nde metnin kime yazıldığı. */
export function readReader(store: BrowserStore): Reader {
  try {
    return store.getItem(READER_KEY) === 'client' ? 'client' : 'court';
  } catch {
    return 'court';
  }
}

export function saveReader(store: BrowserStore, reader: Reader): void {
  try {
    store.setItem(READER_KEY, reader);
  } catch {
    // Tercih yalnız bu açılışta geçerli olur.
  }
}

export function readOwnWords(store: BrowserStore, owner: string): string[] {
  try {
    const words: unknown = JSON.parse(store.getItem(wordsKey(owner)) ?? '[]');
    return Array.isArray(words) ? words.filter((word) => typeof word === 'string' && word) : [];
  } catch {
    return [];
  }
}

export function saveOwnWords(store: BrowserStore, owner: string, words: string[]): boolean {
  try {
    store.setItem(wordsKey(owner), JSON.stringify(words.slice(-WORD_LIMIT)));
    return true;
  } catch {
    return false;
  }
}

/** Sözlüğe eklenecek yalın hâl: "Aksoylu'nun" için "aksoylu". */
export const ownWord = (text: string) => fold(text).split("'")[0]!;

/** Sözlükteki söz ekleriyle de tanınır: "aksoylu" eklenince "Aksoylu'nun" ve "aksoylular" çizilmez. */
export function skipIssue(text: string, kind: IssueKind, own: readonly string[], ignored: ReadonlySet<string>): boolean {
  if (ignored.has(`${kind}:${text}`)) return true;
  if (kind !== 'spelling') return false;
  const word = fold(text);
  return own.some((item) => word === item || word.startsWith(`${item}'`) || (item.length >= 4 && word.startsWith(item) && word.length - item.length <= 6));
}
