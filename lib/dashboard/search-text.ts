/**
 * Aramada iki tarafı da aynı biçime getirir: büyük/küçük harf, I, İ, ı, i farkı ve Türkçe harf yerine
 * yalın harf yazmak ("ornek", "cizelge") sonucu etkilemez.
 */
export function searchText(value: string) {
  return value.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/\p{M}/gu, '').replaceAll('ı', 'i');
}
