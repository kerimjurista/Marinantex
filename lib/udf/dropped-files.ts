/** Belgeye görsel olarak konabilen dosya; tarayıcının açamadığı biçim eklenirken anlaşılır. */
export function isImageFile(file: { name: string; type: string }): boolean {
  return file.type.startsWith('image/') || /\.(jpe?g|png|gif|webp|bmp|heic|heif|avif)$/i.test(file.name);
}

export type DropPlan<Item> =
  /** Görseller açık belgeye eklenir. */
  | { kind: 'insert'; images: Item[] }
  /** Açık belge yokken bırakılan görsel: belgeye mi konacak, yazısı mı okunacak, sorulur. */
  | { kind: 'ask'; image: Item }
  /** Belge dosyası açılır. */
  | { kind: 'open'; file: Item }
  | { kind: 'refuse'; reason: 'locked' | 'unknown' };

/** Bırakılan dosyalarla ne yapılacağı. Görselin yazısı hiçbir zaman kendiliğinden okunmaz. */
export function planDrop<Item extends { name: string; type: string }>(
  files: Item[],
  { editing, locked, opens }: { editing: boolean; locked: boolean; opens: (name: string) => boolean },
): DropPlan<Item> {
  const file = files.find((item) => !isImageFile(item) && opens(item.name));
  if (file) return { kind: 'open', file };
  const images = files.filter(isImageFile);
  const [image] = images;
  if (!image) return { kind: 'refuse', reason: 'unknown' };
  if (!editing) return { kind: 'ask', image };
  return locked ? { kind: 'refuse', reason: 'locked' } : { kind: 'insert', images };
}
