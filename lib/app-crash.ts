const RELOADED_AT = 'lexlieu_kod_yenileme';

/** Yayın sırasında açık kalan sekme eski kod parçasını isteyebilir; sayfa yenilenince yeni sürüm iner. */
export const isStaleCode = (error: { name?: string; message?: string }) =>
  error.name === 'ChunkLoadError' ||
  /Loading (?:CSS )?chunk|dynamically imported module|Importing a module script failed|error loading dynamically/i.test(error.message ?? '');

/** Bir dakika içinde ikinci kez yenilemez; dosya gerçekten yoksa sayfa döngüye girmez. */
export function mayReload(storage: Pick<Storage, 'getItem' | 'setItem'>, now: number): boolean {
  try {
    if (now - Number(storage.getItem(RELOADED_AT) ?? 0) < 60_000) return false;
    storage.setItem(RELOADED_AT, String(now));
    return true;
  } catch {
    return false;
  }
}
