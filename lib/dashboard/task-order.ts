// Üyenin görev sırası için sütun yok; sıra bu tarayıcıda, hesaba göre ayrı saklanır.
const key = (userId: string) => 'lexlieu.task-order.v1.' + userId;

export function readTaskOrder(userId: string | null): string[] {
  if (!userId || typeof window === 'undefined') return [];
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key(userId)) ?? '[]');
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function saveTaskOrder(userId: string | null, order: string[]) {
  if (!userId) return;
  try {
    if (order.length) localStorage.setItem(key(userId), JSON.stringify(order));
    else localStorage.removeItem(key(userId));
  } catch {
    // Depolama kapalıysa sıra sayfa yenilenene kadar geçerlidir.
  }
}
