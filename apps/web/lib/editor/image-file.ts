/** Belgeye eklenecek görseli hazırlar. Yazdırmaya yetenden büyük görsel küçültülür ki belge saklanabilsin ve açılabilsin. */

/** A4 genişliği, 300 dpi. */
const MAX_SIDE_PX = 2480;
const MAX_KEPT_BYTES = 2 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 60 * 1024 * 1024;
/** UDF'ye olduğu gibi yazılabilen biçimler. */
const KEPT_TYPES = ["image/png", "image/jpeg", "image/gif"];

export class ImageFileError extends Error {}

export function needsRedraw(file: { size: number; type: string }): boolean {
  return file.size > MAX_KEPT_BYTES || !KEPT_TYPES.includes(file.type);
}

export function fitWithin(width: number, height: number, side = MAX_SIDE_PX): { width: number; height: number } {
  const ratio = Math.min(1, side / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * ratio)), height: Math.max(1, Math.round(height * ratio)) };
}

const megabytes = (bytes: number) => new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 1 }).format(bytes / 1024 / 1024);
export const reducedMessage = (before: number, after: number) => `Görsel eklendi. Belge saklanabilsin diye ${megabytes(before)} MB'tan ${megabytes(after)} MB'a küçültüldü.`;

function readDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new ImageFileError("Görsel okunamadı."));
    reader.readAsDataURL(file);
  });
}

export async function prepareImage(file: File): Promise<{ src: string; before: number; after: number }> {
  if (file.size > MAX_IMAGE_BYTES) throw new ImageFileError("Görsel 60 MB'tan büyük. Daha küçük bir görsel seçin.");
  const same = async () => ({ src: await readDataUrl(file), before: file.size, after: file.size });
  if (!needsRedraw(file)) return same();
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new ImageFileError("Bu görsel biçimi açılamadı. JPG veya PNG olarak kaydedip yeniden ekleyin.");
  const { width, height } = fitWithin(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new ImageFileError("Görsel hazırlanamadı.");
  // Saydam yerler kâğıtta siyah çıkmasın.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const drawn = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
  if (!drawn) throw new ImageFileError("Görsel hazırlanamadı.");
  if (drawn.size >= file.size && KEPT_TYPES.includes(file.type)) return same();
  return { src: await readDataUrl(drawn), before: file.size, after: drawn.size };
}
