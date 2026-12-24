import { useSyncExternalStore } from 'react';

const noChange = () => () => {};

/**
 * Sunucudan gelen parça tarayıcıda devralınırken false, sonrasında true döner.
 * Sayfanın parçaları ayrı ayrı devralınır: geç kalan parça, tarayıcıda saklı tercihler o arada okunmuş
 * olsa da önce sunucunun çizdiği hâlle eşleşmelidir; yoksa React o parçayı atıp baştan çizer (hata 418).
 */
export function useHydrated() {
  return useSyncExternalStore(noChange, () => true, () => false);
}
