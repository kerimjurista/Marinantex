/**
 * Bağlantıyla değil kodla yapılan sayfa geçişleri (komut paleti gibi) buradan geçer.
 * Kaydedilmemiş belgesi olan sayfa geçişi durdurup kullanıcıya sorabilir.
 */
type Guard = (go: () => void) => void;

let guard: Guard | null = null;

export function guardNavigation(next: Guard): () => void {
  guard = next;
  return () => {
    if (guard === next) guard = null;
  };
}

export function leavePage(go: () => void): void {
  if (guard) guard(go);
  else go();
}
