import type { JSONContent } from '@tiptap/core';
import { withoutSuggestions } from '@/apps/web/lib/editor/suggestions';
import { MAX_PICTURE_BYTES, PICTURE } from '@/lib/personalization/avatar-image';
import { fromDocument, MAX_IMAGES, type Body } from '@/lib/site/post-body';

/** Görseli tarayıcıda küçültüp JPEG'e çevirir; konum bilgisi ve özgün dosya sunucuya gitmez. */
export async function toPicture(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error('Bu görsel açılamadı. JPG, PNG veya WebP bir görsel seçin.');
  let ratio = Math.min(1, PICTURE.width / bitmap.width, PICTURE.height / bitmap.height);
  const canvas = document.createElement('canvas');
  // Ayrıntılı bir görsel en düşük kalitede de sığmazsa boyutu küçülür.
  for (let round = 0; round < 3; round++, ratio *= 0.7) {
    canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
    canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
    const context = canvas.getContext('2d')!;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.86, 0.7, 0.55]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= MAX_PICTURE_BYTES) return blob;
    }
  }
  throw new Error('Bu görsel yeterince küçültülemedi. Başka bir görsel seçin.');
}

export type Imported = { title: string; body: Body; notes: string[] };
type Meta = { pageMeta?: { headerText?: string; footerText?: string; showPageNumbers?: boolean } | null; udfSource?: { header?: unknown; footer?: unknown } };

/** Belgedeki görsel verisi; dışarıdan adres verilmişse istek yapılmaz. */
async function dataImage(src: string): Promise<Blob> {
  if (!src.startsWith('data:image/')) throw new Error('image');
  return (await fetch(src)).blob();
}

/** Belgenin görsellerini yazıya yükler, metnini sitenin yazı düzenine çevirir. */
export async function importDocument(source: JSONContent, upload: (image: Blob) => Promise<string>): Promise<Imported> {
  const content = withoutSuggestions(source);
  const images: JSONContent[] = [];
  const collect = (node: JSONContent) => {
    if ((node.type === 'image' || node.type === 'inlineImage') && typeof node.attrs?.src === 'string') images.push(node);
    node.content?.forEach(collect);
  };
  const copy = structuredClone(content);
  collect(copy);
  let failed = Math.max(0, images.length - MAX_IMAGES);
  const known = new Map<string, string>();
  for (const image of images.slice(0, MAX_IMAGES)) {
    const src = String(image.attrs!.src);
    try {
      if (!known.has(src)) known.set(src, await upload(await toPicture(await dataImage(src))));
      image.attrs = { ...image.attrs, id: known.get(src) };
    } catch {
      failed += 1;
    }
  }
  const { pageMeta, udfSource } = source as Meta;
  const notes = ['Yazı tipi, boyutu ve rengi belgeden değil sitenizin tasarımından gelir.'];
  if (pageMeta?.headerText || pageMeta?.footerText || udfSource?.header || udfSource?.footer) notes.push('Antet ve altbilgi siteye alınmadı.');
  if (known.size) notes.push(`${known.size} görsel alındı. İmza, kaşe veya müvekkile ait bir görsel varsa silin.`);
  if (failed) notes.push(`${failed} görsel alınamadı.`);
  return { ...fromDocument(copy), notes };
}
