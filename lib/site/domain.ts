import { addressWords, bannedWord, type Identity } from './address';
import { plainName } from './draft';

/** Siteye bağlanabilen tek uzantı: av.tr adresini yalnız avukat, büro ve ortaklık alabilir. */
const OWN = /^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]\.av\.tr$/;
export const ownDomain = (name: string) => OWN.test(name) && !name.includes('--');

/** Avukatın yapıştırdığı adresi sadeleştirir: https://www.AdaEr.av.tr/ yerine adaer.av.tr. */
export const tidyDomain = (text: string) =>
  text.trim().replace(/İ/g, 'i').replace(/I/g, 'i').toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/[/?#].*$/, '').replace(/:\d+$/, '').replace(/\.$/, '').replace(/^www\./, '');

/** Bağlanamama nedeni ya da null. Adresin avukata ait olduğunu bu kontrol değil, DNS kaydı gösterir. */
export function domainProblem(name: string, identity: Identity): string | null {
  if (/[^\x20-\x7e]/.test(name)) return 'Türkçe harfli adresler şimdilik bağlanamıyor. Adresi ı, ğ, ü, ş, ö, ç kullanmadan yazılan hâliyle girin.';
  if (!ownDomain(name)) return 'Adresi adsoyad.av.tr biçiminde yazın. Yalnız av.tr ile biten adresler bağlanır.';
  const own = addressWords(plainName(identity.name));
  const office = identity.kind === 'buro' ? addressWords(identity.office).filter((word) => !/^(avukatlik|hukuk|burosu|buro|ofisi|ofis|ortakligi|ve|av)$/.test(word)) : [];
  const names = [...own, ...office].filter((word) => word.length > 1).sort((a, b) => b.length - a.length);
  const label = name.slice(0, -'.av.tr'.length);
  const rest = names.reduce((text, word) => text.replaceAll(word, ' '), label);
  if (rest === label) return `Bu adreste ${identity.kind === 'buro' ? 'adınız, soyadınız veya büronuzun adı' : 'adınız veya soyadınız'} geçmiyor. Onaylı bilgilerinizle uyuşan adresi yazın.`;
  const banned = bannedWord(rest, own);
  return banned ? `Adreste “${banned}” sözü var. Reklam yasağı nedeniyle şehir, dava türü ve övgü içeren adres bağlanmaz.` : null;
}

export type DomainRecord = {
  type: 'A' | 'CNAME' | 'TXT';
  /** Panelde ad alanına yazılacak kısa hâl. */
  host: string;
  /** Kaydın tam adı. */
  full: string;
  value: string;
  ok: boolean;
  /** Aynı adda bulunan, silinmesi gereken kayıtlar. */
  wrong: string[];
};
export type DomainState = {
  /** Bağlama hizmeti kurulu. */
  ready: boolean;
  domain: { name: string; proved: boolean; live: boolean; /** Daha önce açılmıştı. */ was: boolean; www: boolean; records: DomainRecord[] } | null;
};
