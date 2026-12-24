/** Aramada iki tarafı da aynı biçime getirir: büyük/küçük harf ve I, İ, ı, i farkı sonucu etkilemez. */
export function searchText(value: string) {
  return value.toLocaleLowerCase('tr-TR').replaceAll('i̇', 'i').replaceAll('ı', 'i');
}
