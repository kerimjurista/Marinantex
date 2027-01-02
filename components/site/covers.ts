import type { Picture } from './premium';

const COVERS: Picture[] = ['desk', 'arcade', 'library', 'stairs', 'room', 'facade', 'paper', 'colonnade'];
/**
 * Kapağı olmayan yazıların görselleri. Eskiden yeniye dağıtılır: yan yana duran yazılar aynı görseli almaz ve
 * yeni yazı eklemek eskilerin görselini değiştirmez.
 */
export function coverPictures(posts: readonly { id: string; date: string }[]): Map<string, Picture> {
  const chosen = new Map<string, Picture>();
  const recent: number[] = [];
  for (const { id } of [...posts].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))) {
    let at = 0;
    for (const letter of id) at = (at * 31 + (letter.codePointAt(0) ?? 0)) % 9973;
    at %= COVERS.length;
    while (recent.slice(-5).includes(at)) at = (at + 1) % COVERS.length;
    recent.push(at);
    chosen.set(id, COVERS[at]);
  }
  return chosen;
}
