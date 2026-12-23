import type { ImageData } from "./types";
import { PX_PER_PT } from "./units";

/** A4 sayfada normal kenar boşluğuyla kalan yazı genişliği; satır içi görsel bundan geniş gösterilmez. */
export const INLINE_IMAGE_MAX_PT = 453;

export interface ImageSizePt {
  width: number;
  height: number;
}

/** Görselin dosya başlığında yazan piksel boyutu. */
export function readImagePixels({ mime, base64 }: Pick<ImageData, "mime" | "base64">): ImageSizePt | null {
  let bytes: string;
  try {
    // JPEG'de boyut, büyük olabilen EXIF bölümünden sonra gelir.
    bytes = atob(base64.slice(0, mime === "image/jpeg" ? 400_000 : 64));
  } catch {
    return null;
  }
  const byte = (index: number) => bytes.charCodeAt(index);
  const uint16 = (index: number) => byte(index) * 256 + byte(index + 1);
  const valid = (width: number, height: number) => (width > 0 && height > 0 ? { width, height } : null);

  if (mime === "image/png") return valid(uint16(16) * 65536 + uint16(18), uint16(20) * 65536 + uint16(22));
  if (mime === "image/gif") return valid(byte(6) + byte(7) * 256, byte(8) + byte(9) * 256);
  for (let index = 2; index + 9 < bytes.length && byte(index) === 0xff; index += 2 + uint16(index + 2)) {
    const marker = byte(index + 1);
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) return valid(uint16(index + 7), uint16(index + 5));
  }
  return null;
}

/** Görselin belgede kaplayacağı alan; sayfa genişliğini aşmaz. */
export function resolveImageSize(node: ImageData, maxWidth: number): ImageSizePt | null {
  const pixels = readImagePixels(node);
  const natural = pixels && { width: pixels.width / PX_PER_PT, height: pixels.height / PX_PER_PT };
  const original = node.widthPt && node.heightPt ? { width: node.widthPt, height: node.heightPt } : natural;
  if (!original) return null;
  const wanted = node.widthPercent ? (maxWidth * node.widthPercent) / 100 : original.width;
  const width = Math.min(wanted, maxWidth);
  return { width, height: (original.height * width) / original.width };
}
