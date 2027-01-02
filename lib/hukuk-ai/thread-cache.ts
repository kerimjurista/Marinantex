import type { HistoryState } from './history.server';

/**
 * Sohbet listesinin ve açılmak üzere olan sohbetin bellekteki kopyası. Yalnız bu sekmenin belleğindedir:
 * depolamaya yazılmaz, sayfa yenilenince gider. Anahtar kullanıcı kimliğidir; başka hesap bu kopyayı görmez.
 */
const lists = new Map<string, HistoryState>();
export const recallList = (owner: string) => (owner === 'guest' ? null : lists.get(owner) ?? null);
export function rememberList(owner: string, state: HistoryState) {
  // Sunucu belleği kullanıcılar arasında ortaktır, oraya yazılmaz.
  if (owner !== 'guest' && typeof window !== 'undefined') lists.set(owner, state);
}

const FRESH = 20000;
const reads = new Map<string, { at: number; data: Promise<unknown> }>();
/** Satırın üzerine gelinince sohbeti önceden ister; tıklanınca beklenmez. */
export function readAhead<T>(key: string, load: () => Promise<T>, now = Date.now()): Promise<T> {
  const found = reads.get(key);
  if (found && now - found.at < FRESH) return found.data as Promise<T>;
  const data = load();
  reads.set(key, { at: now, data });
  // Başarısız okuma saklanmaz; tıklama yeniden dener.
  data.catch(() => { if (reads.get(key)?.data === data) reads.delete(key); });
  return data;
}
/** Hazır okumayı bir kez kullanır; sonraki açılış sunucudan güncel hâli alır. */
export async function takeRead<T>(key: string, load: () => Promise<T>, now = Date.now()): Promise<T> {
  const data = readAhead(key, load, now);
  reads.delete(key);
  return data;
}
/** Sohbet değişince (yeni soru, silme) hazır okumalar geçersizdir. */
export const dropReads = () => reads.clear();
